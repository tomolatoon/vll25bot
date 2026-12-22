/**
 * renderer.ts - 一覧の取得と描画
 */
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
import type {
    ReminderPage,
    ReminderService,
} from "../services/reminder-service";
import type { ListState } from "../utils/list";
import { filterViewableChannels } from "../utils/visibility";

/**
 * 一覧の1ページ分を取得する
 * @precondition viewer は一覧を開いたサーバーのメンバーで、情報が最新である
 * @postcondition viewer が閲覧できるものだけを含み、件数とページ数も同じ条件で数える
 */
async function fetchListPage(
    reminderService: ReminderService,
    viewer: GuildMember,
    state: ListState,
): Promise<ReminderPage> {
    const query = {
        guildId: viewer.guild.id,
        viewerId: viewer.id,
        channelId: state.channelId,
        createdBy: state.userId,
    };
    const viewableChannelIds = await filterViewableChannels(
        reminderService.listOthersChannelIds(query),
        viewer,
    );
    return reminderService.list({
        ...query,
        viewableChannelIds,
        order: state.order,
        page: state.page,
    });
}

/**
 * 一覧の Embed とコンポーネントを作る
 * @precondition fetchListPage と同じ
 * @postcondition ページが範囲の外なら、最も近いページを表示する。requestedId のものが表示するページになければ、何も選ばない
 */
export async function buildReminderListView(
    reminderService: ReminderService,
    viewer: GuildMember,
    requested: ListState,
    requestedId?: string,
) {
    const { items, page, totalPages } = await fetchListPage(
        reminderService,
        viewer,
        requested,
    );
    const state = { ...requested, page };
    // 画面にないものを編集や解除の対象にしない
    const selectedId = items.find(({ id }) => id === requestedId)?.id;

    const components: ActionRowBuilder<MessageActionRowComponentBuilder>[] = [];
    if (items.length > 0) {
        components.push(buildSelectMenu(items, state, selectedId));
        components.push(buildActionButtons(state, selectedId));
    }
    components.push(buildPaginationButtons(state, totalPages));
    components.push(buildOtherNavButtons(state));

    return { embed: buildListEmbed(items, state, totalPages), components };
}
