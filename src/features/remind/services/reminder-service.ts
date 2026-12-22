/**
 * reminder-service.ts - リマインダーの登録、編集、解除、参照
 */
import type { ReminderRepository } from "@db/repositories/reminder-repository";
import type { Reminder, ReminderData } from "@db/types";
import { logger } from "@lib/logger";
import { REMINDER_MESSAGE_MAX_LENGTH } from "../constants";
import type { Notifier } from "../types";
import type { ReminderScheduler } from "./scheduler";

/** 操作を断った理由 */
export type ReminderFailure =
    | "not_found"
    | "not_owner"
    | "wrong_guild"
    | "sending"
    | "past_datetime"
    | "datetime_required"
    | "message_too_long";

export type ReminderResult =
    | { success: true; reminder: Reminder }
    | { success: false; reason: ReminderFailure };

/**
 * リマインダーの操作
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

    /** @postcondition 登録したリマインダーを返す。過去の日時か、登録に失敗したら null */
    public async create(
        channelId: string,
        message: string,
        remindAt: Date,
        createdBy: string,
        guildId: string,
    ): Promise<Reminder | null> {
        if (remindAt <= new Date()) return null;

        try {
            const reminder = this.repository.create({
                channelId,
                message,
                remindAt: remindAt.getTime(),
                createdBy,
                guildId,
                version: 0,
            });
            logger.info(
                `⏰ リマインダー作成完了: ${reminder.id} @ ${remindAt.toLocaleString("ja-JP")}`,
            );
            this.scheduler.wake();
            return reminder;
        } catch (error) {
            logger.error("❌ リマインダー作成失敗:", error);
            return null;
        }
    }

    /**
     * 登録メッセージの場所を保存する
     * @precondition reminder は create の戻り値である
     * @postcondition 保存する前に送信が終わっていれば、登録メッセージをその結果の表示にする
     */
    public async attachReply(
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
     * 編集し、登録メッセージの表示を更新する
     * @precondition 実行者が登録者であることと、送信先の権限を確認済みである
     * @postcondition 送信中の場合、失敗したリマインダーに日時を指定しない場合、
     *   更新後の本文が上限を超える場合は断り、何も変えない
     */
    public async update(
        id: string,
        updates: Partial<ReminderData>,
    ): Promise<ReminderResult> {
        const existing = this.repository.findById(id);
        if (!existing) return { success: false, reason: "not_found" };
        if (existing.status === "sending") {
            return { success: false, reason: "sending" };
        }
        if (updates.remindAt === undefined) {
            if (existing.status === "failed") {
                return { success: false, reason: "datetime_required" };
            }
        } else if (updates.remindAt <= Date.now()) {
            return { success: false, reason: "past_datetime" };
        }
        // 以前のバージョンで登録した長い本文は、日時だけを変えても必ず失敗する
        const message = updates.message ?? existing.message;
        if (message.length > REMINDER_MESSAGE_MAX_LENGTH) {
            return { success: false, reason: "message_too_long" };
        }

        const updated = this.repository.update(id, updates);
        if (!updated) return { success: false, reason: "not_found" };
        logger.info(
            `✏️ リマインダー更新: ${id} @ ${new Date(updated.remindAt).toLocaleString("ja-JP")}`,
        );
        this.scheduler.wake();

        await this.notifier.showRegistered(updated);
        return { success: true, reminder: updated };
    }

    /**
     * 解除し、登録メッセージの表示を更新する
     * @postcondition 登録者以外、別のサーバー、送信中の場合は断り、何も変えない
     */
    public async cancel(
        id: string,
        userId: string,
        guildId?: string,
    ): Promise<ReminderResult> {
        const reminder = this.repository.findById(id);
        if (!reminder) return { success: false, reason: "not_found" };
        if (guildId && reminder.guildId !== guildId) {
            return { success: false, reason: "wrong_guild" };
        }
        if (reminder.createdBy !== userId) {
            return { success: false, reason: "not_owner" };
        }
        if (reminder.status === "sending") {
            return { success: false, reason: "sending" };
        }

        this.repository.delete(id);
        logger.info(`🗑️ リマインダーを解除しました: ${id}`);
        this.scheduler.wake();

        await this.notifier.showCancelled(reminder);
        return { success: true, reminder };
    }

    public async getReminderById(id: string): Promise<Reminder | null> {
        return this.repository.findById(id);
    }

    public async getByGuild(guildId: string): Promise<Reminder[]> {
        return this.repository.findAll({ guildId });
    }
}
