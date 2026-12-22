import type { ButtonHandler } from "@core/types";
import { type ButtonInteraction, MessageFlags } from "discord.js";
import { describeFailure } from "../components/failures";
import { buildEditReminderModal } from "../components/modals";
import { BUTTON_ID_REMIND_EDIT } from "../constants";
import type { RemindDeps } from "../types";
import { actorOf } from "../utils/actor";

export function createEditHandler(deps: RemindDeps): ButtonHandler {
    const { reminderService } = deps;
    return {
        idPrefix: BUTTON_ID_REMIND_EDIT,
        type: "BUTTON",
        async execute(interaction: ButtonInteraction) {
            const [, reminderId] = interaction.customId.split(":");
            if (!reminderId || !interaction.inCachedGuild()) return;

            const found = reminderService.getEditable(
                actorOf(interaction),
                reminderId,
            );
            if (!found.ok) {
                await interaction.reply({
                    content: `❌ ${describeFailure(found.reason)}`,
                    flags: MessageFlags.Ephemeral,
                });
                return;
            }

            const modal = buildEditReminderModal(found.value);
            await interaction.showModal(modal);
        },
    };
}
