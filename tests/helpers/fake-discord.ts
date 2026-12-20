/**
 * テスト用の偽の Discord オブジェクト
 *
 * 権限の判定とメッセージの取得に使う部分だけを再現する。
 * 存在しないものを取得しようとすると、本物と同じコードの DiscordAPIError を投げる。
 */
import { mock } from "bun:test";
import {
    ChannelType,
    type Client,
    DiscordAPIError,
    type Guild,
    type GuildMember,
    type GuildTextBasedChannel,
    type Message,
    PermissionsBitField,
    RESTJSONErrorCodes,
} from "discord.js";

const THREAD_TYPES: ReadonlySet<ChannelType> = new Set([
    ChannelType.PublicThread,
    ChannelType.PrivateThread,
    ChannelType.AnnouncementThread,
]);

const NOT_FOUND_STATUS = 404;
const DEFAULT_BOT_ID = "bot";

/** 指定したコードの DiscordAPIError を作る */
export function apiError(code: number): DiscordAPIError {
    return new DiscordAPIError(
        { code, message: `テスト用のエラー (${code})` },
        code,
        NOT_FOUND_STATUS,
        "GET",
        "/test",
        {},
    );
}

/** 偽のメンバー */
export function fakeMember(id: string, guild?: Guild): GuildMember {
    return { id, user: { id }, guild } as unknown as GuildMember;
}

/** 偽のテキストチャンネル（スレッドを含む） */
export function fakeChannel(options: {
    id: string;
    type?: ChannelType;
    grants: Record<string, bigint[]>;
    threadMembers?: string[];
    messages?: Record<string, Message>;
}): GuildTextBasedChannel {
    const type = options.type ?? ChannelType.GuildText;
    const isThread = THREAD_TYPES.has(type);
    const threadMembers = options.threadMembers ?? [];
    const messages = options.messages ?? {};

    return {
        id: options.id,
        type,
        isThread: () => isThread,
        isTextBased: () => true,
        permissionsFor: (member: GuildMember) =>
            new PermissionsBitField(options.grants[member.id] ?? []),
        members: {
            fetch: mock(async ({ member }: { member: string }) => {
                if (!threadMembers.includes(member)) {
                    throw apiError(RESTJSONErrorCodes.UnknownMember);
                }
                return { id: member };
            }),
        },
        messages: {
            fetch: mock(async (messageId: string) => {
                const message = messages[messageId];
                if (!message) {
                    throw apiError(RESTJSONErrorCodes.UnknownMessage);
                }
                return message;
            }),
        },
    } as unknown as GuildTextBasedChannel;
}

/** 偽のサーバー */
export function fakeGuild(options: {
    id: string;
    channels?: GuildTextBasedChannel[];
    memberIds?: string[];
    mentionableRoleIds?: string[];
    botId?: string;
}): Guild {
    const channels = new Map(
        (options.channels ?? []).map((channel) => [channel.id, channel]),
    );
    const memberIds = options.memberIds ?? [];
    const roles = new Map(
        (options.mentionableRoleIds ?? []).map((id) => [
            id,
            { id, mentionable: true },
        ]),
    );
    const guild = {
        id: options.id,
        channels: {
            fetch: mock(async (channelId: string) => {
                const channel = channels.get(channelId);
                if (!channel) {
                    throw apiError(RESTJSONErrorCodes.UnknownChannel);
                }
                return channel;
            }),
        },
        members: {
            fetch: mock(async ({ user }: { user: string }) => {
                if (!memberIds.includes(user)) {
                    throw apiError(RESTJSONErrorCodes.UnknownMember);
                }
                return fakeMember(user, guild as unknown as Guild);
            }),
            fetchMe: mock(async () =>
                fakeMember(
                    options.botId ?? DEFAULT_BOT_ID,
                    guild as unknown as Guild,
                ),
            ),
        },
        roles: { cache: roles },
    };
    return guild as unknown as Guild;
}

/** 偽のクライアント */
export function fakeClient(guilds: Guild[]): Client {
    const byId = new Map(guilds.map((guild) => [guild.id, guild]));
    return {
        guilds: {
            fetch: mock(async (guildId: string) => {
                const guild = byId.get(guildId);
                if (!guild) {
                    throw apiError(RESTJSONErrorCodes.UnknownGuild);
                }
                return guild;
            }),
        },
    } as unknown as Client;
}
