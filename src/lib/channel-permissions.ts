/**
 * channel-permissions.ts - チャンネルに対する権限の判定
 *
 * Bot が代わりに読む・送る操作で、実行者が持たない権限を使わせないために使う。
 * 判定はメンバーの権限を見るだけで、Discord への送信は行わない
 * （非公開スレッドの参加確認だけは API を呼ぶ）。
 */
import {
    ChannelType,
    DiscordAPIError,
    DiscordjsErrorCodes,
    type GuildMember,
    type GuildTextBasedChannel,
    PermissionFlagsBits,
    RESTJSONErrorCodes,
} from "discord.js";

/** 「対象がない」か「アクセスできない」ことを示す Discord API のエラーコード */
const INACCESSIBLE_API_ERROR_CODES: ReadonlySet<number> = new Set([
    RESTJSONErrorCodes.UnknownChannel,
    RESTJSONErrorCodes.UnknownGuild,
    RESTJSONErrorCodes.UnknownMember,
    RESTJSONErrorCodes.UnknownMessage,
    RESTJSONErrorCodes.MissingAccess,
]);

/**
 * エラーが「対象がない」か「アクセスできない」ことを示すか
 * @postcondition 上記の API エラーか、別サーバーのチャンネルを指定したエラーなら true
 */
export function isInaccessibleError(error: unknown): boolean {
    if (error instanceof DiscordAPIError) {
        return (
            typeof error.code === "number" &&
            INACCESSIBLE_API_ERROR_CODES.has(error.code)
        );
    }
    return (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === DiscordjsErrorCodes.GuildChannelUnowned
    );
}

/**
 * チャンネルを閲覧できるか
 * @precondition member は channel と同じサーバーのメンバーである
 * @postcondition ViewChannel を持つときだけ true。
 *   非公開スレッドでは、さらにスレッドの参加者か ManageThreads を持つ人に限る
 * @throws 参加の確認で、アクセス不可以外のエラーが起きたとき
 */
export async function canViewChannel(
    channel: GuildTextBasedChannel,
    member: GuildMember,
): Promise<boolean> {
    const permissions = channel.permissionsFor(member);
    if (!permissions?.has(PermissionFlagsBits.ViewChannel)) return false;
    if (channel.type !== ChannelType.PrivateThread) return true;
    if (permissions.has(PermissionFlagsBits.ManageThreads)) return true;

    try {
        await channel.members.fetch({ member: member.id, force: true });
        return true;
    } catch (error) {
        if (isInaccessibleError(error)) return false;
        throw error;
    }
}

/**
 * チャンネルのメッセージ履歴を読めるか
 * @postcondition canViewChannel が true で、ReadMessageHistory も持つときだけ true
 */
export async function canReadHistory(
    channel: GuildTextBasedChannel,
    member: GuildMember,
): Promise<boolean> {
    return (
        hasPermission(
            channel,
            member,
            PermissionFlagsBits.ReadMessageHistory,
        ) && (await canViewChannel(channel, member))
    );
}

/**
 * チャンネルにメッセージを送信できるか
 * @postcondition canViewChannel が true で、スレッドなら SendMessagesInThreads、
 *   それ以外は SendMessages を持つときだけ true
 */
export async function canSendMessages(
    channel: GuildTextBasedChannel,
    member: GuildMember,
): Promise<boolean> {
    const required = channel.isThread()
        ? PermissionFlagsBits.SendMessagesInThreads
        : PermissionFlagsBits.SendMessages;
    return (
        hasPermission(channel, member, required) &&
        (await canViewChannel(channel, member))
    );
}

/**
 * @everyone、@here、メンションを許可していないロールにメンションできるか
 * @postcondition MentionEveryone を持つときだけ true
 */
export function canMentionEveryone(
    channel: GuildTextBasedChannel,
    member: GuildMember,
): boolean {
    return hasPermission(channel, member, PermissionFlagsBits.MentionEveryone);
}

function hasPermission(
    channel: GuildTextBasedChannel,
    member: GuildMember,
    permission: bigint,
): boolean {
    return channel.permissionsFor(member)?.has(permission) ?? false;
}
