/**
 * list-select.ts - 一覧でリマインダーを選んだとき
 */
import { STALE_SCREEN_REPLY } from "@core/replies";
import type { SelectMenuHandler } from "@core/types";
import { LIST_ID_PREFIX } from "../constants";
import { buildReminderListView } from "../services/renderer";
import type { RemindDeps } from "../types";
import { decodeList } from "../utils/list";

export function createListSelectHandler(deps: RemindDeps): SelectMenuHandler {
    const { reminderService } = deps;
    return {
        idPrefix: LIST_ID_PREFIX,
        type: "SELECT",
        async execute(interaction, args) {
            if (!interaction.inCachedGuild()) return;
            const decoded = decodeList(args);
            if (!decoded || !interaction.isStringSelectMenu()) {
                await interaction.reply(STALE_SCREEN_REPLY);
                return;
            }

            await interaction.deferUpdate();
            const { embed, components } = await buildReminderListView(
                reminderService,
                interaction.member,
                decoded.state,
                interaction.values[0],
            );
            await interaction.editReply({ embeds: [embed], components });
        },
    };
}
