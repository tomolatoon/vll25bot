import { buildCustomId } from "@core/custom-id";
import type { Reminder } from "@db/types";
import { formatDateTime } from "@lib/format-date";
import {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    StringSelectMenuBuilder,
} from "discord.js";
import {
    BUTTON_ID_REMIND_CANCEL,
    BUTTON_ID_REMIND_COPY_ID,
    BUTTON_ID_REMIND_EDIT,
    BUTTON_ID_REMIND_RELOAD,
    DISABLED_ID_CANCEL,
    DISABLED_ID_EDIT,
    NUMBER_EMOJIS,
    SELECT_MESSAGE_PREVIEW_LENGTH,
} from "../constants";
import { type ListState, encodeList } from "../utils/list";

/**
 * リマインダーのボタン一式を生成
 */
export function buildReminderButtons(
    reminderId: string,
): ActionRowBuilder<ButtonBuilder> {
    const editButton = new ButtonBuilder()
        .setCustomId(buildCustomId(BUTTON_ID_REMIND_EDIT, reminderId))
        .setLabel("編集")
        .setStyle(ButtonStyle.Secondary)
        .setEmoji("✏️");

    const copyIdButton = new ButtonBuilder()
        .setCustomId(buildCustomId(BUTTON_ID_REMIND_COPY_ID, reminderId))
        .setLabel("ID")
        .setStyle(ButtonStyle.Secondary)
        .setEmoji("📋");

    const reloadButton = new ButtonBuilder()
        .setCustomId(buildCustomId(BUTTON_ID_REMIND_RELOAD, reminderId))
        .setLabel("更新")
        .setStyle(ButtonStyle.Secondary)
        .setEmoji("🔄");

    const cancelButton = new ButtonBuilder()
        .setCustomId(buildCustomId(BUTTON_ID_REMIND_CANCEL, reminderId))
        .setLabel("登録解除")
        .setStyle(ButtonStyle.Danger)
        .setEmoji("🗑️");

    return new ActionRowBuilder<ButtonBuilder>().addComponents(
        editButton,
        copyIdButton,
        reloadButton,
        cancelButton,
    );
}

/**
 * キャンセル済みのためのボタン（無効化）を生成
 */
export function buildCancelledButtons(
    reminderId: string,
): ActionRowBuilder<ButtonBuilder> {
    const editButton = new ButtonBuilder()
        .setCustomId(buildCustomId(DISABLED_ID_EDIT, reminderId))
        .setLabel("編集")
        .setStyle(ButtonStyle.Secondary)
        .setEmoji("✏️")
        .setDisabled(true);

    const cancelButton = new ButtonBuilder()
        .setCustomId(buildCustomId(DISABLED_ID_CANCEL, reminderId))
        .setLabel("登録解除")
        .setStyle(ButtonStyle.Danger)
        .setEmoji("🗑️")
        .setDisabled(true);

    return new ActionRowBuilder<ButtonBuilder>().addComponents(
        editButton,
        cancelButton,
    );
}

/**
 * リマインダー選択用の Select Menu を生成する
 */
export function buildSelectMenu(
    reminders: Reminder[],
    state: ListState,
    selectedId?: string,
): ActionRowBuilder<StringSelectMenuBuilder> {
    const options = reminders.map((r, index) => {
        const date = new Date(r.remindAt);
        const dateStr = formatDateTime(date);
        const msgPreview =
            r.message.length > SELECT_MESSAGE_PREVIEW_LENGTH
                ? `${r.message.substring(0, SELECT_MESSAGE_PREVIEW_LENGTH)}...`
                : r.message;

        const emoji = NUMBER_EMOJIS[index] || `#${index + 1}`;

        const failure = r.status === "failed" ? " ⚠️ 送信失敗" : "";

        return {
            label: `${emoji} ${dateStr}${failure}`,
            description: msgPreview,
            value: r.id,
            default: r.id === selectedId,
        };
    });

    const selectMenu = new StringSelectMenuBuilder()
        .setCustomId(encodeList("select", state))
        .setPlaceholder("リマインダーを選択...")
        .addOptions(options);

    return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        selectMenu,
    );
}

/**
 * 操作ボタン（詳細/編集/削除）を生成する
 */
export function buildActionButtons(
    state: ListState,
    selectedId?: string,
): ActionRowBuilder<ButtonBuilder> {
    const disabled = !selectedId;

    const showButton = new ButtonBuilder()
        .setCustomId(encodeList("show", state, selectedId))
        .setLabel("詳細")
        .setStyle(ButtonStyle.Primary)
        .setEmoji("🔍")
        .setDisabled(disabled);

    const editButton = new ButtonBuilder()
        .setCustomId(encodeList("edit", state, selectedId))
        .setLabel("編集")
        .setStyle(ButtonStyle.Secondary)
        .setEmoji("✏️")
        .setDisabled(disabled);

    const cancelButton = new ButtonBuilder()
        .setCustomId(encodeList("cancel", state, selectedId))
        .setLabel("解除")
        .setStyle(ButtonStyle.Danger)
        .setEmoji("🗑️")
        .setDisabled(disabled);

    return new ActionRowBuilder<ButtonBuilder>().addComponents(
        showButton,
        editButton,
        cancelButton,
    );
}

/**
 * ナビゲーションボタン（前へ/ページ指定/次へ/順序切替）を生成する
 */
export function buildPaginationButtons(
    state: ListState,
    totalPages: number,
): ActionRowBuilder<ButtonBuilder> {
    const prevButton = new ButtonBuilder()
        .setCustomId(encodeList("prev", state))
        .setLabel("前へ")
        .setStyle(ButtonStyle.Secondary)
        .setEmoji("◀")
        .setDisabled(state.page === 0);

    const pageButton = new ButtonBuilder()
        .setCustomId(encodeList("page", state))
        .setLabel(`${state.page + 1}/${totalPages}`)
        .setStyle(ButtonStyle.Secondary);

    const nextButton = new ButtonBuilder()
        .setCustomId(encodeList("next", state))
        .setLabel("次へ")
        .setStyle(ButtonStyle.Secondary)
        .setEmoji("▶")
        .setDisabled(state.page >= totalPages - 1);

    return new ActionRowBuilder<ButtonBuilder>().addComponents(
        prevButton,
        pageButton,
        nextButton,
    );
}

export function buildOtherNavButtons(
    state: ListState,
): ActionRowBuilder<ButtonBuilder> {
    const reloadButton = new ButtonBuilder()
        .setCustomId(encodeList("reload", state))
        .setLabel("更新")
        .setStyle(ButtonStyle.Secondary)
        .setEmoji("🔄");

    const orderButton = new ButtonBuilder()
        .setCustomId(encodeList("order", state))
        .setLabel(state.order === "asc" ? "昇順" : "降順")
        .setStyle(ButtonStyle.Secondary)
        .setEmoji(state.order === "asc" ? "⬆️" : "⬇️");

    return new ActionRowBuilder<ButtonBuilder>().addComponents(
        reloadButton,
        orderButton,
    );
}
