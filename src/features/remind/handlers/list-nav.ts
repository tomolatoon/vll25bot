import type { ButtonHandler } from "@core/types";
import type { ButtonInteraction } from "discord.js";
import { LIST_NAV_CATCH_ALL_PREFIX } from "../constants";
import { buildReminderListView } from "../services/renderer";
import type { RemindDeps } from "../types";
import { decodeState, getNextState } from "../utils/list";

export function createListNavHandler(deps: RemindDeps): ButtonHandler {
    const { reminderService } = deps;
    return {
        idPrefix: LIST_NAV_CATCH_ALL_PREFIX,
        type: "BUTTON",
        async execute(interaction: ButtonInteraction) {
            if (!interaction.inCachedGuild()) return;
            await interaction.deferUpdate();

            const { state } = decodeState(
                interaction.customId,
                interaction.guildId,
                interaction.user.id,
            );

            const nextState = getNextState(state, interaction.customId);

            const { embed, components } = await buildReminderListView(
                reminderService,
                interaction.member,
                nextState,
            );

            await interaction.editReply({
                embeds: [embed],
                components: components,
            });
        },
    };
}
