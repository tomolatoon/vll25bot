import type { ButtonHandler } from "@core/types";
import { type ButtonInteraction, MessageFlags } from "discord.js";
import { buildCancelledButtons } from "../components/actions";
import { buildCancelEmbed } from "../components/embeds";
import { BUTTON_ID_REMIND_CANCEL } from "../constants";
import type { RemindDeps } from "../types";
import { validateReminderForUpdate } from "../utils/validation";

export function createCancelHandler(deps: RemindDeps): ButtonHandler {
    const { reminderService } = deps;
    return {
        idPrefix: BUTTON_ID_REMIND_CANCEL,
        type: "BUTTON",
        async execute(interaction: ButtonInteraction) {
            const [, reminderId] = interaction.customId.split(":");
            if (!reminderId) return;

            // 検証
            const validation = await validateReminderForUpdate(
                reminderService,
                reminderId,
                interaction.user.id,
                interaction.guildId ?? undefined,
            );

            if (!validation.success) {
                await interaction.reply({
                    content: `❌ ${validation.error}`,
                    flags: MessageFlags.Ephemeral,
                });
                return;
            }

            const reminder = validation.reminder;

            // 削除実行（内部で元のReplyメッセージも「キャンセル済み」に更新される）
            await reminderService.delete(reminderId);

            // インタラクション元のメッセージを更新
            await interaction.update({
                content: "",
                embeds: [buildCancelEmbed(reminder)],
                components: [buildCancelledButtons(reminder.id)],
            });
        },
    };
}
