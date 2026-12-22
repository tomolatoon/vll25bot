import type { ButtonHandler } from "@core/types";
import { logger } from "@lib/logger";
import { type ButtonInteraction, EmbedBuilder, MessageFlags } from "discord.js";
import { buildReminderButtons } from "../components/actions";
import {
    buildCurrentReminderEmbed,
    buildReminderDetailEmbed,
} from "../components/embeds";
import { describeFailure } from "../components/failures";
import { BUTTON_ID_REMIND_RELOAD, REMIND_COLOR_INFO } from "../constants";
import type { RemindDeps } from "../types";
import { actorOf } from "../utils/actor";
import { checkReminderAccess } from "../utils/visibility";

export function createReloadHandler(deps: RemindDeps): ButtonHandler {
    const { reminderService } = deps;
    return {
        idPrefix: BUTTON_ID_REMIND_RELOAD,
        type: "BUTTON",
        async execute(interaction: ButtonInteraction) {
            const [, reminderId] = interaction.customId.split(":");
            if (!reminderId || !interaction.inCachedGuild()) return;

            await interaction.deferUpdate();
            const found = reminderService.get(actorOf(interaction), reminderId);

            if (!found.ok && found.reason === "not_found") {
                logger.debug(
                    `リマインダーが見つかりません（送信済みか解除済みの可能性）: ${reminderId}`,
                );
                await interaction.editReply({
                    content: "",
                    embeds: [
                        new EmbedBuilder()
                            .setColor(REMIND_COLOR_INFO)
                            .setDescription(
                                `❓ ${describeFailure(found.reason)}
ID: \`${reminderId}\``,
                            ),
                    ],
                    components: [],
                });
                return;
            }

            // 閲覧できない人が押しても、元のメッセージは書き換えずに本人だけへ知らせる
            if (
                !found.ok ||
                (await checkReminderAccess(found.value, interaction.member)) !==
                    "visible"
            ) {
                await interaction.followUp({
                    content: "❌ このリマインダーを表示する権限がありません。",
                    flags: MessageFlags.Ephemeral,
                });
                return;
            }

            const reminder = found.value;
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
