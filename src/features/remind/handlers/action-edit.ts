import type { ButtonHandler } from "@core/types";
import { type ButtonInteraction, MessageFlags } from "discord.js";
import { buildEditReminderModal } from "../components/modals";
import { BUTTON_ID_REMIND_EDIT } from "../constants";
import type { RemindDeps } from "../types";
import { validateReminderForUpdate } from "../utils/validation";

export function createEditHandler(deps: RemindDeps): ButtonHandler {
    const { reminderService } = deps;
    return {
        idPrefix: BUTTON_ID_REMIND_EDIT,
        type: "BUTTON",
        async execute(interaction: ButtonInteraction) {
            const [, reminderId] = interaction.customId.split(":");
            if (!reminderId) return;

            // バリデーション（所有権確認など）
            const validation = await validateReminderForUpdate(
                reminderService,
                reminderId,
                interaction.user.id,
                interaction.guildId ?? undefined,
            );

            if (!validation.success) {
                await interaction.reply({
                    content: `❌ ${validation.error}`,
                    flags: MessageFlags.Ephemeral,
                });
                return;
            }

            const modal = buildEditReminderModal(
                reminderId,
                validation.reminder.message,
            );
            await interaction.showModal(modal);
        },
    };
}
