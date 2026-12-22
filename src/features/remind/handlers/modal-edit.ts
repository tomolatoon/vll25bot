import type { ModalHandler } from "@core/types";
import { logger } from "@lib/logger";
import { MessageFlags, type ModalSubmitInteraction } from "discord.js";
import { buildUpdateResponseEmbed } from "../components/embeds";
import { describeFailure } from "../components/failures";
import { MODAL_ID_REMIND_EDIT } from "../constants";
import type { RemindDeps } from "../types";
import { actorOf } from "../utils/actor";
import { validateDestination } from "../utils/destination";
import { buildChangesArray, validateDateTimeInput } from "../utils/validation";

/** customId に入れた version の形。古いモーダルにはない */
const VERSION_PATTERN = /^\d+$/;

export function createEditModalHandler(deps: RemindDeps): ModalHandler {
    const { reminderService } = deps;
    return {
        idPrefix: MODAL_ID_REMIND_EDIT,
        type: "MODAL",
        async execute(interaction: ModalSubmitInteraction) {
            const [, reminderId, version] = interaction.customId.split(":");
            if (!reminderId || !interaction.inCachedGuild()) return;

            const newMessage = interaction.fields.getTextInputValue("message");
            const datetimeStr =
                interaction.fields.getTextInputValue("datetime");

            await interaction.deferReply({ flags: MessageFlags.Ephemeral });

            if (!version || !VERSION_PATTERN.test(version)) {
                await interaction.editReply({
                    content:
                        "❌ この編集画面は古いため使えません。「編集」ボタンから開き直してください。",
                });
                return;
            }

            const actor = actorOf(interaction);
            const found = reminderService.getEditable(actor, reminderId);
            if (!found.ok) {
                await interaction.editReply({
                    content: `❌ ${describeFailure(found.reason)}`,
                });
                return;
            }
            const original = found.value;

            // 本文を変えるときは、現在の送信先で送れる内容かを確認する
            if (newMessage !== original.message) {
                const destination = await validateDestination({
                    guild: interaction.guild,
                    member: interaction.member,
                    channelId: original.channelId,
                    message: newMessage,
                });
                if (!destination.success) {
                    await interaction.editReply({
                        content: `❌ ${destination.error}`,
                    });
                    return;
                }
            }

            // 日時検証
            const dateValidation = validateDateTimeInput(
                datetimeStr || undefined,
            );
            if (!dateValidation.success) {
                await interaction.editReply({
                    content: `❌ ${dateValidation.error}`,
                });
                return;
            }

            try {
                // 更新
                const result = await reminderService.edit(
                    actor,
                    reminderId,
                    {
                        message: newMessage,
                        remindAt: dateValidation.date?.getTime(),
                    },
                    Number.parseInt(version, 10),
                );

                if (!result.ok) {
                    await interaction.editReply({
                        content: `❌ ${describeFailure(result.reason)}`,
                    });
                    return;
                }

                // 変更内容のリスト作成
                const changes = buildChangesArray({
                    message:
                        original.message !== newMessage
                            ? newMessage
                            : undefined,
                    remindAt:
                        original.remindAt !==
                        (dateValidation.date?.getTime() ?? original.remindAt)
                            ? dateValidation.date
                            : undefined,
                });

                const responseEmbed = buildUpdateResponseEmbed(
                    result.value,
                    changes,
                );

                await interaction.editReply({
                    embeds: [responseEmbed],
                });
            } catch (error) {
                logger.error("❌ 編集モーダルの処理に失敗:", error);
                await interaction.editReply({
                    content: "❌ 予期しないエラーが発生しました。",
                });
            }
        },
    };
}
