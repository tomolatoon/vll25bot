/**
 * failures.ts - 操作を断った理由の表示
 */
import type { DateTimeFailure } from "@lib/parser/date-parser";
import { REMINDER_MESSAGE_MAX_LENGTH } from "../constants";
import type { RemindFailure } from "../types";

const FAILURE_MESSAGES: Record<RemindFailure, string> = {
    not_found:
        "リマインダーが見つかりません。すでに送信されたか、解除された可能性があります。",
    not_owner: "自分が登録したリマインダーのみ編集・解除できます。",
    wrong_guild: "このサーバーのリマインダーではありません。",
    sending: "送信中のため変更できません。少し待ってから確認してください。",
    conflict:
        "このリマインダーは別の画面で変更されました。最新の内容を確認し、編集画面を開き直してください。",
    past_datetime: "未来の日時を指定してください。",
    datetime_required:
        "送信に失敗したリマインダーです。もう一度送るには、新しい日時も指定してください。",
    message_too_long: `メッセージが${REMINDER_MESSAGE_MAX_LENGTH}文字を超えています。短くしたメッセージも指定してください。`,
};

/** 操作を断った理由を、利用者に見せる文に変える */
export function describeFailure(reason: RemindFailure): string {
    return FAILURE_MESSAGES[reason];
}

const DATE_TIME_FAILURE_MESSAGES: Record<DateTimeFailure, string> = {
    syntax: `日時の形式を正しく入力してください。
例: 2026/01/15 9:00, 明日 9:00, 1分後 など`,
    out_of_range: "存在しない日時です。年、月、日と時刻を確認してください。",
    past: "未来の日時を指定してください。",
};

/** 日時を受け付けない理由を、利用者に見せる文に変える */
export function describeDateTimeFailure(reason: DateTimeFailure): string {
    return DATE_TIME_FAILURE_MESSAGES[reason];
}
