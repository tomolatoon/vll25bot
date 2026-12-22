/** 一覧の画面を、ボタンの customId をたどって操作し、実際の DB とサービスで確かめる */
import { describe, expect, mock, test } from "bun:test";
import { parseCustomId } from "@core/custom-id";
import { openDatabase } from "@db/client";
import { ReminderRepository } from "@db/repositories/reminder-repository";
import {
    type ButtonInteraction,
    MessageFlags,
    type ModalSubmitInteraction,
    PermissionFlagsBits,
    type StringSelectMenuInteraction,
} from "discord.js";
import { createListButtonHandler } from "../src/features/remind/handlers/list-button";
import { createListSelectHandler } from "../src/features/remind/handlers/list-select";
import { createPageJumpModalHandler } from "../src/features/remind/handlers/modal-page";
import { ReminderService } from "../src/features/remind/services/reminder-service";
import { buildReminderListView } from "../src/features/remind/services/renderer";
import {
    type ListAction,
    type ListState,
    decodeList,
    encodeList,
} from "../src/features/remind/utils/list";
import { fakeChannel, fakeGuild, fakeMember } from "./helpers/fake-discord";
import { fakeNotifier } from "./helpers/fake-notifier";
import { reminderOf } from "./helpers/reminder";

const VIEWER = "viewer";
const OTHER = "other";
const SAME_TIME = Date.UTC(2031, 0, 1);

type View = {
    embeds: { toJSON(): { title?: string; fields?: { name: string }[] } }[];
    components: { toJSON(): unknown }[];
};

/** VIEWER は open と open2 を見られ、secret を見られないサーバーを作る */
function setup() {
    const repository = new ReminderRepository(openDatabase(":memory:"));
    const deps = {
        reminderService: new ReminderService(repository, fakeNotifier(), {
            wake: () => {},
        }),
    };
    const canView = { [VIEWER]: [PermissionFlagsBits.ViewChannel] };
    const guild = fakeGuild({
        id: "guild",
        channels: [
            fakeChannel({ id: "open", grants: canView }),
            fakeChannel({ id: "open2", grants: canView }),
            fakeChannel({ id: "secret", grants: {} }),
        ],
    });
    const member = fakeMember(VIEWER, guild);

    /** 同じ日時のリマインダーを count 件登録する。ID は <channelId><番号> */
    const add = (count: number, channelId: string, createdBy = OTHER) => {
        for (let i = 0; i < count; i++) {
            repository.create(
                reminderOf({
                    id: `${channelId}${i}`,
                    channelId,
                    createdBy,
                    remindAt: SAME_TIME,
                }),
            );
        }
    };
    const open = async (state: Partial<ListState>): Promise<View> => {
        const view = await buildReminderListView(deps.reminderService, member, {
            page: 0,
            order: "asc",
            ...state,
        });
        return { embeds: [view.embed], components: view.components };
    };

    const interactionOf = (customId: string, extra: object) => {
        const respond = () => mock(async (_payload: unknown) => {});
        return {
            customId,
            guildId: "guild",
            user: { id: VIEWER },
            member,
            inCachedGuild: () => true,
            deferUpdate: respond(),
            deferReply: respond(),
            editReply: respond(),
            followUp: respond(),
            reply: respond(),
            showModal: respond(),
            ...extra,
        };
    };
    /** customId を指定して、画面の操作を直接実行する */
    const run = {
        async button(customId: string) {
            const interaction = interactionOf(customId, {});
            await createListButtonHandler(deps).execute(
                interaction as unknown as ButtonInteraction,
                parseCustomId(customId).args,
            );
            return interaction;
        },
        async select(customId: string, id: string) {
            const interaction = interactionOf(customId, {
                values: [id],
                isStringSelectMenu: () => true,
            });
            await createListSelectHandler(deps).execute(
                interaction as unknown as StringSelectMenuInteraction,
                parseCustomId(customId).args,
            );
            return interaction;
        },
        async modal(customId: string, page: string) {
            const interaction = interactionOf(customId, {
                isFromMessage: () => true,
                fields: { getTextInputValue: () => page },
            });
            await createPageJumpModalHandler(deps).execute(
                interaction as unknown as ModalSubmitInteraction,
                parseCustomId(customId).args,
            );
            return interaction;
        },
    };
    /** 画面にある action のボタンを押す */
    const press = (view: View, action: ListAction) =>
        run.button(customIdOf(view, action));
    const select = async (view: View, id: string) =>
        shown(await run.select(customIdOf(view, "select"), id));
    const jump = async (customId: string, page: string) =>
        shown(await run.modal(customId, page));
    return { repository, guild, add, open, press, select, jump, run };
}

/** 画面にある、操作が action の customId */
function customIdOf(view: View, action: ListAction): string {
    const ids = [
        ...JSON.stringify(view.components.map((c) => c.toJSON())).matchAll(
            /"custom_id":"([^"]+)"/g,
        ),
    ].map((match) => match[1] ?? "");
    const found = ids.find((id) => id.startsWith(`rl:${action}:`));
    if (!found) throw new Error(`${action} のボタンがありません`);
    return found;
}

/** 書き換えたあとの画面 */
function shown(interaction: {
    editReply: ReturnType<typeof mock>;
}): View {
    return interaction.editReply.mock.calls[0]?.[0] as View;
}

/** 一覧にあるリマインダーの ID */
function idsIn(view: View): string[] {
    const fields = view.embeds[0]?.toJSON().fields ?? [];
    return fields.map((f) => f.name.match(/`(.+)`/)?.[1] ?? "");
}

function titleOf(view: View): string {
    return view.embeds[0]?.toJSON().title ?? "";
}

describe("一覧の操作", () => {
    test("ページの移動、並べ替え、選択をしても、絞り込みの条件を保つ", async () => {
        const { add, open, press, select } = setup();
        add(7, "open");
        add(7, "open2");
        add(7, "mine", VIEWER);

        const first = await open({ channelId: "open", userId: OTHER });
        expect(titleOf(first)).toContain("(1/2)");
        const second = shown(await press(first, "next"));
        expect(titleOf(second)).toContain("(2/2)");
        expect(idsIn(second)).toEqual(["open5", "open6"]);
        const reversed = shown(await press(second, "order"));
        expect(idsIn(reversed)).toEqual(["open1", "open0"]);
        const back = shown(await press(reversed, "prev"));
        expect(idsIn(back)[0]).toBe("open6");
        const selected = await select(back, "open6");
        expect(idsIn(selected)).toEqual(idsIn(back));

        const detail = shown(await press(selected, "show"));
        expect(JSON.stringify(detail.embeds[0]?.toJSON())).toContain("open6");
        const reloaded = shown(await press(selected, "reload"));
        expect(idsIn(reloaded)).toEqual(idsIn(back));
    });

    test("ページを番号で指定しても、絞り込みの条件を保つ", async () => {
        const { add, open, press, jump } = setup();
        add(7, "open");
        add(7, "open2");
        const first = await open({ channelId: "open", userId: OTHER });
        const { showModal } = await press(first, "page");
        const modal = JSON.stringify(showModal.mock.calls[0]?.[0]);
        expect(modal).toContain("1~2");
        const customId = modal.match(/"custom_id":"(rl:jump:[^"]+)"/)?.[1];
        const jumped = await jump(customId ?? "", "2");
        expect(idsIn(jumped)).toEqual(["open5", "open6"]);
    });

    test("最後のページの最後の1件を解除すると、1つ前のページを表示する", async () => {
        const { add, open, press, select } = setup();
        add(6, "open", VIEWER);
        const last = await open({ page: 1, channelId: "open", userId: VIEWER });
        expect(idsIn(last)).toEqual(["open5"]);
        const selected = await select(last, "open5");
        const after = shown(await press(selected, "cancel"));
        expect(titleOf(after)).toContain("(1/1)");
        expect(idsIn(after)).toHaveLength(5);
    });

    test("選択した自分のリマインダーの編集モーダルを開く", async () => {
        const { add, open, press, select } = setup();
        add(1, "open", VIEWER);
        const selected = await select(await open({ userId: VIEWER }), "open0");
        const { showModal } = await press(selected, "edit");
        expect(JSON.stringify(showModal.mock.calls[0]?.[0])).toContain(
            "remind_edit_modal:open0:0",
        );
    });
});

describe("操作できないとき", () => {
    const stale = {
        content: expect.stringContaining("開き直してください"),
        flags: MessageFlags.Ephemeral,
    };

    test("customId の形が崩れていれば、開き直すように返答する", async () => {
        const { run } = setup();
        for (const customId of ["rl:next", "rl:show:0:a:-:-:-"]) {
            const button = await run.button(customId);
            expect(button.reply.mock.calls).toEqual([[stale]]);
        }
        const select = await run.select("rl:select", "x");
        expect(select.reply.mock.calls).toEqual([[stale]]);
        const modal = await run.modal("rl:jump", "1");
        expect(modal.reply.mock.calls).toEqual([[stale]]);
    });

    test("ページ番号が1以上の数でなければ断る", async () => {
        const { run } = setup();
        for (const page of ["0", "-1", "abc"]) {
            const modal = await run.modal("rl:jump:0:a:-:-:-", page);
            expect(modal.reply.mock.calls).toMatchObject([
                [{ content: expect.stringContaining("有効なページ番号") }],
            ]);
            expect(modal.deferUpdate).not.toHaveBeenCalled();
        }
    });

    test("一覧を開いたあとに閲覧できなくなったものは、詳細を見せない", async () => {
        const { add, run } = setup();
        add(1, "secret");
        const { editReply } = await run.button("rl:show:0:a:-:-:secret0");
        expect(editReply.mock.calls).toEqual([
            [{ content: "❌ リマインダーが見つかりません。" }],
        ]);
    });

    test("ほかの人のリマインダーは編集モーダルを開かずに断る", async () => {
        const { add, run } = setup();
        add(1, "open");
        const { showModal, reply } = await run.button("rl:edit:0:a:-:-:open0");
        expect(showModal).not.toHaveBeenCalled();
        expect(reply).toHaveBeenCalledTimes(1);
    });
});

describe("一覧に含めるもの", () => {
    test("登録者で絞り込むと、ほかの人のものを含めない", async () => {
        const { add, open } = setup();
        add(1, "open");
        add(1, "open2", VIEWER);
        expect(idsIn(await open({ userId: VIEWER }))).toEqual(["open20"]);
        expect(idsIn(await open({}))).toEqual(["open0", "open20"]);
    });

    test("同じ日時のものは、登録した順にかかわらず ID の順に並べる", async () => {
        const { repository, open } = setup();
        for (const id of ["c", "a", "b"]) {
            repository.create(
                reminderOf({ id, createdBy: VIEWER, remindAt: SAME_TIME }),
            );
        }
        expect(idsIn(await open({}))).toEqual(["a", "b", "c"]);
        expect(idsIn(await open({ order: "desc" }))).toEqual(["c", "b", "a"]);
    });

    test("閲覧できないチャンネル宛てのものは、件数にもページ数にも含めない", async () => {
        const { add, open } = setup();
        add(5, "open");
        add(5, "secret");
        add(5, "deleted");
        const view = await open({ userId: OTHER });
        expect(titleOf(view)).toContain("(1/1)");
        expect(idsIn(view)).toEqual([
            "open0",
            "open1",
            "open2",
            "open3",
            "open4",
        ]);
    });

    test("自分のものは、送信先が削除されていても表示する", async () => {
        const { add, open } = setup();
        add(1, "deleted", VIEWER);
        expect(idsIn(await open({ userId: VIEWER }))).toEqual(["deleted0"]);
    });

    test("別のサーバーのものは表示しない", async () => {
        const { repository, open } = setup();
        repository.create(
            reminderOf({ guildId: "other", createdBy: VIEWER, id: "x" }),
        );
        expect(idsIn(await open({}))).toEqual([]);
    });

    test("同じチャンネルの確認は1回だけ行う", async () => {
        const { guild, add, open } = setup();
        add(5, "open");
        await open({ userId: OTHER });
        expect(guild.channels.fetch).toHaveBeenCalledTimes(1);
    });
});

describe("一覧の customId", () => {
    const SNOWFLAKE = "9".repeat(20);
    const UUID = "12345678-90ab-cdef-1234-567890abcdef";

    test("最も長い場合でも95文字に収まり、元の状態に戻せる", () => {
        const state: ListState = {
            page: 9999,
            order: "desc",
            channelId: SNOWFLAKE,
            userId: SNOWFLAKE,
        };
        const customId = encodeList("select", state, UUID);
        expect(customId).toHaveLength(95);
        expect(decodeList(parseCustomId(customId).args)).toEqual({
            action: "select",
            state,
            selectedId: UUID,
        });
    });

    test("省略した値は - とする", () => {
        const customId = encodeList("next", { page: 0, order: "asc" });
        expect(customId).toBe("rl:next:0:a:-:-:-");
        expect(decodeList(parseCustomId(customId).args)).toEqual({
            action: "next",
            state: { page: 0, order: "asc" },
        });
    });

    test.each([
        "rl",
        "rl:next",
        "rl:next:0:a:-:-",
        "rl:next:x:a:-:-:-",
        "rl:next:-1:a:-:-:-",
        "rl:next:0:asc:-:-:-",
        "rl:unknown:0:a:-:-:-",
        "rl:next:0:a:::",
    ])("形の崩れた %s は null にする", (customId) => {
        expect(decodeList(parseCustomId(customId).args)).toBeNull();
    });
});
