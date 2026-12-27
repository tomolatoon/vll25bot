/**
 * reminder-service.ts - リマインダーの登録、編集、解除、参照
 */
import { ConcurrencyError } from "@db/errors";
import type { ReminderRepository } from "@db/repositories/reminder-repository";
import type { Reminder, ReminderListQuery, SortOrder } from "@db/types";
import { formatDateTime } from "@lib/format-date";
import { logger } from "@lib/logger";
import { REMINDERS_PER_PAGE, REMINDER_MESSAGE_MAX_LENGTH } from "../constants";
import type {
    Actor,
    Notifier,
    RemindFailure,
    ReminderChanges,
    Result,
} from "../types";
import type { ReminderScheduler } from "./scheduler";

/** 一覧の1ページ分 */
export type ReminderPage = {
    items: Reminder[];
    /** 0から始まるページ番号 */
    page: number;
    totalPages: number;
};

function succeed<T>(value: T): Result<T> {
    return { ok: true, value };
}

function refuse(reason: RemindFailure): { ok: false; reason: RemindFailure } {
    return { ok: false, reason };
}

/**
 * リマインダーの操作
 *
 * 想定内の失敗は理由を持つ結果で返し、DB の障害など想定外の失敗は例外のまま上げる。
 *
 * 状態を確かめてから DB を更新するまでの間に await を挟まない。
 * 挟むと、その間にスケジューラが送信を始めることがあるため。
 */
export class ReminderService {
    constructor(
        private readonly repository: ReminderRepository,
        private readonly notifier: Notifier,
        private readonly scheduler: Pick<ReminderScheduler, "wake">,
    ) {}

    /**
     * 登録する
     * @precondition 送信先の権限を確認済みである
     * @postcondition 過去の日時か、上限を超える本文なら断る
     */
    create(input: {
        actor: Actor;
        channelId: string;
        message: string;
        remindAt: number;
    }): Result<Reminder> {
        const { actor, channelId, message, remindAt } = input;
        if (remindAt <= Date.now()) return refuse("past_datetime");
        if (message.length > REMINDER_MESSAGE_MAX_LENGTH) {
            return refuse("message_too_long");
        }

        const reminder = this.repository.create({
            channelId,
            message,
            remindAt,
            createdBy: actor.userId,
            guildId: actor.guildId,
            version: 0,
        });
        logger.info(
            `⏰ リマインダー作成完了: ${reminder.id} @ ${formatDateTime(remindAt)}`,
        );
        this.scheduler.wake();
        return succeed(reminder);
    }

    /**
     * 登録メッセージの場所を保存する
     * @precondition reminder は create で登録したものである
     * @postcondition 保存する前に送信が終わっていれば、登録メッセージをその結果の表示にする
     */
    async attachReply(
        reminder: Reminder,
        replyMessageId: string,
        replyChannelId: string,
    ): Promise<void> {
        const current = this.repository.attachReply(
            reminder.id,
            replyMessageId,
            replyChannelId,
        );
        if (current?.status === "failed") {
            await this.notifier.showFailed(current);
        } else if (!current && reminder.remindAt <= Date.now()) {
            // 期限の前に行がなくなっていれば解除されているので、送信済みとは表示しない
            await this.notifier.showSent({
                ...reminder,
                replyMessageId,
                replyChannelId,
            });
        }
    }

    /**
     * 1件を取得する
     * @postcondition 送信先を閲覧できるかは確かめない。表示する側が確かめる
     */
    get(actor: Actor, id: string): Result<Reminder> {
        const reminder = this.repository.findById(id);
        if (!reminder) return refuse("not_found");
        if (reminder.guildId !== actor.guildId) return refuse("wrong_guild");
        return succeed(reminder);
    }

    /**
     * 編集か解除の対象を取得する
     * @postcondition 登録者本人が、同じサーバーで、送信中でないものを操作するときだけ成功する
     *   expectedVersion を渡すと、そのあとに内容が変わっていれば conflict で断る
     */
    getEditable(
        actor: Actor,
        id: string,
        expectedVersion?: number,
    ): Result<Reminder> {
        const found = this.get(actor, id);
        if (!found.ok) return found;
        if (found.value.createdBy !== actor.userId) return refuse("not_owner");
        if (found.value.status === "sending") return refuse("sending");
        if (
            expectedVersion !== undefined &&
            found.value.version !== expectedVersion
        ) {
            return refuse("conflict");
        }
        return found;
    }

    /**
     * 編集し、登録メッセージの表示を更新する
     * @param expectedVersion 編集画面を開いた時点の version。省略すると照合しない
     * @precondition 本文か送信先を変えるなら、送信先の権限を確認済みである
     * @postcondition 断ったときは何も変えない
     */
    async edit(
        actor: Actor,
        id: string,
        changes: ReminderChanges,
        expectedVersion?: number,
    ): Promise<Result<Reminder>> {
        const found = this.getEditable(actor, id, expectedVersion);
        if (!found.ok) return found;
        const existing = found.value;

        if (changes.remindAt === undefined) {
            if (existing.status === "failed") {
                return refuse("datetime_required");
            }
        } else if (changes.remindAt <= Date.now()) {
            return refuse("past_datetime");
        }
        // 以前のバージョンで登録した長い本文は、日時だけを変えても必ず失敗する
        const message = changes.message ?? existing.message;
        if (message.length > REMINDER_MESSAGE_MAX_LENGTH) {
            return refuse("message_too_long");
        }

        const updated = this.tryUpdate(id, changes);
        if (!updated.ok) return updated;
        logger.info(
            `✏️ リマインダー更新: ${id} @ ${formatDateTime(updated.value.remindAt)}`,
        );
        this.scheduler.wake();

        await this.notifier.showRegistered(updated.value);
        return updated;
    }

    /**
     * 解除し、登録メッセージの表示を更新する
     * @postcondition 断ったときは何も変えない
     */
    async cancel(actor: Actor, id: string): Promise<Result<Reminder>> {
        const found = this.getEditable(actor, id);
        if (!found.ok) return found;

        this.repository.delete(id);
        logger.info(`🗑️ リマインダーを解除しました: ${id}`);
        this.scheduler.wake();

        await this.notifier.showCancelled(found.value);
        return found;
    }

    /** 閲覧者以外が登録したリマインダーの送信先。閲覧できるかを調べるために使う */
    listOthersChannelIds(
        query: Omit<ReminderListQuery, "viewableChannelIds">,
    ): string[] {
        return this.repository.findOthersChannelIds(query);
    }

    /**
     * 条件に合う1ページ分を取得する
     * @postcondition page は範囲の中に丸める。1件もなければ、0ページ目で全1ページとする
     */
    list(
        query: ReminderListQuery & { order: SortOrder; page: number },
    ): ReminderPage {
        const totalPages = Math.max(
            1,
            Math.ceil(this.repository.count(query) / REMINDERS_PER_PAGE),
        );
        const page = Math.min(Math.max(query.page, 0), totalPages - 1);
        const items = this.repository.findPage(query, {
            order: query.order,
            limit: REMINDERS_PER_PAGE,
            offset: page * REMINDERS_PER_PAGE,
        });
        return { items, page, totalPages };
    }

    private tryUpdate(id: string, changes: ReminderChanges): Result<Reminder> {
        try {
            const updated = this.repository.update(id, changes);
            return updated ? succeed(updated) : refuse("not_found");
        } catch (error) {
            if (error instanceof ConcurrencyError) return refuse("conflict");
            throw error;
        }
    }
}
