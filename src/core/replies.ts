/**
 * replies.ts - 複数の場所で使う、本人だけに見せる返答
 */
import { type InteractionReplyOptions, MessageFlags } from "discord.js";

/** 想定外の失敗 */
export const FAILURE_REPLY = {
    content: "❌ エラーが発生しました。",
    flags: MessageFlags.Ephemeral,
} as const satisfies InteractionReplyOptions;

/** 更新前の Bot が表示した画面など、customId を扱えないとき */
export const STALE_SCREEN_REPLY = {
    content:
        "❌ この画面は古いため操作できません。もう一度コマンドを実行して開き直してください。",
    flags: MessageFlags.Ephemeral,
} as const satisfies InteractionReplyOptions;
