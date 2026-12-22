import type { ButtonHandler } from "@core/types";
import { type ButtonInteraction, MessageFlags } from "discord.js";
import { LIST_CANCEL_PREFIX } from "../constants";
import { buildReminderListView } from "../services/renderer";
import type { RemindDeps } from "../types";
import { decodeState } from "../utils/list";
import { validateReminderForUpdate } from "../utils/validation";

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
                // 検証
                const validation = await validateReminderForUpdate(
                    reminderService,
                    selectedId,
                    interaction.user.id,
                    interaction.guildId,
                );

                if (!validation.success) {
                    await interaction.followUp({
                        content: `❌ ${validation.error}`,
                        flags: MessageFlags.Ephemeral,
                    });
                    return;
                }

                // 削除
                await reminderService.delete(selectedId);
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
