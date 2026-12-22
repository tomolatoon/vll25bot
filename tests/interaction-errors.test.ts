/** 想定外の失敗を client がまとめて利用者に知らせることを確かめる */
import { expect, mock, test } from "bun:test";
import { CustomClient } from "@core/client";
import type { Command, Feature } from "@core/types";
import { openDatabase } from "@db/client";
import {
    type ButtonInteraction,
    MessageFlags,
    PermissionFlagsBits,
    SlashCommandBuilder,
} from "discord.js";
import kanwa from "../src/features/misc/commands/kanwa";
import { createRemindFeature } from "../src/features/remind/index";
import { fakeChannel, fakeGuild, fakeMember } from "./helpers/fake-discord";

const ERROR_REPLY = {
    content: "❌ エラーが発生しました。",
    flags: MessageFlags.Ephemeral,
};

/** 機能を登録した client に操作を渡し、処理が終わったあとの操作を返す */
async function run(feature: Partial<Feature>, overrides: object) {
    const client = new CustomClient([
        { name: "test", commands: [], handlers: [], ...feature },
    ]);
    const defer = mock(async () => {
        interaction.deferred = true;
    });
    const interaction = {
        deferred: false,
        replied: false,
        isChatInputCommand: () => false,
        isButton: () => false,
        isRepliable: () => true,
        deferUpdate: defer,
        deferReply: defer,
        deleteReply: mock(async () => {}),
        reply: mock(async (_payload: unknown) => {}),
        editReply: mock(async (_payload: unknown) => {}),
        followUp: mock(async (_payload: unknown) => {}),
        ...overrides,
    };
    client.emit("interactionCreate", interaction as never);
    // リスナーは非同期に動くため、処理が終わるのを待つ
    await Bun.sleep(10);
    client.destroy();
    return interaction;
}

/** コマンドを実行した操作 */
function commandOf(
    commandName: string,
    options: Record<string, string> = {},
    overrides: object = {},
) {
    return {
        commandName,
        isChatInputCommand: () => true,
        options: {
            getString: (name: string) => options[name] ?? null,
            getInteger: () => null,
            getChannel: () => null,
            getSubcommand: () => options.subcommand,
        },
        ...overrides,
    };
}

test("応答する前に失敗したら、reply で本人だけに知らせる", async () => {
    const command: Command = {
        data: new SlashCommandBuilder().setName("broken").setDescription("x"),
        execute: async () => {
            throw new Error("想定外");
        },
    };
    const interaction = await run({ commands: [command] }, commandOf("broken"));
    expect(interaction.reply.mock.calls).toEqual([[ERROR_REPLY]]);
    expect(interaction.followUp).not.toHaveBeenCalled();
});

test("応答を保留したあとに失敗したら、元のメッセージを変えずに本人だけに知らせる", async () => {
    const interaction = await run(
        {
            handlers: [
                {
                    idPrefix: "test_fail",
                    type: "BUTTON",
                    async execute(button: ButtonInteraction) {
                        await button.deferUpdate();
                        throw new Error("通信エラー");
                    },
                },
            ],
        },
        { customId: "test_fail:x", isButton: () => true },
    );
    expect(interaction.editReply).not.toHaveBeenCalled();
    expect(interaction.followUp.mock.calls).toEqual([[ERROR_REPLY]]);
});

test("/kanwa が応答を消したあとに送信に失敗しても、本人に知らせる", async () => {
    const interaction = await run(
        { commands: [kanwa] },
        commandOf(
            "kanwa",
            {},
            {
                channel: {
                    send: async () => {
                        throw new Error("権限なし");
                    },
                },
            },
        ),
    );
    expect(interaction.deleteReply).toHaveBeenCalledTimes(1);
    expect(interaction.followUp.mock.calls).toEqual([[ERROR_REPLY]]);
});

test("/remind add で DB に登録できなければ、本人に知らせる", async () => {
    const db = openDatabase(":memory:");
    const feature = createRemindFeature({ db });
    db.close();

    const canSend = [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
    ];
    const channel = fakeChannel({
        id: "channel",
        grants: { user: canSend, bot: canSend },
    });
    const guild = fakeGuild({ id: "guild", channels: [channel] });
    const interaction = await run(
        feature,
        commandOf(
            "remind",
            { subcommand: "add", message: "本文", datetime: "10分後" },
            {
                guild,
                guildId: "guild",
                channel,
                user: { id: "user" },
                member: fakeMember("user", guild),
                inCachedGuild: () => true,
            },
        ),
    );
    expect(interaction.followUp.mock.calls).toEqual([[ERROR_REPLY]]);
    expect(interaction.editReply).not.toHaveBeenCalled();
});
