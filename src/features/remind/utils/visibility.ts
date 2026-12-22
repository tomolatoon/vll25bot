/**
 * visibility.ts - リマインダーを閲覧できるかの判定
 *
 * リマインダーの本文は送信先のチャンネルに投稿される内容なので、
 * そのチャンネルを閲覧できない人には見せない。
 */
import type { Reminder } from "@db/types";
import { canViewChannel, isInaccessibleError } from "@lib/channel-permissions";
import type { GuildMember } from "discord.js";

/**
 * - visible: 見せてよい
 * - hidden: 送信先を閲覧できない（送信先がない場合を含む）
 * - wrong_guild: 別のサーバーのリマインダー
 */
export type ReminderAccess = "visible" | "hidden" | "wrong_guild";

/**
 * 閲覧者がリマインダーを見てよいかを判定する
 * @precondition viewer は情報が最新のメンバーである（インタラクションのメンバーなど）
 * @postcondition 別サーバーのものは wrong_guild。登録者本人は送信先が削除されていても visible。
 *   それ以外は送信先を閲覧できるときだけ visible
 * @throws 通信エラーなど、対象がないこと・アクセスできないこと以外のエラー
 */
export async function checkReminderAccess(
    reminder: Reminder,
    viewer: GuildMember,
): Promise<ReminderAccess> {
    if (reminder.guildId !== viewer.guild.id) return "wrong_guild";
    if (reminder.createdBy === viewer.id) return "visible";
    return (await canViewDestination(reminder.channelId, viewer))
        ? "visible"
        : "hidden";
}

/**
 * 閲覧者が見られるチャンネルだけを返す
 * @precondition viewer は情報が最新のメンバーである
 * @postcondition 削除されたチャンネルは含めない
 * @throws checkReminderAccess と同じ
 */
export async function filterViewableChannels(
    channelIds: readonly string[],
    viewer: GuildMember,
): Promise<string[]> {
    const flags = await Promise.all(
        channelIds.map((id) => canViewDestination(id, viewer)),
    );
    return channelIds.filter((_, index) => flags[index]);
}

async function canViewDestination(
    channelId: string,
    viewer: GuildMember,
): Promise<boolean> {
    try {
        const channel = await viewer.guild.channels.fetch(channelId);
        if (!channel?.isTextBased()) return false;
        return await canViewChannel(channel, viewer);
    } catch (error) {
        if (isInaccessibleError(error)) return false;
        throw error;
    }
}
