import { describe, expect, test } from "bun:test";
import type { Reminder } from "@db/types";
import type { ModalBuilder } from "discord.js";
import { buildReminderDetailEmbed } from "../src/features/remind/components/embeds";
import { buildEditReminderModal } from "../src/features/remind/components/modals";
import { buildChangesArray } from "../src/features/remind/utils/validation";

const REMINDER: Reminder = {
    id: "id",
    channelId: "channel",
    message: "本文",
    remindAt: Date.UTC(2030, 0, 1),
    createdAt: Date.UTC(2029, 0, 1),
    createdBy: "user",
    guildId: "guild",
    replyMessageId: null,
    replyChannelId: null,
    version: 0,
};

type TextInputJson = {
    custom_id: string;
    value?: string;
    label: string;
    max_length?: number;
};

/** モーダルの JSON から、custom_id が message の入力欄を返す */
function messageInputOf(modal: ModalBuilder): TextInputJson {
    const rows = modal.toJSON().components as unknown as {
        components: TextInputJson[];
    }[];
    const input = rows
        .flatMap((row) => row.components)
        .find((c) => c.custom_id === "message");
    if (!input) throw new Error("message の入力欄がありません");
    return input;
}

describe("リマインダーの表示", () => {
    test("2000文字の詳細を表示できる", () => {
        const message = "あ".repeat(2000);
        expect(
            buildReminderDetailEmbed({ ...REMINDER, message }).toJSON()
                .description,
        ).toContain(message);
    });

    test("変更内容の本文は200文字に切り詰める", () => {
        expect(buildChangesArray({ message: "あ".repeat(2000) })).toEqual([
            `📝 メッセージ: ${"あ".repeat(200)}...`,
        ]);
    });

    test("2000文字を超える本文は切り詰めてモーダルに表示する", () => {
        const input = messageInputOf(
            buildEditReminderModal("id", "あ".repeat(4001)),
        );
        expect(input.value).toHaveLength(2000);
        expect(input.max_length).toBe(2000);
        expect(input.label).toBe("メッセージ（2000文字に切り詰めています）");
    });

    test("切り詰めても絵文字のサロゲートペアを分けない", () => {
        // 2000番目の要素が絵文字の上位サロゲートになる本文
        const input = messageInputOf(
            buildEditReminderModal("id", `${"あ".repeat(1999)}😀😀`),
        );
        expect(input.value).toBe("あ".repeat(1999));
    });

    test("変更内容の切り詰めでも絵文字のサロゲートペアを分けない", () => {
        expect(
            buildChangesArray({ message: `${"あ".repeat(199)}😀😀` }),
        ).toEqual([`📝 メッセージ: ${"あ".repeat(199)}...`]);
    });

    test("2000文字以内の本文はそのまま表示する", () => {
        const input = messageInputOf(buildEditReminderModal("id", "本文"));
        expect(input.value).toBe("本文");
        expect(input.label).toBe("メッセージ");
    });
});
