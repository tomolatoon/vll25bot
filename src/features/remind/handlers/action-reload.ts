import type { ButtonHandler } from "@core/types";
import { logger } from "@lib/logger";
import { type ButtonInteraction, EmbedBuilder, MessageFlags } from "discord.js";
import { buildReminderButtons } from "../components/actions";
import {
    buildCurrentReminderEmbed,
    buildReminderDetailEmbed,
} from "../components/embeds";
import { BUTTON_ID_REMIND_RELOAD, REMIND_COLOR_INFO } from "../constants";
import type { RemindDeps } from "../types";
import { checkReminderAccess } from "../utils/visibility";

export function createReloadHandler(deps: RemindDeps): ButtonHandler {
    const { reminderService } = deps;
    return {
        idPrefix: BUTTON_ID_REMIND_RELOAD,
        type: "BUTTON",
        async execute(interaction: ButtonInteraction) {
            await interaction.deferUpdate();
            const [, reminderId] = interaction.customId.split(":");
            if (!reminderId) return;
            const reminder = await reminderService.getReminderById(reminderId);

            if (!reminder) {
                logger.debug(
                    `リマインダーが見つかりません（解除済みの可能性）: ${reminderId}`,
                );
                await interaction.editReply({
                    content: "",
                    embeds: [
                        new EmbedBuilder()
                            .setColor(REMIND_COLOR_INFO)
                            .setDescription(
                                `❓ リマインダー \`${reminderId}\` は既に解除済みです。`,
                            ),
                    ],
                    components: [],
                });
                return;
            }

            // 閲覧できない人が押しても、元のメッセージは書き換えずに本人だけへ知らせる
            if (
                !interaction.inCachedGuild() ||
                (await checkReminderAccess(reminder, interaction.member)) !==
                    "visible"
            ) {
                await interaction.followUp({
                    content: "❌ このリマインダーを表示する権限がありません。",
                    flags: MessageFlags.Ephemeral,
                });
                return;
            }

            const title = interaction.message.embeds[0]?.title;
            const isDetail = title?.includes("詳細");

            const embed = isDetail
                ? buildReminderDetailEmbed(reminder)
                : buildCurrentReminderEmbed(reminder);

            await interaction.editReply({
                embeds: [embed],
                components: [buildReminderButtons(reminder.id)],
            });
        },
    };
}
