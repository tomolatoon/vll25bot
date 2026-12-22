import { logger } from "@lib/logger";
import {
    type ChatInputCommandInteraction,
    MessageFlags,
    SlashCommandSubcommandBuilder,
} from "discord.js";
import { buildReminderButtons } from "../components/actions";
import { buildReminderDetailEmbed } from "../components/embeds";
import type { RemindDeps, Subcommand } from "../types";
import { actorOf } from "../utils/actor";
import { checkReminderAccess } from "../utils/visibility";

const data = new SlashCommandSubcommandBuilder()
    .setName("show")
    .setDescription("リマインダーの詳細を表示します")
    .addStringOption((option) =>
        option.setName("id").setDescription("リマインダーID").setRequired(true),
    );

export function createShowSubcommand(deps: RemindDeps): Subcommand {
    const { reminderService } = deps;
    return {
        data,
        async execute(interaction: ChatInputCommandInteraction) {
            try {
                const id = interaction.options.getString("id", true);
                if (!interaction.inCachedGuild()) return;

                const found = reminderService.get(actorOf(interaction), id);

                // 閲覧できないものと別サーバーのものは、存在しないときと同じ文で断る
                if (
                    !found.ok ||
                    (await checkReminderAccess(
                        found.value,
                        interaction.member,
                    )) !== "visible"
                ) {
                    await interaction.reply({
                        content: `❌ リマインダー \`${id}\` が見つかりません。`,
                        flags: MessageFlags.Ephemeral,
                    });
                    return;
                }

                const embed = buildReminderDetailEmbed(found.value);
                const buttons = buildReminderButtons(found.value.id);

                await interaction.reply({
                    embeds: [embed],
                    components: [buttons],
                    flags: MessageFlags.Ephemeral,
                });
            } catch (error) {
                logger.error("❌ /remind show 実行エラー:", error);
                const content = "❌ コマンドの実行中にエラーが発生しました。";
                if (interaction.deferred || interaction.replied) {
                    await interaction.editReply({ content });
                } else {
                    await interaction.reply({
                        content,
                        flags: MessageFlags.Ephemeral,
                    });
                }
            }
        },
    };
}
