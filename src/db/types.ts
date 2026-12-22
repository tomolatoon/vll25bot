/**
 * DB層の型定義
 *
 * データベースに関連する型はここに定義する。
 * Features層から再エクスポートして後方互換を維持すること。
 */

/**
 * 配信の状態
 * - pending: 送信待ち（再送待ちを含む）
 * - sending: 送信中
 * - failed: 送信をあきらめた。登録者が日時を指定して編集すると pending に戻る
 */
export type ReminderStatus = "pending" | "sending" | "failed";

/** リマインダーのデータモデル */
export interface Reminder {
    id: string;
    channelId: string;
    message: string;
    /** Unixタイムスタンプ (ミリ秒) */
    remindAt: number;
    /** Unixタイムスタンプ (ミリ秒) */
    createdAt: number;
    createdBy: string;
    guildId: string;
    replyMessageId?: string | null;
    replyChannelId?: string | null;
    /** 楽観的ロック用バージョン番号 */
    version: number;
    status: ReminderStatus;
    /** 送信に失敗した回数 */
    attempts: number;
    /** 再送する日時 (ミリ秒)。null なら remindAt に送る */
    nextAttemptAt: number | null;
    /** 最後の失敗の理由（利用者に見せる文） */
    lastError: string | null;
}

/** リマインダー作成時のデータ（id と createdAt は自動生成。配信の状態は Repository だけが変える） */
export type ReminderData = Omit<
    Reminder,
    "id" | "createdAt" | "status" | "attempts" | "nextAttemptAt" | "lastError"
>;

/** リマインダー検索フィルター */
export interface FilterOptions {
    channelId?: string;
    guildId?: string;
    minRemindAt?: number;
    maxRemindAt?: number;
}
