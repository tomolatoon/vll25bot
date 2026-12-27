/**
 * remind 機能の型
 */
import type { Reminder } from "@db/types";
import type {
    ChatInputCommandInteraction,
    SlashCommandSubcommandBuilder,
} from "discord.js";
import type { ReminderService } from "./services/reminder-service";

/** 送信の結果。error は利用者に見せる理由 */
export type SendResult =
    | { kind: "sent" }
    /** 時間を置けば成功する可能性がある */
    | { kind: "retryable"; error: string }
    /** 再送しても成功しない */
    | { kind: "permanent"; error: string };

/**
 * リマインダーの送信と、登録メッセージの表示の更新
 *
 * どのメソッドも例外を投げない。表示の更新に失敗したら警告をログに残す。
 */
export interface Notifier {
    send(reminder: Reminder): Promise<SendResult>;
    /** 送信待ちの表示にする */
    showRegistered(reminder: Reminder): Promise<void>;
    showSent(reminder: Reminder): Promise<void>;
    /** 失敗の理由と、編集と解除のボタンを表示する */
    showFailed(reminder: Reminder): Promise<void>;
    showCancelled(reminder: Reminder): Promise<void>;
}

/** 操作する人と、操作したサーバー */
export type Actor = { userId: string; guildId: string };

/** 操作を断った理由 */
export type RemindFailure =
    | "not_found"
    | "not_owner"
    | "wrong_guild"
    | "sending"
    /** 画面を開いたあとに、ほかの操作で変更された */
    | "conflict"
    | "past_datetime"
    | "datetime_required"
    | "message_too_long";

/** 操作の結果。想定外の失敗は含めず、例外で知らせる */
export type Result<T> =
    | { ok: true; value: T }
    | { ok: false; reason: RemindFailure };

/** 編集で変える項目。省略した項目は変えない */
export type ReminderChanges = Partial<
    Pick<Reminder, "message" | "remindAt" | "channelId">
>;

/** remind のコマンドとハンドラーに渡す依存 */
export interface RemindDeps {
    reminderService: ReminderService;
}

/** /remind のサブコマンド */
export interface Subcommand {
    data: SlashCommandSubcommandBuilder;
    execute(interaction: ChatInputCommandInteraction): Promise<void>;
}
