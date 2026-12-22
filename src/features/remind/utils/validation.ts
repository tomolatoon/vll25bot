import type { Reminder } from "@db/types";
import { parseFutureDateTime } from "@lib/parser/date-parser";
import {
    CHANGE_MESSAGE_PREVIEW_LENGTH,
    REMINDER_MESSAGE_MAX_LENGTH,
} from "../constants";
import type {
    ReminderFailure,
    ReminderService,
} from "../services/reminder-service";
import { truncateText } from "./text";

export type ValidationResult =
    | { success: true; reminder: Reminder }
    | { success: false; error: string };

export type DateTimeValidationResult =
    | { success: true; date: Date | undefined }
    | { success: false; error: string };

const FAILURE_MESSAGES: Record<ReminderFailure, string> = {
    not_found:
        "リマインダーが見つかりません。すでに送信されたか、解除された可能性があります。",
    not_owner: "自分が登録したリマインダーのみ編集・解除できます。",
    wrong_guild: "このサーバーのリマインダーではありません。",
    sending: "送信中のため変更できません。少し待ってから確認してください。",
    past_datetime: "未来の日時を指定してください。",
    datetime_required:
        "送信に失敗したリマインダーです。もう一度送るには、新しい日時も指定してください。",
    message_too_long: `メッセージが${REMINDER_MESSAGE_MAX_LENGTH}文字を超えています。短くしたメッセージも指定してください。`,
};

/** 操作を断った理由を、利用者に見せる文に変える */
export function describeFailure(reason: ReminderFailure): string {
    return FAILURE_MESSAGES[reason];
}

/**
 * 更新用のリマインダー検証
 * @postcondition 登録者本人が、同じサーバーで、送信中でないリマインダーを操作するときだけ成功する
 */
export async function validateReminderForUpdate(
    reminderService: ReminderService,
    id: string,
    userId: string,
    guildId?: string,
): Promise<ValidationResult> {
    const reminder = await reminderService.getReminderById(id);

    if (!reminder) {
        return { success: false, error: describeFailure("not_found") };
    }

    if (reminder.createdBy !== userId) {
        return { success: false, error: describeFailure("not_owner") };
    }

    if (guildId && reminder.guildId !== guildId) {
        return { success: false, error: describeFailure("wrong_guild") };
    }

    if (reminder.status === "sending") {
        return { success: false, error: describeFailure("sending") };
    }

    return { success: true, reminder };
}

/**
 * 日時入力文字列の検証
 */
export function validateDateTimeInput(
    datetimeStr: string | undefined,
): DateTimeValidationResult {
    if (!datetimeStr) {
        return { success: true, date: undefined };
    }

    const parsedDate = parseFutureDateTime(datetimeStr);
    if (!parsedDate) {
        return {
            success: false,
            error: "日時の形式を正しく入力してください。\n例: 2026/01/15 9:00, 明日 9:00, 1分後 など",
        };
    }

    if (parsedDate <= new Date()) {
        return { success: false, error: "未来の日時を指定してください。" };
    }

    return { success: true, date: parsedDate };
}

/**
 * UI表示用の変更内容リストを生成
 */
export function buildChangesArray(updates: {
    message?: string;
    remindAt?: Date;
    channelId?: string;
}): string[] {
    const changes: string[] = [];

    if (updates.message) {
        // Embed の field は1024文字までなので、本文は短く切り詰める
        const preview =
            updates.message.length > CHANGE_MESSAGE_PREVIEW_LENGTH
                ? `${truncateText(updates.message, CHANGE_MESSAGE_PREVIEW_LENGTH)}...`
                : updates.message;
        changes.push(`📝 メッセージ: ${preview}`);
    }

    if (updates.remindAt) {
        changes.push(`📅 日時: ${updates.remindAt.toLocaleString("ja-JP")}`);
    }

    if (updates.channelId) {
        changes.push(`📢 チャンネル: <#${updates.channelId}>`);
    }

    return changes;
}
