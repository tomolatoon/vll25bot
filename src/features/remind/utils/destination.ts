/**
 * destination.ts - リマインダーの送信先と本文の確認
 *
 * Bot が代わりに送信するため、実行者が自分では送れないチャンネルや
 * メンションを、リマインダー経由で使えないようにする。
 */
import {
    canMentionEveryone,
    canSendMessages,
    isInaccessibleError,
} from "@lib/channel-permissions";
import type { Guild, GuildBasedChannel, GuildMember } from "discord.js";
import { REMINDER_MESSAGE_MAX_LENGTH } from "../constants";
import { hasRestrictedMention } from "./mentions";

export type DestinationResult =
    | { success: true }
    | { success: false; error: string };

const ERROR_TOO_LONG = `メッセージは${REMINDER_MESSAGE_MAX_LENGTH}文字以内で入力してください。`;
const ERROR_NOT_SENDABLE =
    "送信先のチャンネルが見つからないか、メッセージを送信する権限がありません。";
const ERROR_BOT_NOT_SENDABLE =
    "Bot に送信先のチャンネルへメッセージを送信する権限がありません。";
const ERROR_MENTION_FORBIDDEN =
    "このチャンネルで @everyone、@here、またはこのロールにメンションする権限がありません。";

/**
 * リマインダーを登録・編集してよいかを確認する
 * @precondition member は guild のメンバーで、情報が最新である（インタラクションのメンバーなど）
 * @postcondition 次をすべて満たすときだけ success: true を返す。
 *   本文が上限以内、送信先がテキストチャンネル、実行者と Bot の両方が送信でき、
 *   制限の対象になるメンションを含むなら実行者が MentionEveryone を持つ
 * @throws 通信エラーなど、対象がないこと・アクセスできないこと以外のエラー
 */
export async function validateDestination(input: {
    guild: Guild;
    member: GuildMember;
    channelId: string;
    message: string;
}): Promise<DestinationResult> {
    const { guild, member, channelId, message } = input;
    if (message.length > REMINDER_MESSAGE_MAX_LENGTH) {
        return { success: false, error: ERROR_TOO_LONG };
    }

    let channel: GuildBasedChannel | null;
    try {
        channel = await guild.channels.fetch(channelId);
    } catch (error) {
        if (isInaccessibleError(error)) {
            return { success: false, error: ERROR_NOT_SENDABLE };
        }
        throw error;
    }
    if (!channel?.isTextBased() || !(await canSendMessages(channel, member))) {
        return { success: false, error: ERROR_NOT_SENDABLE };
    }

    const bot = await guild.members.fetchMe();
    if (!(await canSendMessages(channel, bot))) {
        return { success: false, error: ERROR_BOT_NOT_SENDABLE };
    }

    const isRoleMentionable = (roleId: string) =>
        guild.roles.cache.get(roleId)?.mentionable ?? false;
    if (
        hasRestrictedMention(message, isRoleMentionable) &&
        !canMentionEveryone(channel, member)
    ) {
        return { success: false, error: ERROR_MENTION_FORBIDDEN };
    }

    return { success: true };
}
