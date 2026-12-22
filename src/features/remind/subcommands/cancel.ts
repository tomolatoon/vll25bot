import { logger } from "@lib/logger";
import {
    type ChatInputCommandInteraction,
    MessageFlags,
    SlashCommandSubcommandBuilder,
} from "discord.js";
import { buildCancelSuccessEmbed } from "../components/embeds";
import { describeFailure } from "../components/failures";
import type { RemindDeps, Subcommand } from "../types";
import { actorOf } from "../utils/actor";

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
            if (!interaction.inCachedGuild()) return;

            await interaction.deferReply({ flags: MessageFlags.Ephemeral });

            try {
                const result = await reminderService.cancel(
                    actorOf(interaction),
                    id,
                );

                if (!result.ok) {
                    await interaction.editReply({
                        content: `❌ ${describeFailure(result.reason)}`,
                    });
                    return;
                }

                // 完了レスポンス
                await interaction.editReply({
                    embeds: [buildCancelSuccessEmbed(result.value)],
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
