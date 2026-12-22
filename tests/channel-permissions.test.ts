import { describe, expect, test } from "bun:test";
import {
    canMentionEveryone,
    canReadHistory,
    canSendMessages,
    canViewChannel,
    isInaccessibleError,
} from "@lib/channel-permissions";
import { ChannelType, PermissionFlagsBits } from "discord.js";
import { apiError, fakeChannel, fakeMember } from "./helpers/fake-discord";

const V = PermissionFlagsBits.ViewChannel;
const H = PermissionFlagsBits.ReadMessageHistory;
const S = PermissionFlagsBits.SendMessages;
const T = PermissionFlagsBits.SendMessagesInThreads;
const M = PermissionFlagsBits.ManageThreads;
const USER = "user";

type Case = [
    label: string,
    type: ChannelType,
    grants: bigint[],
    joined: boolean,
    view: boolean,
    history: boolean,
    send: boolean,
];

const CASES: Case[] = [
    ["通常・権限なし", ChannelType.GuildText, [], false, false, false, false],
    [
        "通常・閲覧なし",
        ChannelType.GuildText,
        [H, S],
        false,
        false,
        false,
        false,
    ],
    ["通常・閲覧のみ", ChannelType.GuildText, [V], false, true, false, false],
    ["通常・すべて", ChannelType.GuildText, [V, H, S], false, true, true, true],
    [
        "公開スレッド・SendMessages",
        ChannelType.PublicThread,
        [V, S],
        false,
        true,
        false,
        false,
    ],
    [
        "公開スレッド・SendMessagesInThreads",
        ChannelType.PublicThread,
        [V, T],
        false,
        true,
        false,
        true,
    ],
    [
        "非公開スレッド・不参加",
        ChannelType.PrivateThread,
        [V, H, T],
        false,
        false,
        false,
        false,
    ],
    [
        "非公開スレッド・参加",
        ChannelType.PrivateThread,
        [V, H, T],
        true,
        true,
        true,
        true,
    ],
    [
        "非公開スレッド・ManageThreads",
        ChannelType.PrivateThread,
        [V, H, T, M],
        false,
        true,
        true,
        true,
    ],
];

describe("チャンネル権限の判定", () => {
    test.each(CASES)(
        "%s",
        async (_label, type, grants, joined, view, history, send) => {
            const channel = fakeChannel({
                id: "channel",
                type,
                grants: { [USER]: grants },
                threadMembers: joined ? [USER] : [],
            });
            const member = fakeMember(USER);
            expect(await canViewChannel(channel, member)).toBe(view);
            expect(await canReadHistory(channel, member)).toBe(history);
            expect(await canSendMessages(channel, member)).toBe(send);
        },
    );

    test("MentionEveryone の有無を判定する", () => {
        const channel = fakeChannel({
            id: "channel",
            grants: {
                [USER]: [V, PermissionFlagsBits.MentionEveryone],
                other: [V],
            },
        });
        expect(canMentionEveryone(channel, fakeMember(USER))).toBe(true);
        expect(canMentionEveryone(channel, fakeMember("other"))).toBe(false);
    });
});

describe("アクセスできないことを示すエラー", () => {
    test.each([10003, 10004, 10007, 10008, 50001])(
        "コード %d はアクセス不可とみなす",
        (code) => {
            expect(isInaccessibleError(apiError(code))).toBe(true);
        },
    );

    test("別サーバーのチャンネルを指定したエラーはアクセス不可とみなす", () => {
        expect(isInaccessibleError({ code: "GuildChannelUnowned" })).toBe(true);
    });

    test("その他のエラーはアクセス不可とみなさない", () => {
        expect(isInaccessibleError(apiError(50013))).toBe(false);
        expect(isInaccessibleError(new Error("通信エラー"))).toBe(false);
    });
});
