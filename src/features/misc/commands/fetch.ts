/**
 * fetch.ts - メッセージを転送するコマンド
 *
 * 実行者が閲覧できるメッセージだけを、実行したチャンネルに転送する。
 */

import { logger } from "@utils/logger";
import {
    type ChatInputCommandInteraction,
    MessageFlags,
    type PartialGroupDMChannel,
    SlashCommandBuilder,
    type TextBasedChannel,
} from "discord.js";
import {
    findReadableMessage,
    parseMessageUrl,
} from "../services/message-access";

/** 転送したメッセージに付ける、削除用のリアクション */
const DELETE_REACTION_EMOJI = "🗑️";

const data = new SlashCommandBuilder()
    .setName("fetch")
    .setDescription("メッセージを取得します")
    .addStringOption((option) =>
        option
            .setName("message_url")
            .setDescription("メッセージURL")
            .setRequired(true),
    );

/**
 * /fetch を実行する
 * @postcondition 実行者が閲覧できるメッセージなら転送し、本人だけに見える応答を消す。
 *   それ以外は理由を本人だけに返す
 */
async function execute(interaction: ChatInputCommandInteraction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const location = parseMessageUrl(
        interaction.options.getString("message_url", true),
    );
    if (!location) {
        await interaction.editReply({
            content: `❌ 無効なメッセージURLです。
正しい形式: \`https://discord.com/channels/{server_id}/{channel_id}/{message_id}\``,
        });
        return;
    }

    const targetChannel = interaction.channel;
    if (!targetChannel?.isTextBased() || targetChannel.isDMBased()) {
        await interaction.editReply({
            content: "❌ このチャンネルには転送できません。",
        });
        return;
    }

    try {
        const message = await findReadableMessage(
            interaction.client,
            location,
            interaction.user.id,
        );
        if (!message) {
            await interaction.editReply({
                content:
                    "❌ メッセージが見つからないか、閲覧する権限がありません。",
            });
            return;
        }

        // DM のチャンネルは上で除外しているため、PartialGroupDMChannel にはならない
        const forwarded = await message.forward(
            targetChannel as Exclude<TextBasedChannel, PartialGroupDMChannel>,
        );
        await forwarded.react(DELETE_REACTION_EMOJI);
        await interaction.deleteReply();
    } catch (error) {
        logger.error("❌ メッセージの転送に失敗:", error);
        await interaction
            .editReply({ content: "❌ メッセージの転送に失敗しました。" })
            .catch((replyError: unknown) => {
                logger.error("❌ エラーメッセージの送信に失敗:", replyError);
            });
    }
}

export default { data, execute };
