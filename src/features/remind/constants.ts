// ─── Embed カラー ───
export const REMIND_COLOR_SUCCESS = 0x00ff00; // 緑
export const REMIND_COLOR_WARN = 0xffff00; // 黄
export const REMIND_COLOR_ERROR = 0xff0000; // 赤
export const REMIND_COLOR_INFO = 0x0099ff; // 青

// ─── タイマー関連 ───
/** リマインダーの定期チェック間隔 (ms) */
export const CHECK_INTERVAL_MS = 60 * 1000;
/** 初回チェックまでの遅延 (ms) */
export const INITIAL_CHECK_DELAY_MS = 1000;
/** スケジューリングバッファ (ms) */
export const SCHEDULE_BUFFER_MS = 10 * 1000;

// ─── 送信 ───
/** 期限の確認の間隔の上限 (ms) */
export const SCHEDULER_MAX_WAIT_MS = 60 * 1000;
/** 停止するときに送信中のものを待つ時間の上限 (ms) */
export const SCHEDULER_STOP_TIMEOUT_MS = 10 * 1000;
/** 失敗してから再送するまでの時間 (ms)。n 回目の失敗のあとは n 番目の値を使い、使い切ったらあきらめる */
export const RETRY_DELAYS_MS: readonly number[] = [
    30 * 1000,
    60 * 1000,
    5 * 60 * 1000,
    15 * 60 * 1000,
    60 * 60 * 1000,
];
/** nonce の最大文字数（Discord の上限） */
export const NONCE_MAX_LENGTH = 25;

// ─── UI 表示制限 ───
/** 一覧表示のメッセージプレビュー文字数 */
export const LIST_MESSAGE_PREVIEW_LENGTH = 50;
/** セレクトメニューのメッセージプレビュー文字数 */
export const SELECT_MESSAGE_PREVIEW_LENGTH = 20;
/** 変更内容に表示するメッセージのプレビュー文字数 */
export const CHANGE_MESSAGE_PREVIEW_LENGTH = 200;

// ─── 入力の上限 ───
/** リマインダーのメッセージの最大文字数（Discord のメッセージ本文の上限） */
export const REMINDER_MESSAGE_MAX_LENGTH = 2000;

// ─── アクション系 ID プレフィックス（`:` は連結子として分離） ───
export const BUTTON_ID_REMIND_CANCEL = "remind_cancel" as const;
export const BUTTON_ID_REMIND_EDIT = "remind_edit" as const;
export const BUTTON_ID_REMIND_COPY_ID = "remind_copy_id" as const;
export const BUTTON_ID_REMIND_RELOAD = "remind_reload" as const;
export const MODAL_ID_REMIND_EDIT = "remind_edit_modal" as const;
export const DISABLED_ID_EDIT = "disabled_edit" as const;
export const DISABLED_ID_CANCEL = "disabled_cancel" as const;

// ─── リスト操作用プレフィックス ───
/** remind_list_* ハンドラーの catch-all プレフィックス（startsWith フォールバック用） */
export const LIST_NAV_CATCH_ALL_PREFIX = "remind_list_" as const;
export const LIST_SELECT_PREFIX = "remind_list_select" as const;
export const LIST_NAV_PREV_PREFIX = "remind_list_prev" as const;
export const LIST_NAV_NEXT_PREFIX = "remind_list_next" as const;
export const LIST_NAV_PAGE_PREFIX = "remind_list_page" as const;
export const LIST_ORDER_PREFIX = "remind_list_order" as const;
export const LIST_SHOW_PREFIX = "remind_list_show" as const;
export const LIST_EDIT_PREFIX = "remind_list_edit" as const;
export const LIST_CANCEL_PREFIX = "remind_list_cancel" as const;
export const LIST_RELOAD_PREFIX = "remind_list_reload" as const;
export const LIST_PAGE_JUMP_PREFIX = "remind_list_jump" as const;

// 有効なリスト操作用プレフィックスの集合
export const LIST_PREFIXES = new Set([
    LIST_SELECT_PREFIX,
    LIST_NAV_PREV_PREFIX,
    LIST_NAV_NEXT_PREFIX,
    LIST_NAV_PAGE_PREFIX,
    LIST_ORDER_PREFIX,
    LIST_SHOW_PREFIX,
    LIST_EDIT_PREFIX,
    LIST_CANCEL_PREFIX,
    LIST_RELOAD_PREFIX,
    LIST_PAGE_JUMP_PREFIX,
]) as ReadonlySet<string>;

/** 数字絵文字（1〜10） */
export const NUMBER_EMOJIS = [
    "1️⃣",
    "2️⃣",
    "3️⃣",
    "4️⃣",
    "5️⃣",
    "6️⃣",
    "7️⃣",
    "8️⃣",
    "9️⃣",
    "🔟",
] as const;

// ─── 移行 ───
/** 旧形式のリマインダーのファイル名（起動時に DB へ取り込む） */
export const LEGACY_JSON_FILE_NAME = "reminders.json";
