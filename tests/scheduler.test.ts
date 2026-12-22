import { describe, expect, spyOn, test } from "bun:test";
import { openDatabase } from "@db/client";
import { ReminderRepository } from "@db/repositories/reminder-repository";
import type { Reminder } from "@db/types";
import { ReminderScheduler } from "../src/features/remind/services/scheduler";
import type { SendResult } from "../src/features/remind/types";
import { FakeClock, flush } from "./helpers/fake-clock";
import { fakeNotifier } from "./helpers/fake-notifier";
import { reminderOf } from "./helpers/reminder";

const NOW = Date.UTC(2030, 0, 1);
const SECOND = 1000;
const MINUTE = 60 * SECOND;

function setup(send?: (reminder: Reminder) => Promise<SendResult>) {
    const repository = new ReminderRepository(openDatabase(":memory:"));
    const notifier = fakeNotifier(send);
    const clock = new FakeClock(NOW);
    const scheduler = new ReminderScheduler(repository, notifier, clock);
    /** delayMs 後に期限が来るリマインダーを登録する */
    const add = (delayMs: number, overrides: Partial<Reminder> = {}) =>
        repository.create(
            reminderOf({ remindAt: NOW + delayMs, ...overrides }),
        );
    return { repository, notifier, clock, scheduler, add };
}

/** 外から終わらせられる送信 */
function pendingSend() {
    const { promise, resolve } = Promise.withResolvers<SendResult>();
    return { send: () => promise, finish: resolve };
}

describe("期限の監視", () => {
    test("登録の直後に起こすと、期限ちょうどに送って行を削除する", async () => {
        const { repository, notifier, clock, scheduler, add } = setup();
        scheduler.start();
        add(3 * SECOND);
        scheduler.wake();

        await clock.advance(3 * SECOND - 1);
        expect(notifier.send).not.toHaveBeenCalled();
        await clock.advance(1);
        expect(notifier.send).toHaveBeenCalledTimes(1);
        expect(repository.findById("r1")).toBeNull();
        expect(notifier.showSent).toHaveBeenCalledTimes(1);
    });

    test("起こされなくても、60秒以内に新しい行に気づく", async () => {
        const { notifier, clock, scheduler, add } = setup();
        scheduler.start();
        add(3 * SECOND);
        await clock.advance(MINUTE);
        expect(notifier.send).toHaveBeenCalledTimes(1);
    });

    test("期限が60秒より先でも、期限ちょうどに送る", async () => {
        const { notifier, clock, scheduler, add } = setup();
        add(150 * SECOND);
        scheduler.start();
        await clock.advance(150 * SECOND - 1);
        expect(notifier.send).not.toHaveBeenCalled();
        await clock.advance(1);
        expect(notifier.send).toHaveBeenCalledTimes(1);
    });

    test("送信が終わらないうちに次の確認が走っても、1回しか送らない", async () => {
        const { send, finish } = pendingSend();
        const { notifier, clock, scheduler, add } = setup(send);
        add(0);
        scheduler.start();
        await clock.advance(5 * MINUTE);
        scheduler.wake();
        await clock.advance(MINUTE);
        expect(notifier.send).toHaveBeenCalledTimes(1);
        finish({ kind: "sent" });
        await flush();
        expect(notifier.showSent).toHaveBeenCalledTimes(1);
    });

    test("1件の送信が終わらなくても、ほかの行を送る", async () => {
        const { send } = pendingSend();
        const { notifier, clock, scheduler, add } = setup((reminder) =>
            reminder.id === "stuck"
                ? send()
                : Promise.resolve({ kind: "sent" }),
        );
        add(0, { id: "stuck" });
        add(SECOND, { id: "next" });
        scheduler.start();
        await clock.advance(SECOND);
        expect(notifier.showSent.mock.calls.map(([r]) => r.id)).toEqual([
            "next",
        ]);
    });

    test("行の取得に失敗したら、間を置いてからやり直す", async () => {
        const { repository, notifier, clock, scheduler, add } = setup();
        const claimDue = spyOn(repository, "claimDue").mockImplementation(
            () => {
                throw new Error("DB のエラー");
            },
        );
        add(0);
        scheduler.start();
        await clock.advance(MINUTE - 1);
        expect(claimDue).toHaveBeenCalledTimes(1);
        claimDue.mockRestore();
        await clock.advance(1);
        expect(notifier.send).toHaveBeenCalledTimes(1);
    });
});

describe("DB のエラー", () => {
    /** 1回だけ失敗させる */
    const failOnce = () => {
        throw new Error("database is locked");
    };

    test("送信の成功を記録できなくても、送り直さずに記録だけをやり直す", async () => {
        const { repository, notifier, clock, scheduler, add } = setup();
        add(0);
        spyOn(repository, "delete").mockImplementationOnce(failOnce);
        scheduler.start();
        await clock.advance(0);
        expect(repository.findById("r1")?.status).toBe("sending");

        await clock.advance(MINUTE);
        expect(repository.findById("r1")).toBeNull();
        expect(notifier.send).toHaveBeenCalledTimes(1);
        expect(notifier.showSent).toHaveBeenCalledTimes(1);
    });

    test("再送の予約を記録できなくても、記録をやり直して再送する", async () => {
        const { repository, notifier, clock, scheduler, add } = setup(
            async () => ({ kind: "retryable", error: "通信エラー" }),
        );
        add(0);
        spyOn(repository, "markRetry").mockImplementationOnce(failOnce);
        scheduler.start();
        await clock.advance(MINUTE);
        expect(repository.findById("r1")).toMatchObject({
            status: "pending",
            attempts: 1,
        });
        await clock.advance(30 * SECOND);
        expect(notifier.send).toHaveBeenCalledTimes(2);
    });

    test("記録できていない結果は、停止するときに記録する", async () => {
        const { repository, clock, scheduler, add } = setup();
        add(0);
        spyOn(repository, "delete").mockImplementationOnce(failOnce);
        scheduler.start();
        await clock.advance(0);
        await scheduler.stop();
        expect(repository.findById("r1")).toBeNull();
    });

    test("次の期限を取得できなければ、60秒後に確認する", async () => {
        const { repository, notifier, clock, scheduler, add } = setup();
        add(0);
        spyOn(repository, "nextDueAt").mockImplementationOnce(failOnce);
        scheduler.start();
        await clock.advance(MINUTE - 1);
        expect(notifier.send).not.toHaveBeenCalled();
        await clock.advance(1);
        expect(notifier.send).toHaveBeenCalledTimes(1);
    });
});

describe("失敗と再送", () => {
    test("30秒、1分、5分、15分、60分の間隔で再送し、6回目の失敗であきらめる", async () => {
        const sentAt: number[] = [];
        const { repository, notifier, clock, scheduler, add } = setup(
            async () => {
                sentAt.push(clock.now() - NOW);
                return { kind: "retryable", error: "通信エラー" };
            },
        );
        add(0);
        scheduler.start();
        await clock.advance(24 * 60 * MINUTE);

        const intervals = sentAt.map((at, i) => at - (sentAt[i - 1] ?? 0));
        expect(intervals).toEqual([
            0,
            30 * SECOND,
            MINUTE,
            5 * MINUTE,
            15 * MINUTE,
            60 * MINUTE,
        ]);
        expect(repository.findById("r1")).toMatchObject({
            status: "failed",
            attempts: 6,
            lastError: "通信エラー",
        });
        expect(notifier.showFailed).toHaveBeenCalledTimes(1);
        expect(notifier.showFailed.mock.calls[0]?.[0].lastError).toBe(
            "通信エラー",
        );
    });

    test("再送しても成功しない失敗なら、1回であきらめる", async () => {
        const { repository, notifier, clock, scheduler, add } = setup(
            async () => ({ kind: "permanent", error: "権限なし" }),
        );
        add(0);
        scheduler.start();
        await clock.advance(60 * MINUTE);
        expect(notifier.send).toHaveBeenCalledTimes(1);
        expect(repository.findById("r1")?.status).toBe("failed");
        expect(notifier.showFailed).toHaveBeenCalledTimes(1);
    });

    test("送信が例外を投げても、再送する", async () => {
        const { repository, clock, scheduler, add } = setup(async () => {
            throw new Error("想定外");
        });
        add(0);
        scheduler.start();
        await clock.advance(0);
        expect(repository.findById("r1")).toMatchObject({
            status: "pending",
            attempts: 1,
            nextAttemptAt: NOW + 30 * SECOND,
        });
    });

    test("送信中に保存した登録メッセージの場所を、表示の更新に使う", async () => {
        const { send, finish } = pendingSend();
        const { repository, notifier, clock, scheduler, add } = setup(send);
        add(0);
        scheduler.start();
        await clock.advance(0);
        repository.attachReply("r1", "m1", "c1");
        finish({ kind: "sent" });
        await flush();
        expect(notifier.showSent.mock.calls[0]?.[0]).toMatchObject({
            replyMessageId: "m1",
            replyChannelId: "c1",
        });
    });

    test("送信中に保存した登録メッセージの場所を、失敗の表示にも使う", async () => {
        const { send, finish } = pendingSend();
        const { repository, notifier, clock, scheduler, add } = setup(send);
        add(0);
        scheduler.start();
        await clock.advance(0);
        repository.attachReply("r1", "m1", "c1");
        finish({ kind: "permanent", error: "権限なし" });
        await flush();
        expect(notifier.showFailed.mock.calls[0]?.[0]).toMatchObject({
            replyMessageId: "m1",
            replyChannelId: "c1",
        });
    });
});

describe("起動と停止", () => {
    test("前回の停止で送信中のまま残った行を送り直す", async () => {
        const { repository, notifier, clock, scheduler, add } = setup();
        add(-MINUTE);
        repository.claimDue(NOW);
        scheduler.start();
        await clock.advance(0);
        expect(notifier.send).toHaveBeenCalledTimes(1);
    });

    test("停止したあとは送らず、起こされても動かない", async () => {
        const { notifier, clock, scheduler, add } = setup();
        add(SECOND);
        scheduler.start();
        await scheduler.stop();
        scheduler.wake();
        expect(clock.pendingCount).toBe(0);
        await clock.advance(5 * MINUTE);
        expect(notifier.send).not.toHaveBeenCalled();
    });

    test("停止すると、送信中のものが終わるまで待つ", async () => {
        const { send, finish } = pendingSend();
        const { repository, clock, scheduler, add } = setup(send);
        add(0);
        scheduler.start();
        await clock.advance(0);

        let stopped = false;
        const stopping = scheduler.stop().then(() => {
            stopped = true;
        });
        await clock.advance(9 * SECOND);
        expect(stopped).toBe(false);
        finish({ kind: "sent" });
        await stopping;
        expect(repository.findById("r1")).toBeNull();
        expect(clock.pendingCount).toBe(0);
    });

    test("送信が終わらなければ、10秒で待つのをやめる", async () => {
        const { send } = pendingSend();
        const { repository, clock, scheduler, add } = setup(send);
        add(0);
        scheduler.start();
        await clock.advance(0);

        const stopping = scheduler.stop();
        await clock.advance(10 * SECOND);
        await stopping;
        // 次の起動で送り直せるように残す
        expect(repository.findById("r1")?.status).toBe("sending");
    });
});
