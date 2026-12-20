import { describe, expect, test } from "bun:test";
import { type Message, PermissionFlagsBits } from "discord.js";
import {
    findReadableMessage,
    parseMessageUrl,
} from "../src/features/misc/services/message-access";
import { fakeChannel, fakeClient, fakeGuild } from "./helpers/fake-discord";

const USER = "user";
const V = PermissionFlagsBits.ViewChannel;
const H = PermissionFlagsBits.ReadMessageHistory;
const MESSAGE = { id: "message" } as unknown as Message;
const LOCATION = {
    guildId: "guild",
    channelId: "channel",
    messageId: "message",
};

/** 実行者の権限とサーバーへの参加を指定して、偽のクライアントを作る */
function setup(options: { grants?: bigint[]; member?: boolean } = {}) {
    const channel = fakeChannel({
        id: "channel",
        grants: { [USER]: options.grants ?? [V, H] },
        messages: { message: MESSAGE },
    });
    const guild = fakeGuild({
        id: "guild",
        channels: [channel],
        memberIds: options.member === false ? [] : [USER],
    });
    return { client: fakeClient([guild]), guild, channel };
}

describe("転送するメッセージの取得", () => {
    test("閲覧できる人にはメッセージを返す", async () => {
        const { client } = setup();
        expect(await findReadableMessage(client, LOCATION, USER)).toBe(MESSAGE);
    });

    test("ReadMessageHistory がない人には null を返す", async () => {
        const { client } = setup({ grants: [V] });
        expect(await findReadableMessage(client, LOCATION, USER)).toBeNull();
    });

    test("サーバーに参加していない人には null を返す", async () => {
        const { client } = setup({ member: false });
        expect(await findReadableMessage(client, LOCATION, USER)).toBeNull();
    });

    test("サーバー、チャンネル、メッセージがなければ null を返す", async () => {
        const { client } = setup();
        for (const location of [
            { ...LOCATION, guildId: "missing" },
            { ...LOCATION, channelId: "missing" },
            { ...LOCATION, messageId: "missing" },
        ]) {
            expect(
                await findReadableMessage(client, location, USER),
            ).toBeNull();
        }
    });

    test("権限がなければメッセージを取得しない", async () => {
        const { client, channel } = setup({ grants: [] });
        await findReadableMessage(client, LOCATION, USER);
        expect(channel.messages.fetch).not.toHaveBeenCalled();
    });

    test("メンバー情報を取得し直す", async () => {
        const { client, guild } = setup();
        await findReadableMessage(client, LOCATION, USER);
        expect(guild.members.fetch).toHaveBeenCalledWith({
            user: USER,
            force: true,
        });
    });

    test("通信エラーは投げ直す", async () => {
        const { client, guild } = setup();
        (
            guild.channels.fetch as unknown as {
                mockImplementation: (f: () => never) => void;
            }
        ).mockImplementation(() => {
            throw new Error("通信エラー");
        });
        await expect(
            findReadableMessage(client, LOCATION, USER),
        ).rejects.toThrow("通信エラー");
    });
});

describe("メッセージ URL の解析", () => {
    test.each([
        [
            "https://discord.com/channels/1/2/3",
            { guildId: "1", channelId: "2", messageId: "3" },
        ],
        [
            "https://canary.discord.com/channels/1/2/3",
            { guildId: "1", channelId: "2", messageId: "3" },
        ],
        ["https://discord.com/channels/@me/2/3", null],
        ["https://example.com/channels/1/2/3", null],
    ])("%s", (url, expected) => {
        expect(parseMessageUrl(url)).toEqual(expected);
    });
});
