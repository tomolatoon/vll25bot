/** 想定外の失敗を client がまとめて利用者に知らせることを確かめる */
import { describe, expect, mock, spyOn, test } from "bun:test";
import { CustomClient } from "@core/client";
import type { Command, Feature } from "@core/types";
import { openDatabase } from "@db/client";
import { logger } from "@lib/logger";
import {
    type ButtonInteraction,
    MessageFlags,
    PermissionFlagsBits,
    RESTJSONErrorCodes,
    SlashCommandBuilder,
} from "discord.js";
import kanwa from "../src/features/misc/commands/kanwa";
import { createRemindFeature } from "../src/features/remind/index";
import {
    apiError,
    fakeChannel,
    fakeGuild,
    fakeMember,
} from "./helpers/fake-discord";

type Payload = { content?: string; flags?: number };
type Notice = { content?: string; ephemeral: boolean };

/** 本人だけに見えるエラーの表示 */
const PRIVATE_ERROR: Notice = {
    content: "❌ エラーが発生しました。",
    ephemeral: true,
};

/**
 * 機能を登録した client に操作を渡し、処理が終わったあとの操作を返す
 *
 * 応答は Discord と同じように扱う。deferReply の「考え中」が残っているときの followUp は、
 * 新しいメッセージにならず「考え中」を置き換え、公開か本人だけかも引き継ぐ。
 * notices には、画面に残ったメッセージを順に入れる。
 */
async function run(feature: Partial<Feature>, overrides: object) {
    const client = new CustomClient([
        { name: "test", commands: [], handlers: [], ...feature },
    ]);
    const notices: Notice[] = [];
    let thinking = false;
    const isEphemeral = (payload?: Payload) =>
        payload?.flags === MessageFlags.Ephemeral;
    const interaction = {
        deferred: false,
        replied: false,
        ephemeral: null as boolean | null,
        notices,
        isThinking: () => thinking,
        isChatInputCommand: () => false,
        isButton: () => false,
        isModalSubmit: () => false,
        isAnySelectMenu: () => false,
        isRepliable: () => true,
        deferUpdate: mock(async () => {
            interaction.deferred = true;
        }),
        deferReply: mock(async (payload?: Payload) => {
            interaction.deferred = true;
            interaction.ephemeral = isEphemeral(payload);
            thinking = true;
        }),
        deleteReply: mock(async () => {
            if (!thinking) throw apiError(RESTJSONErrorCodes.UnknownMessage);
            thinking = false;
        }),
        reply: mock(async (payload: Payload) => {
            if (interaction.replied || interaction.deferred) {
                throw new Error("すでに応答しています");
            }
            interaction.replied = true;
            interaction.ephemeral = isEphemeral(payload);
            notices.push({
                content: payload.content,
                ephemeral: isEphemeral(payload),
            });
        }),
        editReply: mock(async (payload: Payload) => {
            interaction.replied = true;
            thinking = false;
            notices.push({
                content: payload.content,
                ephemeral: interaction.ephemeral === true,
            });
        }),
        followUp: mock(async (payload: Payload) => {
            const ephemeral = thinking
                ? interaction.ephemeral === true
                : isEphemeral(payload);
            interaction.replied = true;
            thinking = false;
            notices.push({ content: payload.content, ephemeral });
        }),
        ...overrides,
    };
    client.emit("interactionCreate", interaction as never);
    // リスナーは非同期に動くため、処理が終わるのを待つ
    await Bun.sleep(10);
    client.destroy();
    return interaction;
}

/** execute を実行するコマンドを1つ持つ機能 */
function brokenFeature(execute: Command["execute"]): Partial<Feature> {
    const data = new SlashCommandBuilder()
        .setName("broken")
        .setDescription("x");
    return { commands: [{ data, execute }] };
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
    const feature = brokenFeature(async () => {
        throw new Error("想定外");
    });
    const interaction = await run(feature, commandOf("broken"));
    expect(interaction.notices).toEqual([PRIVATE_ERROR]);
});

test("応答したあとに失敗したら、応答を残したまま本人だけに知らせる", async () => {
    const replied = brokenFeature(async (interaction) => {
        await interaction.reply({ content: "結果" });
        throw new Error("想定外");
    });
    const edited = brokenFeature(async (interaction) => {
        await interaction.deferReply();
        await interaction.editReply({ content: "結果" });
        throw new Error("想定外");
    });
    for (const feature of [replied, edited]) {
        const interaction = await run(feature, commandOf("broken"));
        expect(interaction.notices).toEqual([
            { content: "結果", ephemeral: false },
            PRIVATE_ERROR,
        ]);
        expect(interaction.deleteReply).not.toHaveBeenCalled();
    }
});

test("公開で応答を保留しているときに失敗しても、本人だけに知らせる", async () => {
    const feature = brokenFeature(async (interaction) => {
        await interaction.deferReply();
        throw new Error("想定外");
    });
    const interaction = await run(feature, commandOf("broken"));
    expect(interaction.notices).toEqual([PRIVATE_ERROR]);
    expect(interaction.isThinking()).toBe(false);
});

test("知らせることにも失敗したら、両方の原因をサブコマンドの名前とともにログに残す", async () => {
    const error = spyOn(logger, "error").mockImplementation(() => {});
    const cause = new Error("想定外");
    const notifyError = new Error("通知の失敗");
    const feature = brokenFeature(async () => {
        throw cause;
    });
    await run(
        feature,
        commandOf(
            "broken",
            { subcommand: "add" },
            {
                reply: async () => {
                    throw notifyError;
                },
            },
        ),
    );
    const calls = error.mock.calls;
    error.mockRestore();
    expect(calls).toEqual([
        [expect.stringContaining("/broken add"), cause],
        [expect.any(String), notifyError],
    ]);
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
    expect(interaction.deleteReply).not.toHaveBeenCalled();
    expect(interaction.notices).toEqual([PRIVATE_ERROR]);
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
    expect(interaction.notices).toEqual([PRIVATE_ERROR]);
});

describe("DB のエラー", () => {
    /** DB を使えない remind 機能と、実行に要るサーバーの情報 */
    function setupBroken() {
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
        const context = {
            guild,
            guildId: "guild",
            channel,
            user: { id: "user" },
            member: fakeMember("user", guild),
            inCachedGuild: () => true,
        };
        return { feature, context };
    }

    test("/remind add で登録できなければ、本人だけに知らせる", async () => {
        const { feature, context } = setupBroken();
        const interaction = await run(
            feature,
            commandOf(
                "remind",
                { subcommand: "add", message: "本文", datetime: "10分後" },
                context,
            ),
        );
        expect(interaction.notices).toEqual([PRIVATE_ERROR]);
        expect(interaction.isThinking()).toBe(false);
    });

    test("編集モーダルで保存できなければ、「考え中」を残さずに知らせる", async () => {
        const { feature, context } = setupBroken();
        const interaction = await run(feature, {
            customId: "remind_edit_modal:r1:0",
            isModalSubmit: () => true,
            fields: { getTextInputValue: () => "本文" },
            ...context,
        });
        expect(interaction.deferReply).toHaveBeenCalledTimes(1);
        expect(interaction.notices).toEqual([PRIVATE_ERROR]);
        expect(interaction.isThinking()).toBe(false);
    });
});

test("該当するハンドラーがなければ、開き直すように本人だけに返答する", async () => {
    const stale = {
        content: expect.stringContaining("開き直してください"),
        flags: MessageFlags.Ephemeral,
    };
    for (const kind of ["isButton", "isAnySelectMenu", "isModalSubmit"]) {
        const interaction = await run(
            {},
            { customId: "remind_list_next:0:asc", [kind]: () => true },
        );
        expect(interaction.reply.mock.calls).toEqual([[stale]]);
    }
    const command = await run({}, commandOf("removed"));
    expect(command.reply).toHaveBeenCalledTimes(1);
});
