import { STALE_SCREEN_REPLY } from "@core/replies";
/**
 * list-button.ts - 一覧のボタン
 */
import type { ButtonHandler } from "@core/types";
import { type ButtonInteraction, MessageFlags } from "discord.js";
import { buildReminderButtons } from "../components/actions";
import { buildReminderDetailEmbed } from "../components/embeds";
import { describeFailure } from "../components/failures";
import {
    buildEditReminderModal,
    buildPageJumpModal,
} from "../components/modals";
import { LIST_ID_PREFIX } from "../constants";
import { buildReminderListView, fetchListPage } from "../services/renderer";
import type { RemindDeps } from "../types";
import { actorOf } from "../utils/actor";
import { type ListState, decodeList } from "../utils/list";
import { checkReminderAccess } from "../utils/visibility";

type Interaction = ButtonInteraction<"cached">;

export function createListButtonHandler(deps: RemindDeps): ButtonHandler {
    const { reminderService } = deps;

    /** 一覧を描き直す。選択は外れる */
    async function redraw(
        interaction: Interaction,
        state: ListState,
    ): Promise<void> {
        const { embed, components } = await buildReminderListView(
            reminderService,
            interaction.member,
            state,
        );
        await interaction.editReply({ embeds: [embed], components });
    }

    async function move(
        interaction: Interaction,
        state: ListState,
    ): Promise<void> {
        await interaction.deferUpdate();
        await redraw(interaction, state);
    }

    async function askPage(
        interaction: Interaction,
        state: ListState,
    ): Promise<void> {
        // モーダルは応答を保留すると表示できないため、そのまま取得する
        const { totalPages } = await fetchListPage(
            reminderService,
            interaction.member,
            state,
        );
        await interaction.showModal(buildPageJumpModal(state, totalPages));
    }

    async function show(interaction: Interaction, id: string): Promise<void> {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const found = reminderService.get(actorOf(interaction), id);
        // 閲覧できないものは、存在しないときと同じ文で断る
        if (
            !found.ok ||
            (await checkReminderAccess(found.value, interaction.member)) !==
                "visible"
        ) {
            await interaction.editReply({
                content: "❌ リマインダーが見つかりません。",
            });
            return;
        }
        await interaction.editReply({
            embeds: [buildReminderDetailEmbed(found.value)],
            components: [buildReminderButtons(found.value.id)],
        });
    }

    async function edit(interaction: Interaction, id: string): Promise<void> {
        const found = reminderService.getEditable(actorOf(interaction), id);
        if (!found.ok) {
            await interaction.reply({
                content: `❌ ${describeFailure(found.reason)}`,
                flags: MessageFlags.Ephemeral,
            });
            return;
        }
        await interaction.showModal(buildEditReminderModal(found.value));
    }

    async function cancel(
        interaction: Interaction,
        state: ListState,
        id: string,
    ): Promise<void> {
        await interaction.deferUpdate();
        const result = await reminderService.cancel(actorOf(interaction), id);
        if (!result.ok) {
            await interaction.followUp({
                content: `❌ ${describeFailure(result.reason)}`,
                flags: MessageFlags.Ephemeral,
            });
            return;
        }
        await redraw(interaction, state);
    }

    return {
        idPrefix: LIST_ID_PREFIX,
        type: "BUTTON",
        async execute(interaction, args) {
            if (!interaction.inCachedGuild()) return;
            const decoded = decodeList(args);
            if (!decoded) {
                await interaction.reply(STALE_SCREEN_REPLY);
                return;
            }

            const { action, state, selectedId } = decoded;
            switch (action) {
                case "prev":
                    return move(interaction, {
                        ...state,
                        page: Math.max(0, state.page - 1),
                    });
                case "next":
                    return move(interaction, {
                        ...state,
                        page: state.page + 1,
                    });
                case "order":
                    return move(interaction, {
                        ...state,
                        order: state.order === "asc" ? "desc" : "asc",
                    });
                case "reload":
                    return move(interaction, state);
                case "page":
                    return askPage(interaction, state);
            }

            if (selectedId) {
                switch (action) {
                    case "show":
                        return show(interaction, selectedId);
                    case "edit":
                        return edit(interaction, selectedId);
                    case "cancel":
                        return cancel(interaction, state, selectedId);
                }
            }
            // 選択していないと押せないボタンか、ボタンではない操作
            await interaction.reply(STALE_SCREEN_REPLY);
        },
    };
}
