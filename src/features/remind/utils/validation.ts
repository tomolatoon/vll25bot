import { formatDateTime } from "@lib/format-date";
import { parseFutureDateTime } from "@lib/parser/date-parser";
import { describeDateTimeFailure } from "../components/failures";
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

    const parsed = parseFutureDateTime(datetimeStr, new Date());
    return parsed.ok
        ? { success: true, date: parsed.date }
        : { success: false, error: describeDateTimeFailure(parsed.reason) };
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
        changes.push(`📅 日時: ${formatDateTime(updates.remindAt)}`);
    }

    if (updates.channelId) {
        changes.push(`📢 チャンネル: <#${updates.channelId}>`);
    }

    return changes;
}
