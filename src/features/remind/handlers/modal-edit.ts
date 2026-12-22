import type { ModalHandler } from "@core/types";
import { ConcurrencyError } from "@db/errors";
import { MessageFlags, type ModalSubmitInteraction } from "discord.js";
import { buildUpdateResponseEmbed } from "../components/embeds";
import { MODAL_ID_REMIND_EDIT } from "../constants";
import type { RemindDeps } from "../types";
import { validateDestination } from "../utils/destination";
import {
    buildChangesArray,
    describeFailure,
    validateDateTimeInput,
    validateReminderForUpdate,
} from "../utils/validation";

export function createEditModalHandler(deps: RemindDeps): ModalHandler {
    const { reminderService } = deps;
    return {
        idPrefix: MODAL_ID_REMIND_EDIT,
        type: "MODAL",
        async execute(interaction: ModalSubmitInteraction) {
            const [, reminderId] = interaction.customId.split(":");
            if (!reminderId) return;

            const newMessage = interaction.fields.getTextInputValue("message");
            const datetimeStr =
                interaction.fields.getTextInputValue("datetime");

            await interaction.deferReply({ flags: MessageFlags.Ephemeral });

            // 所有権確認（元のデータ取得も兼ねる）
            const ownerValidation = await validateReminderForUpdate(
                reminderService,
                reminderId,
                interaction.user.id,
                interaction.guildId ?? undefined,
            );
            if (!ownerValidation.success) {
                await interaction.editReply({
                    content: `❌ ${ownerValidation.error}`,
                });
                return;
            }
            const original = ownerValidation.reminder;

            // 本文を変えるときは、現在の送信先で送れる内容かを確認する
            if (newMessage !== original.message) {
                if (!interaction.inCachedGuild()) {
                    await interaction.editReply({
                        content: "❌ この操作はサーバー内でのみ使用できます。",
                    });
                    return;
                }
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
                const result = await reminderService.update(reminderId, {
                    message: newMessage,
                    remindAt: dateValidation.date?.getTime(),
                });

                if (!result.success) {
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
                    result.reminder,
                    changes,
                );

                await interaction.editReply({
                    embeds: [responseEmbed],
                });
            } catch (error) {
                // 楽観的ロック競合エラー
                if (error instanceof ConcurrencyError) {
                    await interaction.editReply({
                        content:
                            "⚠️ このリマインダーは他のユーザーによって更新されました。\n最新のデータを確認してから再度編集してください。",
                    });
                    return;
                }
                // その他のエラー
                await interaction.editReply({
                    content: "❌ 予期しないエラーが発生しました。",
                });
            }
        },
    };
}
