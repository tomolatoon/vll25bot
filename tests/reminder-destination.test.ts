import { describe, expect, test } from "bun:test";
import { PermissionFlagsBits } from "discord.js";
import { validateDestination } from "../src/features/remind/utils/destination";
import { hasRestrictedMention } from "../src/features/remind/utils/mentions";
import { fakeChannel, fakeGuild, fakeMember } from "./helpers/fake-discord";

const USER = "user";
const BOT = "bot";
const V = PermissionFlagsBits.ViewChannel;
const S = PermissionFlagsBits.SendMessages;
const E = PermissionFlagsBits.MentionEveryone;
const MENTIONABLE_ROLE = "111";
const PROTECTED_ROLE = "222";

const NOT_SENDABLE =
    "送信先のチャンネルが見つからないか、メッセージを送信する権限がありません。";
const BOT_NOT_SENDABLE =
    "Bot に送信先のチャンネルへメッセージを送信する権限がありません。";
const MENTION_FORBIDDEN =
    "このチャンネルで @everyone、@here、またはこのロールにメンションする権限がありません。";
const TOO_LONG = "メッセージは2000文字以内で入力してください。";

/** 実行者と Bot の権限を指定して確認を実行する */
async function check(options: {
    message?: string;
    user?: bigint[];
    bot?: bigint[];
    channelId?: string;
}) {
    const channel = fakeChannel({
        id: "channel",
        grants: {
            [USER]: options.user ?? [V, S],
            [BOT]: options.bot ?? [V, S],
        },
    });
    const guild = fakeGuild({
        id: "guild",
        channels: [channel],
        memberIds: [USER],
        mentionableRoleIds: [MENTIONABLE_ROLE],
        botId: BOT,
    });
    return validateDestination({
        guild,
        member: fakeMember(USER, guild),
        channelId: options.channelId ?? "channel",
        message: options.message ?? "リマインダー",
    });
}

describe("送信先の確認", () => {
    test("実行者も Bot も送信できれば受け付ける", async () => {
        expect(await check({})).toEqual({ success: true });
    });

    test("2000文字は受け付ける", async () => {
        expect(await check({ message: "あ".repeat(2000) })).toEqual({
            success: true,
        });
    });

    test("2001文字は断る", async () => {
        expect(await check({ message: "あ".repeat(2001) })).toEqual({
            success: false,
            error: TOO_LONG,
        });
    });

    test("チャンネルがなければ断る", async () => {
        expect(await check({ channelId: "missing" })).toEqual({
            success: false,
            error: NOT_SENDABLE,
        });
    });

    test.each([
        ["閲覧できない", [S]],
        ["送信できない", [V]],
    ])("実行者が%s場合は断る", async (_label, user) => {
        expect(await check({ user })).toEqual({
            success: false,
            error: NOT_SENDABLE,
        });
    });

    test("Bot が送信できなければ断る", async () => {
        expect(await check({ bot: [V] })).toEqual({
            success: false,
            error: BOT_NOT_SENDABLE,
        });
    });

    test.each([
        "@everyone 集合",
        "@here 集合",
        `<@&${PROTECTED_ROLE}> 集合`,
        "<@&999> 存在しないロール",
    ])("MentionEveryone がない人の「%s」は断る", async (message) => {
        expect(await check({ message })).toEqual({
            success: false,
            error: MENTION_FORBIDDEN,
        });
    });

    test("MentionEveryone がある人の @everyone は受け付ける", async () => {
        expect(
            await check({ message: "@everyone 集合", user: [V, S, E] }),
        ).toEqual({ success: true });
    });

    test.each(["<@123> さん", `<@&${MENTIONABLE_ROLE}> 集合`])(
        "ユーザーとメンションを許可したロールだけなら受け付ける: %s",
        async (message) => {
            expect(await check({ message })).toEqual({ success: true });
        },
    );
});

describe("制限の対象になるメンションの検出", () => {
    const isMentionable = (roleId: string) => roleId === MENTIONABLE_ROLE;

    test.each([
        ["@everyone", true],
        ["@here", true],
        [`<@&${PROTECTED_ROLE}>`, true],
        [`<@&${MENTIONABLE_ROLE}>`, false],
        ["<@123>", false],
        ["メンションなし", false],
    ])("%s → %p", (message, expected) => {
        expect(hasRestrictedMention(message, isMentionable)).toBe(expected);
    });
});
