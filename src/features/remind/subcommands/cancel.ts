import { logger } from "@lib/logger";
import {
    type ChatInputCommandInteraction,
    MessageFlags,
    SlashCommandSubcommandBuilder,
} from "discord.js";
import { buildCancelSuccessEmbed } from "../components/embeds";
import type { RemindDeps, Subcommand } from "../types";
import { describeFailure } from "../utils/validation";

const data = new SlashCommandSubcommandBuilder()
    .setName("cancel")
    .setDescription("リマインダーを解除します")
    .addStringOption((option) =>
        option
            .setName("id")
            .setDescription("解除するリマインダーのID")
            .setRequired(true),
    );

export function createCancelSubcommand(deps: RemindDeps): Subcommand {
    const { reminderService } = deps;
    return {
        data,
        async execute(interaction: ChatInputCommandInteraction) {
            const id = interaction.options.getString("id", true);
            if (!interaction.guildId) return;

            await interaction.deferReply({ flags: MessageFlags.Ephemeral });

            try {
                const result = await reminderService.cancel(
                    id,
                    interaction.user.id,
                    interaction.guildId,
                );

                if (!result.success) {
                    await interaction.editReply({
                        content: `❌ ${describeFailure(result.reason)}`,
                    });
                    return;
                }

                const { reminder } = result;

                // 完了レスポンス
                await interaction.editReply({
                    embeds: [buildCancelSuccessEmbed(reminder)],
                });
            } catch (error) {
                logger.error("❌ cancelコマンド実行エラー:", error);
                await interaction.editReply({
                    content: "❌ エラーが発生しました。",
                });
            }
        },
    };
}
