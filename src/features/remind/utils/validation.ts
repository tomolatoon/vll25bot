import { parseFutureDateTime } from "@lib/parser/date-parser";
import { CHANGE_MESSAGE_PREVIEW_LENGTH } from "../constants";
import { truncateText } from "./text";

export type DateTimeValidationResult =
    | { success: true; date: Date | undefined }
    | { success: false; error: string };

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
