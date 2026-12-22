/** /remind add、/remind modify、編集モーダルの結果を、実際のサービスで確かめる */
import { describe, expect, mock, test } from "bun:test";
import { parseCustomId } from "@core/custom-id";
import { openDatabase } from "@db/client";
import { ReminderRepository } from "@db/repositories/reminder-repository";
import {
    type ChatInputCommandInteraction,
    MessageFlags,
    type ModalSubmitInteraction,
    PermissionFlagsBits,
} from "discord.js";
import { createEditModalHandler } from "../src/features/remind/handlers/modal-edit";
import { ReminderService } from "../src/features/remind/services/reminder-service";
import { createAddSubcommand } from "../src/features/remind/subcommands/add";
import { createCancelSubcommand } from "../src/features/remind/subcommands/cancel";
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
    const editReply = mock(async (_payload: unknown) => ({
        id: "m1",
        channelId: "c1",
    }));
    const reply = mock(async (_payload: unknown) => {});
    const interaction = {
        customId: "remind_edit_modal:r1:0",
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
        reply,
        deferReply: mock(async () => {}),
        editReply,
    };
    return {
        repository,
        deps,
        editReply,
        reply,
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
        await createEditModalHandler(deps).execute(
            modal,
            parseCustomId(modal.customId).args,
        );
        expect(editReply.mock.calls).toEqual([[DATETIME_REQUIRED]]);
        expect(repository.findById("r1")?.message).toBe("本文");
    });
});

describe("編集モーダルの version", () => {
    const INPUT = { message: "新しい本文", datetime: "10分後" };

    test("開いた時点から変わっていなければ編集する", async () => {
        const { repository, deps, modal } = setup(INPUT);
        repository.create(reminderOf());
        await createEditModalHandler(deps).execute(
            modal,
            parseCustomId(modal.customId).args,
        );
        expect(repository.findById("r1")?.message).toBe("新しい本文");
    });

    test("本人だけに見える形で応答を保留する", async () => {
        const { repository, deps, modal } = setup(INPUT);
        repository.create(reminderOf());
        await createEditModalHandler(deps).execute(
            modal,
            parseCustomId(modal.customId).args,
        );
        expect(modal.deferReply).toHaveBeenCalledWith({
            flags: MessageFlags.Ephemeral,
        });
    });

    test("開いている間に送信先も変わって送れなくなっていたら、変更されたことを伝える", async () => {
        const { repository, deps, modal, editReply } = setup(INPUT);
        repository.create(reminderOf());
        repository.update("r1", { channelId: "deleted" });
        await createEditModalHandler(deps).execute(
            modal,
            parseCustomId(modal.customId).args,
        );
        expect(editReply.mock.calls).toEqual([
            [{ content: expect.stringContaining("別の画面で変更されました") }],
        ]);
    });

    test("開いている間に変わっていたら断る", async () => {
        const { repository, deps, modal, editReply } = setup(INPUT);
        repository.create(reminderOf());
        repository.update("r1", { message: "先の編集" });
        await createEditModalHandler(deps).execute(
            modal,
            parseCustomId(modal.customId).args,
        );
        expect(editReply.mock.calls).toEqual([
            [{ content: expect.stringContaining("別の画面で変更されました") }],
        ]);
        expect(repository.findById("r1")?.message).toBe("先の編集");
    });

    test.each(["remind_edit_modal:r1", "remind_edit_modal:r1:x"])(
        "%s のように version がなければ、開き直すように返答する",
        async (customId) => {
            const { repository, deps, modal, editReply } = setup(INPUT);
            Object.assign(modal, { customId });
            repository.create(reminderOf());
            await createEditModalHandler(deps).execute(
                modal,
                parseCustomId(modal.customId).args,
            );
            expect(editReply.mock.calls).toEqual([
                [{ content: expect.stringContaining("開き直してください") }],
            ]);
            expect(repository.findById("r1")?.message).toBe("本文");
        },
    );
});

describe("断る編集と解除", () => {
    const MESSAGE = { id: "r1", message: "新しい本文" };
    const NO_CHANNEL = {
        content: expect.stringContaining("送信先のチャンネルが見つからない"),
    };
    const NOT_OWNER = {
        content: expect.stringContaining("自分が登録したリマインダーのみ"),
    };

    test("送信先に送れなければ、/remind modify でも編集モーダルでも変えない", async () => {
        const { repository, deps, command, modal, reply, editReply } =
            setup(MESSAGE);
        repository.create(reminderOf({ channelId: "deleted" }));
        await createModifySubcommand(deps).execute(command);
        expect(reply.mock.calls).toMatchObject([[NO_CHANNEL]]);
        await createEditModalHandler(deps).execute(
            modal,
            parseCustomId(modal.customId).args,
        );
        expect(editReply.mock.calls).toMatchObject([[NO_CHANNEL]]);
        expect(repository.findById("r1")?.message).toBe("本文");
    });

    test("ほかの人のリマインダーは、編集も解除もしない", async () => {
        const { repository, deps, command, reply, editReply } = setup(MESSAGE);
        repository.create(reminderOf({ createdBy: "other" }));
        await createModifySubcommand(deps).execute(command);
        expect(reply.mock.calls).toMatchObject([[NOT_OWNER]]);
        await createCancelSubcommand(deps).execute(command);
        expect(editReply.mock.calls).toMatchObject([[NOT_OWNER]]);
        expect(repository.findById("r1")?.message).toBe("本文");
    });
});

describe("受け付けない日時", () => {
    const CASES = [
        ["2/30 10:00", "存在しない日時です"],
        ["2020/1/1 10:00", "未来の日時を指定してください"],
        ["あとで", "日時の形式を正しく入力してください"],
    ] as const;

    test.each(CASES)("%s なら「%s」と伝える", async (datetime, expected) => {
        const { repository, deps, command, modal, reply, editReply } = setup({
            id: "r1",
            message: "本文",
            datetime,
        });
        const refusal = { content: expect.stringContaining(expected) };
        repository.create(reminderOf());

        await createAddSubcommand(deps).execute(command);
        await createModifySubcommand(deps).execute(command);
        expect(reply.mock.calls).toMatchObject([[refusal], [refusal]]);
        await createEditModalHandler(deps).execute(
            modal,
            parseCustomId(modal.customId).args,
        );
        expect(editReply.mock.calls).toMatchObject([[refusal]]);
        expect(repository.findAll()).toHaveLength(1);
        expect(repository.findById("r1")?.version).toBe(0);
    });
});
