import type { ButtonHandler } from "@core/types";
import { type ButtonInteraction, MessageFlags } from "discord.js";
import { describeFailure } from "../components/failures";
import { LIST_CANCEL_PREFIX } from "../constants";
import { buildReminderListView } from "../services/renderer";
import type { RemindDeps } from "../types";
import { actorOf } from "../utils/actor";
import { decodeState } from "../utils/list";

export function createListCancelHandler(deps: RemindDeps): ButtonHandler {
    const { reminderService } = deps;
    return {
        idPrefix: LIST_CANCEL_PREFIX,
        type: "BUTTON",
        async execute(interaction: ButtonInteraction) {
            if (!interaction.inCachedGuild()) return;

            await interaction.deferUpdate();

            const { state, selectedId } = decodeState(
                interaction.customId,
                interaction.guildId,
                interaction.user.id,
            );

            if (selectedId) {
                const result = await reminderService.cancel(
                    actorOf(interaction),
                    selectedId,
                );
                if (!result.ok) {
                    await interaction.followUp({
                        content: `❌ ${describeFailure(result.reason)}`,
                        flags: MessageFlags.Ephemeral,
                    });
                    return;
                }
            }

            // リスト再描画 (選択解除)
            const { embed, components } = await buildReminderListView(
                reminderService,
                interaction.member,
                state,
            );

            await interaction.editReply({
                embeds: [embed],
                components: components,
            });
        },
    };
}
