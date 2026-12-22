import type { ButtonHandler } from "@core/types";
import {
    ActionRowBuilder,
    type ButtonInteraction,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
} from "discord.js";
import { LIST_NAV_PAGE_PREFIX, LIST_PAGE_JUMP_PREFIX } from "../constants";
import { getListReminders } from "../services/renderer";
import type { RemindDeps } from "../types";
import { decodeState, getTotalPages } from "../utils/list";

export function createListPageHandler(deps: RemindDeps): ButtonHandler {
    const { reminderService } = deps;
    return {
        idPrefix: LIST_NAV_PAGE_PREFIX,
        type: "BUTTON",
        async execute(interaction: ButtonInteraction) {
            if (!interaction.inCachedGuild()) return;

            // Modal表示は defer できないのでそのまま
            const { state } = decodeState(
                interaction.customId,
                interaction.guildId,
                interaction.user.id,
            );
            const encodedState = interaction.customId.replace(
                `${LIST_NAV_PAGE_PREFIX}:`,
                "",
            );

            // ページ数は一覧と同じく、閲覧できるリマインダーだけで数える
            const visible = await getListReminders(
                reminderService,
                interaction.member,
                state,
            );
            const totalPages = getTotalPages(visible.length);

            const modal = new ModalBuilder()
                .setCustomId(`${LIST_PAGE_JUMP_PREFIX}:${encodedState}`)
                .setTitle("ページ指定");

            const pageInput = new TextInputBuilder()
                .setCustomId("page")
                .setLabel(`ページ番号を入力 (1~${totalPages})`)
                .setStyle(TextInputStyle.Short)
                .setPlaceholder(`1~${totalPages}`)
                .setRequired(true)
                .setValue(String(state.page + 1));

            const row = new ActionRowBuilder<TextInputBuilder>().addComponents(
                pageInput,
            );
            modal.addComponents(row);

            await interaction.showModal(modal);
        },
    };
}
