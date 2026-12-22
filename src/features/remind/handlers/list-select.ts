import type { SelectMenuHandler } from "@core/types";
import type { AnySelectMenuInteraction } from "discord.js";
import { LIST_SELECT_PREFIX } from "../constants";
import { buildReminderListView } from "../services/renderer";
import type { RemindDeps } from "../types";
import { decodeState } from "../utils/list";

export function createListSelectHandler(deps: RemindDeps): SelectMenuHandler {
    const { reminderService } = deps;
    return {
        idPrefix: LIST_SELECT_PREFIX,
        type: "SELECT",
        async execute(interaction: AnySelectMenuInteraction) {
            if (!interaction.inCachedGuild()) return;

            // 文字列セレクトメニューであることを確認
            if (!interaction.isStringSelectMenu()) return;

            await interaction.deferUpdate();

            const selectedId = interaction.values[0];
            const { state } = decodeState(
                interaction.customId,
                interaction.guildId,
                interaction.user.id,
            );

            // UIを更新
            const { embed, components } = await buildReminderListView(
                reminderService,
                interaction.member,
                state,
                selectedId,
            );

            await interaction.editReply({
                embeds: [embed],
                components: components,
            });
        },
    };
}
