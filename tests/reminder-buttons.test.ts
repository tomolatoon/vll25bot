import { describe, expect, mock, test } from "bun:test";
import { openDatabase } from "@db/client";
import { ReminderRepository } from "@db/repositories/reminder-repository";
import {
    type ButtonInteraction,
    MessageFlags,
    PermissionFlagsBits,
} from "discord.js";
import { LIST_CANCEL_PREFIX } from "../src/features/remind/constants";
import { createCancelHandler } from "../src/features/remind/handlers/action-cancel";
import { createEditHandler } from "../src/features/remind/handlers/action-edit";
import { createReloadHandler } from "../src/features/remind/handlers/action-reload";
import { createListCancelHandler } from "../src/features/remind/handlers/list-cancel";
import { ReminderService } from "../src/features/remind/services/reminder-service";
import { fakeChannel, fakeGuild, fakeMember } from "./helpers/fake-discord";
import { fakeNotifier } from "./helpers/fake-notifier";
import { reminderOf } from "./helpers/reminder";

const OWNER = "user";

/** 送信先を OWNER だけが見られるリマインダー r1 と、userId がボタンを押した操作を作る */
function setup(userId: string) {
    const repository = new ReminderRepository(openDatabase(":memory:"));
    repository.create(reminderOf());
    const notifier = fakeNotifier();
    const deps = {
        reminderService: new ReminderService(repository, notifier, {
            wake: () => {},
        }),
    };
    const guild = fakeGuild({
        id: "guild",
        channels: [
            fakeChannel({
                id: "channel",
                grants: { [OWNER]: [PermissionFlagsBits.ViewChannel] },
            }),
        ],
    });
    const editReply = mock(async (_payload: unknown) => {});
    const followUp = mock(async (_payload: unknown) => {});
    const reply = mock(async (_payload: unknown) => {});
    const showModal = mock(async (_payload: unknown) => {});
    const interaction = {
        customId: "button:r1",
        guildId: "guild",
        user: { id: userId },
        member: fakeMember(userId, guild),
        message: { embeds: [] },
        inCachedGuild: () => true,
        deferUpdate: mock(async () => {}),
        editReply,
        followUp,
        reply,
        showModal,
    } as unknown as ButtonInteraction;
    return {
        repository,
        notifier,
        deps,
        interaction,
        editReply,
        followUp,
        reply,
        showModal,
    };
}

/** すべての行を送信中にする */
function startSending(repository: ReminderRepository): void {
    repository.claimDue(Number.MAX_SAFE_INTEGER);
}

const SENDING_MESSAGE = {
    content: expect.stringContaining("送信中"),
    flags: MessageFlags.Ephemeral,
};

describe("更新ボタン", () => {
    test("閲覧できない人が押しても元のメッセージを書き換えない", async () => {
        const { deps, interaction, editReply, followUp } = setup("other");
        await createReloadHandler(deps).execute(interaction, "r1");
        expect(editReply).not.toHaveBeenCalled();
        expect(followUp).toHaveBeenCalledWith({
            content: "❌ このリマインダーを表示する権限がありません。",
            flags: MessageFlags.Ephemeral,
        });
    });

    test("送信に失敗したリマインダーなら、失敗の表示を保つ", async () => {
        const { repository, deps, interaction, editReply } = setup(OWNER);
        repository.markFailed("r1", "権限がありません。");
        await createReloadHandler(deps).execute(interaction, "r1");
        const shown = JSON.stringify(editReply.mock.calls[0]?.[0]);
        expect(shown).toContain("リマインダーを送信できませんでした");
        expect(shown).toContain("権限がありません。");
    });
});

describe("なくなったリマインダー", () => {
    test("更新ボタンは、送信されたか解除されたことを表示する", async () => {
        const { repository, deps, interaction, editReply } = setup(OWNER);
        repository.delete("r1");
        await createReloadHandler(deps).execute(interaction, "r1");
        expect(JSON.stringify(editReply.mock.calls[0]?.[0])).toContain(
            "すでに送信されたか、解除された可能性があります",
        );
    });
});

describe("登録解除ボタン", () => {
    test("登録メッセージの更新を待つ前に、応答を保留する", async () => {
        const { deps, notifier, interaction, editReply } = setup(OWNER);
        notifier.showCancelled.mockImplementation(async () => {
            expect(interaction.deferUpdate).toHaveBeenCalledTimes(1);
        });
        await createCancelHandler(deps).execute(interaction, "r1");
        expect(notifier.showCancelled).toHaveBeenCalledTimes(1);
        expect(JSON.stringify(editReply.mock.calls[0]?.[0])).toContain(
            "このリマインダーは解除されました",
        );
    });
});

describe("送信中の操作", () => {
    test("登録解除ボタンは断り、行とメッセージを変えない", async () => {
        const { repository, deps, interaction, editReply, followUp } =
            setup(OWNER);
        startSending(repository);
        await createCancelHandler(deps).execute(interaction, "r1");
        expect(followUp).toHaveBeenCalledWith(SENDING_MESSAGE);
        expect(editReply).not.toHaveBeenCalled();
        expect(repository.findById("r1")?.status).toBe("sending");
    });

    test("一覧の解除ボタンは断り、一覧を描き直さない", async () => {
        const { repository, deps, interaction, editReply, followUp } =
            setup(OWNER);
        startSending(repository);
        interaction.customId = `${LIST_CANCEL_PREFIX}:0:asc:r1`;
        await createListCancelHandler(deps).execute(interaction, "0");
        expect(followUp).toHaveBeenCalledWith(SENDING_MESSAGE);
        expect(editReply).not.toHaveBeenCalled();
    });

    test("編集ボタンは断り、モーダルを開かない", async () => {
        const { repository, deps, interaction, reply, showModal } =
            setup(OWNER);
        startSending(repository);
        await createEditHandler(deps).execute(interaction, "r1");
        expect(reply).toHaveBeenCalledWith(SENDING_MESSAGE);
        expect(showModal).not.toHaveBeenCalled();
    });
});
