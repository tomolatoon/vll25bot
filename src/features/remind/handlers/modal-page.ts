/**
 * modal-page.ts - 一覧のページ番号を指定したとき
 */
import { STALE_SCREEN_REPLY } from "@core/replies";
import type { ModalHandler } from "@core/types";
import { MessageFlags } from "discord.js";
import { LIST_ID_PREFIX } from "../constants";
import { buildReminderListView } from "../services/renderer";
import type { RemindDeps } from "../types";
import { decodeList } from "../utils/list";

export function createPageJumpModalHandler(deps: RemindDeps): ModalHandler {
    const { reminderService } = deps;
    return {
        idPrefix: LIST_ID_PREFIX,
        type: "MODAL",
        async execute(interaction, args) {
            if (!interaction.inCachedGuild()) return;
            const decoded = decodeList(args);
            if (!decoded || !interaction.isFromMessage()) {
                await interaction.reply(STALE_SCREEN_REPLY);
                return;
            }

            const pageNumber = Number.parseInt(
                interaction.fields.getTextInputValue("page"),
                10,
            );
            if (Number.isNaN(pageNumber) || pageNumber < 1) {
                await interaction.reply({
                    content: "❌ 有効なページ番号を入力してください。",
                    flags: MessageFlags.Ephemeral,
                });
                return;
            }

            await interaction.deferUpdate();
            const { embed, components } = await buildReminderListView(
                reminderService,
                interaction.member,
                { ...decoded.state, page: pageNumber - 1 },
            );
            await interaction.editReply({ embeds: [embed], components });
        },
    };
}
