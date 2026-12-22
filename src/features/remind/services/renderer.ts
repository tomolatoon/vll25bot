import type { Reminder } from "@db/types";
import type {
    ActionRowBuilder,
    GuildMember,
    MessageActionRowComponentBuilder,
} from "discord.js";
import {
    buildActionButtons,
    buildOtherNavButtons,
    buildPaginationButtons,
    buildSelectMenu,
} from "../components/actions";
import { buildListEmbed } from "../components/embeds";
import type { ReminderService } from "../services/reminder-service";
import {
    type ListState,
    filterAndSortReminders,
    getPageItems,
    getTotalPages,
} from "../utils/list";
import { filterVisibleReminders } from "../utils/visibility";

/**
 * 一覧に表示するリマインダーを返す
 * @precondition viewer は一覧を開いたサーバーのメンバーで、情報が最新である
 * @postcondition state の条件で絞り込んで並べたうえで、viewer が閲覧できるものだけを返す
 */
export async function getListReminders(
    reminderService: ReminderService,
    viewer: GuildMember,
    state: ListState,
): Promise<Reminder[]> {
    const allReminders = await reminderService.getByGuild(viewer.guild.id);
    return filterVisibleReminders(
        filterAndSortReminders(allReminders, state),
        viewer,
    );
}

/**
 * リマインダー一覧の描画用データ（Embedとコンポーネント）を構築する
 * 責務: データ取得、フィルタリング、ページ調整、UI構築
 */
export async function buildReminderListView(
    reminderService: ReminderService,
    viewer: GuildMember,
    state: ListState,
    selectedId?: string,
) {
    const filtered = await getListReminders(reminderService, viewer, state);
    const totalPages = getTotalPages(filtered.length);

    // ページ範囲外の場合は丸める
    state.page = Math.max(0, Math.min(state.page, Math.max(0, totalPages - 1)));

    const pageItems = getPageItems(filtered, state.page);
    const embed = buildListEmbed(pageItems, state, totalPages);

    const components: ActionRowBuilder<MessageActionRowComponentBuilder>[] = [];
    if (pageItems.length > 0) {
        components.push(buildSelectMenu(pageItems, state, selectedId));
        components.push(buildActionButtons(state, selectedId));
    }
    components.push(buildPaginationButtons(state, totalPages));
    components.push(buildOtherNavButtons(state));

    return { embed, components };
}
