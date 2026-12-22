import type { ButtonHandler } from "@core/types";
import { type ButtonInteraction, MessageFlags } from "discord.js";
import { describeFailure } from "../components/failures";
import { buildEditReminderModal } from "../components/modals";
import { LIST_EDIT_PREFIX } from "../constants";
import type { RemindDeps } from "../types";
import { actorOf } from "../utils/actor";
import { decodeState } from "../utils/list";

export function createListEditHandler(deps: RemindDeps): ButtonHandler {
    const { reminderService } = deps;
    return {
        idPrefix: LIST_EDIT_PREFIX,
        type: "BUTTON",
        async execute(interaction: ButtonInteraction) {
            if (!interaction.inCachedGuild()) return;

            const { selectedId } = decodeState(
                interaction.customId,
                interaction.guildId,
                interaction.user.id,
            );
            if (selectedId) {
                const found = reminderService.getEditable(
                    actorOf(interaction),
                    selectedId,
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
            }
        },
    };
}
