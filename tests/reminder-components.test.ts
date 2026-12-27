import { afterEach, describe, expect, test } from "bun:test";
import type { Reminder } from "@db/types";
import type { ModalBuilder } from "discord.js";
import { buildSelectMenu } from "../src/features/remind/components/actions";
import {
    buildCancelEmbed,
    buildExecutedReminderEmbed,
    buildFailedReminderEmbed,
    buildListEmbed,
    buildReminderDetailEmbed,
    buildReminderEmbed,
} from "../src/features/remind/components/embeds";
import { buildEditReminderModal } from "../src/features/remind/components/modals";
import type { ListState } from "../src/features/remind/utils/list";
import { buildChangesArray } from "../src/features/remind/utils/validation";
import { reminderOf } from "./helpers/reminder";
import { restoreTimeZone, setTimeZone } from "./helpers/time-zone";

const REMINDER = reminderOf({ id: "id" });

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
    afterEach(restoreTimeZone);

    test("サーバーが UTC でも、詳細と一覧の選択肢の日時を日本時間で表示する", () => {
        setTimeZone("UTC");
        const reminder = reminderOf({
            remindAt: Date.parse("2026-01-16T00:05:00+09:00"),
        });
        const state: ListState = { page: 0, order: "asc" };
        for (const shown of [
            buildReminderDetailEmbed(reminder),
            buildSelectMenu([reminder], state),
        ]) {
            expect(JSON.stringify(shown.toJSON())).toContain(
                "2026/1/16 0:05:00",
            );
        }
    });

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
            buildEditReminderModal({ ...REMINDER, message: "あ".repeat(4001) }),
        );
        expect(input.value).toHaveLength(2000);
        expect(input.max_length).toBe(2000);
        expect(input.label).toBe("メッセージ（2000文字に切り詰めています）");
    });

    test("切り詰めても絵文字のサロゲートペアを分けない", () => {
        // 2000番目の要素が絵文字の上位サロゲートになる本文
        const input = messageInputOf(
            buildEditReminderModal({
                ...REMINDER,
                message: `${"あ".repeat(1999)}😀😀`,
            }),
        );
        expect(input.value).toBe("あ".repeat(1999));
    });

    test("変更内容の切り詰めでも絵文字のサロゲートペアを分けない", () => {
        expect(
            buildChangesArray({ message: `${"あ".repeat(199)}😀😀` }),
        ).toEqual([`📝 メッセージ: ${"あ".repeat(199)}...`]);
    });

    test("2000文字以内の本文はそのまま表示する", () => {
        const input = messageInputOf(
            buildEditReminderModal({ ...REMINDER, message: "本文" }),
        );
        expect(input.value).toBe("本文");
        expect(input.label).toBe("メッセージ");
    });
});

describe("送信に失敗したリマインダーの表示", () => {
    const failed = reminderOf({
        status: "failed",
        lastError: "送信先のチャンネルが見つかりません。",
    });
    const state = { page: 0, order: "asc" } satisfies ListState;

    test("詳細と一覧に失敗の理由を表示する", () => {
        for (const embed of [
            buildReminderDetailEmbed(failed),
            buildListEmbed([failed], state, 1),
        ]) {
            expect(JSON.stringify(embed.toJSON())).toContain(
                "送信先のチャンネルが見つかりません。",
            );
        }
    });

    test("選択メニューの項目に、失敗したことを表示する", () => {
        const labelOf = (reminder: Reminder) =>
            buildSelectMenu([reminder], state).components[0]?.options[0]?.data
                .label;
        expect(labelOf(failed)).toContain("送信失敗");
        expect(labelOf(reminderOf())).not.toContain("送信失敗");
    });

    test("長い本文でも、失敗の表示を組み立てられる", () => {
        const embed = buildFailedReminderEmbed({
            ...failed,
            message: "あ".repeat(6000),
        });
        expect(embed.data.description).toHaveLength(2000);
    });
});

describe("古いバージョンで登録した長い本文の表示", () => {
    // 以前のコマンドは6000文字まで受け付けていた
    const long = reminderOf({ message: "あ".repeat(6000) });

    test.each([
        ["登録済み", buildReminderEmbed],
        ["詳細", buildReminderDetailEmbed],
        ["送信済み", buildExecutedReminderEmbed],
        ["解除済み", buildCancelEmbed],
    ])("%sの表示を組み立てられる", (_name, build) => {
        const { description } = build(long).toJSON();
        expect(description).toContain("あ".repeat(2000));
        expect(description).not.toContain("あ".repeat(2001));
    });
});

test("編集モーダルの customId に、開いた時点の version を入れる", () => {
    const modal = buildEditReminderModal(reminderOf({ version: 3 }));
    expect(modal.data.custom_id).toBe("remind_edit_modal:r1:3");
});

describe("編集モーダルの日時", () => {
    const datetimeInputOf = (reminder: Reminder) =>
        JSON.parse(JSON.stringify(buildEditReminderModal(reminder)))
            .components[1].components[0];

    test("送信に失敗したリマインダーでは、日時を必須にする", () => {
        expect(datetimeInputOf(reminderOf({ status: "failed" }))).toMatchObject(
            { required: true, placeholder: "もう一度送る日時" },
        );
        expect(datetimeInputOf(reminderOf()).required).toBe(false);
    });
});
