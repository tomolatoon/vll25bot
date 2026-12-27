/**
 * scheduler.ts - 期限の監視、送信、再送
 *
 * 配信の状態は DB の status だけが持つ。タイマーは次の確認の時刻を決めるためだけに使い、
 * リマインダーごとのタイマーは作らない。
 */
import type { ReminderRepository } from "@db/repositories/reminder-repository";
import type { Reminder } from "@db/types";
import { logger } from "@lib/logger";
import {
    RETRY_DELAYS_MS,
    SCHEDULER_MAX_WAIT_MS,
    SCHEDULER_STOP_TIMEOUT_MS,
} from "../constants";
import type { Notifier, SendResult } from "../types";

/** 現在時刻とタイマー。テストでは偽物を渡す */
export interface Clock {
    now(): number;
    setTimeout(callback: () => void, delayMs: number): unknown;
    clearTimeout(handle: unknown): void;
}

const systemClock: Clock = {
    now: () => Date.now(),
    setTimeout: (callback, delayMs) => setTimeout(callback, delayMs),
    clearTimeout: (handle) =>
        clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export class ReminderScheduler {
    private running = false;
    private timer: unknown = null;
    private readonly deliveries = new Set<Promise<void>>();
    /** 送信は終わったが、DB に残せていない結果 */
    private readonly unrecorded = new Map<
        string,
        { reminder: Reminder; result: SendResult }
    >();

    /** @precondition 同じ DB を使うスケジューラは1つだけである */
    constructor(
        private readonly repository: ReminderRepository,
        private readonly notifier: Notifier,
        private readonly clock: Clock = systemClock,
    ) {}

    /**
     * 監視を始める
     * @postcondition 前回の停止で送信中のまま残った行は送信待ちに戻る。期限が過ぎた行はすぐに送る
     */
    start(): void {
        const released = this.repository.releaseSending();
        if (released > 0) {
            logger.warn(
                `⚠️ 送信中のまま停止していたリマインダー${released}件を送り直します`,
            );
        }
        this.running = true;
        this.wake();
    }

    /**
     * 次の期限を調べ直す。登録、編集、解除のあとに呼ぶ
     * @postcondition タイマーは1本だけになる。開始前と停止後は何もしない
     */
    wake(): void {
        if (!this.running) return;
        this.arm(this.delayUntilNextDue());
    }

    /**
     * 監視を止め、送信中のものを待つ
     * @postcondition 新しい送信を始めない。待つのは SCHEDULER_STOP_TIMEOUT_MS までで、
     *   それまでに終わらなかった行は送信中のまま残り、次の起動で送り直す
     */
    async stop(): Promise<void> {
        this.running = false;
        this.disarm();
        this.settleUnrecorded();
        if (this.deliveries.size === 0) return;

        logger.info(`⏳ 送信中の${this.deliveries.size}件を待っています`);
        let timeout: unknown;
        const timedOut = new Promise<void>((resolve) => {
            timeout = this.clock.setTimeout(resolve, SCHEDULER_STOP_TIMEOUT_MS);
        });
        await Promise.race([Promise.all(this.deliveries), timedOut]);
        this.clock.clearTimeout(timeout);
        if (this.deliveries.size > 0) {
            logger.warn(
                `⚠️ ${this.deliveries.size}件の送信が終わらないまま停止します。次の起動で送り直します`,
            );
        }
    }

    private disarm(): void {
        this.clock.clearTimeout(this.timer);
        this.timer = null;
    }

    private arm(delayMs: number): void {
        this.disarm();
        this.timer = this.clock.setTimeout(() => this.tick(), delayMs);
    }

    /** 次の確認までの時間。時計の変更やスリープからの復帰に追従するため、上限を設ける */
    private delayUntilNextDue(): number {
        try {
            const dueAt = this.repository.nextDueAt();
            if (dueAt === null) return SCHEDULER_MAX_WAIT_MS;
            const delay = dueAt - this.clock.now();
            return Math.min(Math.max(delay, 0), SCHEDULER_MAX_WAIT_MS);
        } catch {
            // 原因は Repository がログに残している
            return SCHEDULER_MAX_WAIT_MS;
        }
    }

    private tick(): void {
        this.settleUnrecorded();
        let due: Reminder[];
        try {
            due = this.repository.claimDue(this.clock.now());
        } catch {
            // 期限の来た行が残ったままなので、すぐにやり直すと繰り返し続けてしまう
            this.arm(SCHEDULER_MAX_WAIT_MS);
            return;
        }
        for (const reminder of due) this.track(this.deliver(reminder));
        this.wake();
    }

    private track(delivery: Promise<void>): void {
        this.deliveries.add(delivery);
        void delivery.finally(() => this.deliveries.delete(delivery));
    }

    /** @postcondition 例外を投げない */
    private async deliver(reminder: Reminder): Promise<void> {
        await this.settle(reminder, await this.send(reminder));
    }

    /**
     * 送信の結果を DB に残し、登録メッセージの表示を更新する
     * @postcondition 例外を投げない。DB に残せなければ結果を覚えておき、次の確認でやり直す。
     *   送信待ちには戻さない。戻すと、届いたものをもう一度送ってしまうため
     */
    private async settle(
        reminder: Reminder,
        result: SendResult,
    ): Promise<void> {
        let updateDisplay: () => Promise<void>;
        try {
            updateDisplay = this.record(reminder, result);
        } catch {
            // 原因は Repository がログに残している
            logger.warn(
                `⚠️ 送信の結果を記録できませんでした (${reminder.id})。次の確認でやり直します`,
            );
            this.unrecorded.set(reminder.id, { reminder, result });
            return;
        }
        this.unrecorded.delete(reminder.id);
        try {
            await updateDisplay();
        } catch (error) {
            logger.error(
                `❌ 表示の更新で想定外のエラー (${reminder.id}):`,
                error,
            );
        }
    }

    /** 記録できていない結果の記録をやり直す */
    private settleUnrecorded(): void {
        for (const { reminder, result } of [...this.unrecorded.values()]) {
            this.track(this.settle(reminder, result));
        }
    }

    private async send(reminder: Reminder): Promise<SendResult> {
        try {
            return await this.notifier.send(reminder);
        } catch (error) {
            logger.error(`❌ 送信で想定外のエラー (${reminder.id}):`, error);
            return {
                kind: "retryable",
                error: "送信中に想定外のエラーが発生しました。",
            };
        }
    }

    /**
     * 送信の結果を DB に残す
     * @postcondition 登録メッセージの表示を結果に合わせる関数を返す
     * @throws DB に残せなかったとき
     */
    private record(
        reminder: Reminder,
        result: SendResult,
    ): () => Promise<void> {
        if (result.kind === "sent") {
            // 送信中に登録メッセージの場所が保存されることがあるため、読み直す
            const latest = this.repository.findById(reminder.id) ?? reminder;
            this.repository.delete(reminder.id);
            return () => this.notifier.showSent(latest);
        }

        const retryDelay = RETRY_DELAYS_MS[reminder.attempts];
        if (result.kind === "retryable" && retryDelay !== undefined) {
            this.repository.markRetry(
                reminder.id,
                this.clock.now() + retryDelay,
                result.error,
            );
            logger.warn(
                `🔁 ${retryDelay / 1000}秒後に再送します (${reminder.id}): ${result.error}`,
            );
            this.wake();
            return async () => {};
        }

        const failed = this.repository.markFailed(reminder.id, result.error);
        logger.error(
            `❌ リマインダーを送信できませんでした (${reminder.id}): ${result.error}`,
        );
        return async () => {
            if (failed) await this.notifier.showFailed(failed);
        };
    }
}
