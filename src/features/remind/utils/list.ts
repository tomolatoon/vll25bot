/**
 * list.ts - 一覧の状態と customId
 *
 * customId の形は `rl:<操作>:<ページ>:<a|d>:<チャンネルID>:<ユーザーID>:<選択中のID>`。
 * 絞り込みの条件をすべて入れるので、どのボタンを押しても条件が変わらない。
 */
import { buildCustomId } from "@core/custom-id";
import type { SortOrder } from "@db/types";
import { LIST_ID_PREFIX } from "../constants";

/** 一覧の操作。customId が100文字に収まるよう、6文字以内にする */
const LIST_ACTIONS = [
    "prev",
    "page",
    "next",
    "reload",
    "order",
    "select",
    "show",
    "edit",
    "cancel",
    "jump",
] as const;

export type ListAction = (typeof LIST_ACTIONS)[number];

export interface ListState {
    /** 0から始まるページ番号 */
    page: number;
    order: SortOrder;
    /** 送信先での絞り込み。省略するとすべて */
    channelId?: string;
    /** 登録者での絞り込み。省略すると全員 */
    userId?: string;
}

/** 省略した値 */
const NONE = "-";
const ORDER_CODES = { asc: "a", desc: "d" } as const;
const PAGE_PATTERN = /^\d{1,4}$/;
/** 接頭辞を除いた値の数 */
const ARG_COUNT = 6;

export function encodeList(
    action: ListAction,
    state: ListState,
    selectedId?: string,
): string {
    return buildCustomId(
        LIST_ID_PREFIX,
        action,
        state.page,
        ORDER_CODES[state.order],
        state.channelId ?? NONE,
        state.userId ?? NONE,
        selectedId ?? NONE,
    );
}

/**
 * customId の引数を一覧の状態に戻す
 * @param args 接頭辞を除いた引数
 * @postcondition 形が崩れていれば null
 */
export function decodeList(args: readonly string[]): {
    action: ListAction;
    state: ListState;
    selectedId?: string;
} | null {
    if (args.length !== ARG_COUNT || args.includes("")) return null;
    const [actionName, page = "", orderCode, channelId, userId, selectedId] =
        args;

    const action = LIST_ACTIONS.find((name) => name === actionName);
    const order = (["asc", "desc"] as const).find(
        (name) => ORDER_CODES[name] === orderCode,
    );
    if (!action || !order || !PAGE_PATTERN.test(page)) return null;

    return {
        action,
        state: {
            page: Number.parseInt(page, 10),
            order,
            ...(channelId !== NONE && { channelId }),
            ...(userId !== NONE && { userId }),
        },
        ...(selectedId !== NONE && { selectedId }),
    };
}
