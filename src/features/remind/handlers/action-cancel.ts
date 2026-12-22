import type { ButtonHandler } from "@core/types";
import { type ButtonInteraction, MessageFlags } from "discord.js";
import { buildCancelledButtons } from "../components/actions";
import { buildCancelEmbed } from "../components/embeds";
import { describeFailure } from "../components/failures";
import { BUTTON_ID_REMIND_CANCEL } from "../constants";
import type { RemindDeps } from "../types";
import { actorOf } from "../utils/actor";

export function createCancelHandler(deps: RemindDeps): ButtonHandler {
    const { reminderService } = deps;
    return {
        idPrefix: BUTTON_ID_REMIND_CANCEL,
        type: "BUTTON",
        async execute(interaction: ButtonInteraction) {
            const [, reminderId] = interaction.customId.split(":");
            if (!reminderId || !interaction.inCachedGuild()) return;

            // 登録メッセージの更新を待つ間に応答の期限が過ぎないよう、先に保留する
            await interaction.deferUpdate();
            const result = await reminderService.cancel(
                actorOf(interaction),
                reminderId,
            );
            if (!result.ok) {
                await interaction.followUp({
                    content: `❌ ${describeFailure(result.reason)}`,
                    flags: MessageFlags.Ephemeral,
                });
                return;
            }

            await interaction.editReply({
                content: "",
                embeds: [buildCancelEmbed(result.value)],
                components: [buildCancelledButtons(result.value.id)],
            });
        },
    };
}
