import type { ButtonHandler } from "@core/types";
import { type ButtonInteraction, MessageFlags } from "discord.js";
import { buildEditReminderModal } from "../components/modals";
import { LIST_EDIT_PREFIX } from "../constants";
import type { RemindDeps } from "../types";
import { decodeState } from "../utils/list";
import { validateReminderForUpdate } from "../utils/validation";

export function createListEditHandler(deps: RemindDeps): ButtonHandler {
    const { reminderService } = deps;
    return {
        idPrefix: LIST_EDIT_PREFIX,
        type: "BUTTON",
        async execute(interaction: ButtonInteraction) {
            if (!interaction.guildId) return;

            const { selectedId } = decodeState(
                interaction.customId,
                interaction.guildId,
                interaction.user.id,
            );
            if (selectedId) {
                const validation = await validateReminderForUpdate(
                    reminderService,
                    selectedId,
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
                const modal = buildEditReminderModal(
                    selectedId,
                    validation.reminder.message,
                );
                await interaction.showModal(modal);
            }
        },
    };
}
