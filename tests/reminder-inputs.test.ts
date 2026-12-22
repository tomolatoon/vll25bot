/** /remind add、/remind modify、編集モーダルの結果を、実際のサービスで確かめる */
import { describe, expect, mock, test } from "bun:test";
import { openDatabase } from "@db/client";
import { ReminderRepository } from "@db/repositories/reminder-repository";
import {
    type ChatInputCommandInteraction,
    type ModalSubmitInteraction,
    PermissionFlagsBits,
} from "discord.js";
import { createEditModalHandler } from "../src/features/remind/handlers/modal-edit";
import { ReminderService } from "../src/features/remind/services/reminder-service";
import { createAddSubcommand } from "../src/features/remind/subcommands/add";
import { createModifySubcommand } from "../src/features/remind/subcommands/modify";
import { fakeChannel, fakeGuild, fakeMember } from "./helpers/fake-discord";
import { fakeNotifier } from "./helpers/fake-notifier";
import { reminderOf } from "./helpers/reminder";

const OWNER = "user";
const CAN_SEND = [
    PermissionFlagsBits.ViewChannel,
    PermissionFlagsBits.SendMessages,
];
const DATETIME_REQUIRED = {
    content: expect.stringContaining("新しい日時も指定してください"),
};

/** options をコマンドの引数かモーダルの入力として持つ操作を作る */
function setup(options: Record<string, string>) {
    const repository = new ReminderRepository(openDatabase(":memory:"));
    const deps = {
        reminderService: new ReminderService(repository, fakeNotifier(), {
            wake: () => {},
        }),
    };
    const channel = fakeChannel({
        id: "channel",
        grants: { [OWNER]: CAN_SEND, bot: CAN_SEND },
    });
    const guild = fakeGuild({ id: "guild", channels: [channel] });
    const editReply = mock(async (_payload: unknown) => {});
    const interaction = {
        customId: "remind_edit_modal:r1",
        guildId: "guild",
        guild,
        channel,
        user: { id: OWNER },
        member: fakeMember(OWNER, guild),
        options: {
            getString: (name: string) => options[name] ?? null,
            getChannel: () => null,
        },
        fields: { getTextInputValue: (name: string) => options[name] ?? "" },
        inCachedGuild: () => true,
        reply: mock(async () => {}),
        deferReply: mock(async () => {}),
        editReply,
        fetchReply: async () => ({ id: "m1", channelId: "c1" }),
    };
    return {
        repository,
        deps,
        editReply,
        command: interaction as unknown as ChatInputCommandInteraction,
        modal: interaction as unknown as ModalSubmitInteraction,
    };
}

describe("/remind add", () => {
    test("登録メッセージの場所を保存する", async () => {
        const { repository, deps, command } = setup({
            message: "本文",
            datetime: "10分後",
        });
        await createAddSubcommand(deps).execute(command);
        expect(repository.findAll()).toMatchObject([
            { message: "本文", replyMessageId: "m1", replyChannelId: "c1" },
        ]);
    });
});

describe("失敗したリマインダーを、日時を指定せずに編集する", () => {
    test("/remind modify は理由を添えて断る", async () => {
        const { repository, deps, command, editReply } = setup({
            id: "r1",
            message: "新しい本文",
        });
        repository.create(reminderOf());
        repository.markFailed("r1", "権限なし");
        await createModifySubcommand(deps).execute(command);
        expect(editReply.mock.calls).toEqual([[DATETIME_REQUIRED]]);
        expect(repository.findById("r1")?.message).toBe("本文");
    });

    test("編集モーダルは理由を添えて断る", async () => {
        const { repository, deps, modal, editReply } = setup({
            message: "新しい本文",
        });
        repository.create(reminderOf());
        repository.markFailed("r1", "権限なし");
        await createEditModalHandler(deps).execute(modal, "r1");
        expect(editReply.mock.calls).toEqual([[DATETIME_REQUIRED]]);
        expect(repository.findById("r1")?.message).toBe("本文");
    });
});
