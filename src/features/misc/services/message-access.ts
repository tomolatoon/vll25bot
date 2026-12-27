/**
 * message-access.ts - /fetch で転送するメッセージの取得
 *
 * 実行者が自分で閲覧できるメッセージだけを返し、
 * Bot の権限を使って非公開のメッセージを持ち出せないようにする。
 */
import { canReadHistory, isInaccessibleError } from "@lib/channel-permissions";
import type { Client, Message } from "discord.js";

/** Discord のメッセージ URL が指す場所 */
export type MessageLocation = {
    guildId: string;
    channelId: string;
    messageId: string;
};

/** サーバー内のメッセージ URL（DM の @me は対象外） */
const MESSAGE_URL_PATTERN =
    /^https?:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/channels\/(\d+)\/(\d+)\/(\d+)$/;

/**
 * メッセージ URL を解析する
 * @postcondition サーバー内のメッセージ URL なら場所を返す。DM（@me）の URL と不正な URL では null
 */
export function parseMessageUrl(url: string): MessageLocation | null {
    const [, guildId, channelId, messageId] =
        url.trim().match(MESSAGE_URL_PATTERN) ?? [];
    if (!guildId || !channelId || !messageId) return null;
    return { guildId, channelId, messageId };
}

/**
 * 実行者が閲覧できるメッセージを取得する
 * @precondition client はログイン済みである
 * @postcondition 実行者が取得元のサーバーに参加し、チャンネルの閲覧と履歴の読み取りができる場合だけメッセージを返す。
 *   対象がない場合も閲覧できない場合も null を返し、どちらかを区別させない
 * @throws 通信エラーなど、対象がないこと・アクセスできないこと以外のエラー
 */
export async function findReadableMessage(
    client: Client,
    location: MessageLocation,
    userId: string,
): Promise<Message | null> {
    try {
        const guild = await client.guilds.fetch(location.guildId);
        // Bot はメンバー更新の通知を受け取らないため、キャッシュではなく毎回取得し直す
        const member = await guild.members.fetch({ user: userId, force: true });
        const channel = await guild.channels.fetch(location.channelId);
        if (!channel?.isTextBased()) return null;
        if (!(await canReadHistory(channel, member))) return null;
        return await channel.messages.fetch(location.messageId);
    } catch (error) {
        if (isInaccessibleError(error)) return null;
        throw error;
    }
}
