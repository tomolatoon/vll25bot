import type { ButtonHandler } from "@core/types";
import { type ButtonInteraction, MessageFlags } from "discord.js";
import { buildReminderButtons } from "../components/actions";
import { buildReminderDetailEmbed } from "../components/embeds";
import { LIST_SHOW_PREFIX } from "../constants";
import type { RemindDeps } from "../types";
import { actorOf } from "../utils/actor";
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
                const found = reminderService.get(
                    actorOf(interaction),
                    selectedId,
                );
                // 閲覧できないものは、存在しないときと同じ文で断る
                if (
                    found.ok &&
                    (await checkReminderAccess(
                        found.value,
                        interaction.member,
                    )) === "visible"
                ) {
                    await interaction.editReply({
                        embeds: [buildReminderDetailEmbed(found.value)],
                        components: [buildReminderButtons(found.value.id)],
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
