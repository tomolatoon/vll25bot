import { logger } from "@lib/logger";
import {
    ChannelType,
    type ChatInputCommandInteraction,
    MessageFlags,
    SlashCommandSubcommandBuilder,
    type TextChannel,
} from "discord.js";
import { buildUpdateResponseEmbed } from "../components/embeds";
import { REMINDER_MESSAGE_MAX_LENGTH } from "../constants";
import type { RemindDeps, Subcommand } from "../types";
import { validateDestination } from "../utils/destination";
import {
    buildChangesArray,
    validateDateTimeInput,
    validateReminderForUpdate,
} from "../utils/validation";

const data = new SlashCommandSubcommandBuilder()
    .setName("modify")
    .setDescription("リマインダーを編集します")
    .addStringOption((option) =>
        option
            .setName("id")
            .setDescription("編集するリマインダーのID")
            .setRequired(true),
    )
    .addStringOption((option) =>
        option
            .setName("message")
            .setDescription("新しいメッセージ")
            .setMaxLength(REMINDER_MESSAGE_MAX_LENGTH)
            .setRequired(false),
    )
    .addStringOption((option) =>
        option
            .setName("datetime")
            .setDescription("新しい日時 (例: 2026/01/15 9:00, 明日 9:00)")
            .setRequired(false),
    )
    .addChannelOption((option) =>
        option
            .setName("channel")
            .setDescription("新しい送信先チャンネル")
            .addChannelTypes(ChannelType.GuildText)
            .setRequired(false),
    );

export function createModifySubcommand(deps: RemindDeps): Subcommand {
    const { reminderService } = deps;
    return {
        data,
        async execute(interaction: ChatInputCommandInteraction) {
            const id = interaction.options.getString("id", true);
            const newMessage =
                interaction.options.getString("message") || undefined;
            const datetimeStr =
                interaction.options.getString("datetime") || undefined;
            const newChannel =
                (interaction.options.getChannel(
                    "channel",
                ) as TextChannel | null) || undefined;

            if (!interaction.inCachedGuild()) return;

            // 1. リマインダー検証
            const validation = await validateReminderForUpdate(
                reminderService,
                id,
                interaction.user.id,
                interaction.guildId,
            );
            if (!validation.success) {
                await interaction.reply({
                    content: `❌ ${validation.error}`,
                    flags: MessageFlags.Ephemeral,
                });
                return;
            }

            // 2. 日時検証
            const dateValidation = validateDateTimeInput(datetimeStr);
            if (!dateValidation.success) {
                await interaction.reply({
                    content: `❌ ${dateValidation.error}`,
                    flags: MessageFlags.Ephemeral,
                });
                return;
            }

            // 3. 変更項目の確認
            if (!newMessage && !dateValidation.date && !newChannel) {
                await interaction.reply({
                    content: "❌ 変更する項目を少なくとも1つ指定してください。",
                    flags: MessageFlags.Ephemeral,
                });
                return;
            }

            // 4. 送信先と本文の確認（どちらかを変えるときだけ）
            if (newMessage || newChannel) {
                const destination = await validateDestination({
                    guild: interaction.guild,
                    member: interaction.member,
                    channelId: newChannel?.id ?? validation.reminder.channelId,
                    message: newMessage ?? validation.reminder.message,
                });
                if (!destination.success) {
                    await interaction.reply({
                        content: `❌ ${destination.error}`,
                        flags: MessageFlags.Ephemeral,
                    });
                    return;
                }
            }

            // 5. 更新実行
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });

            try {
                const updated = await reminderService.update(id, {
                    message: newMessage,
                    remindAt: dateValidation.date?.getTime(),
                    channelId: newChannel?.id,
                });

                if (!updated) {
                    await interaction.editReply({
                        content: "❌ リマインダーの更新に失敗しました。",
                    });
                    return;
                }

                // 5. 変更内容生成
                const changes = buildChangesArray({
                    message: newMessage,
                    remindAt: dateValidation.date,
                    channelId: newChannel?.id,
                });

                // 6. 元メッセージを更新
                await reminderService.updateOriginalMessageAsEdited(updated);

                // 7. 応答
                const responseEmbed = buildUpdateResponseEmbed(
                    updated,
                    changes,
                );

                await interaction.editReply({
                    embeds: [responseEmbed],
                });
            } catch (error) {
                logger.error("❌ modifyコマンド実行エラー:", error);
                await interaction.editReply({
                    content: "❌ エラーが発生しました。",
                });
            }
        },
    };
}
