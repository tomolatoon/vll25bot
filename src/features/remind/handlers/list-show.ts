import type { ButtonHandler } from "@core/types";
import { type ButtonInteraction, MessageFlags } from "discord.js";
import { buildReminderButtons } from "../components/actions";
import { buildReminderDetailEmbed } from "../components/embeds";
import { LIST_SHOW_PREFIX } from "../constants";
import type { RemindDeps } from "../types";
import { decodeState } from "../utils/list";
import { checkReminderAccess } from "../utils/visibility";

export function createListShowHandler(deps: RemindDeps): ButtonHandler {
    const { reminderService } = deps;
    return {
        idPrefix: LIST_SHOW_PREFIX,
        type: "BUTTON",
        async execute(interaction: ButtonInteraction) {
            if (!interaction.inCachedGuild()) return;

            await interaction.deferReply({ flags: MessageFlags.Ephemeral });
            const { selectedId } = decodeState(
                interaction.customId,
                interaction.guildId,
                interaction.user.id,
            );

            if (selectedId) {
                const reminder =
                    await reminderService.getReminderById(selectedId);
                // 閲覧できないものは、存在しないときと同じ文で断る
                if (
                    reminder &&
                    (await checkReminderAccess(
                        reminder,
                        interaction.member,
                    )) === "visible"
                ) {
                    await interaction.editReply({
                        embeds: [buildReminderDetailEmbed(reminder)],
                        components: [buildReminderButtons(reminder.id)],
                    });
                } else {
                    await interaction.editReply({
                        content: "❌ リマインダーが見つかりません。",
                    });
                }
            }
        },
    };
}
