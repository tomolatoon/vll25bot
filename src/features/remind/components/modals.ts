import { buildCustomId } from "@core/custom-id";
import type { Reminder } from "@db/types";
import {
    ActionRowBuilder,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
} from "discord.js";
import {
    MODAL_ID_REMIND_EDIT,
    REMINDER_MESSAGE_MAX_LENGTH,
} from "../constants";
import { type ListState, encodeList } from "../utils/list";
import { truncateText } from "../utils/text";

/**
 * リマインダー編集用のモーダルを生成する
 * @postcondition customId に version を入れ、開いている間に変更されたことを送信時に検出できるようにする。
 *   送信に失敗したリマインダーでは、もう一度送るために日時を必須にする
 */
export function buildEditReminderModal(reminder: Reminder): ModalBuilder {
    const modal = new ModalBuilder()
        .setCustomId(
            buildCustomId(MODAL_ID_REMIND_EDIT, reminder.id, reminder.version),
        )
        .setTitle("リマインダー編集");

    // 上限を超える本文は、モーダルの初期値に設定できないため切り詰めて表示する
    const isTruncated = reminder.message.length > REMINDER_MESSAGE_MAX_LENGTH;
    const messageInput = new TextInputBuilder()
        .setCustomId("message")
        .setLabel(
            isTruncated
                ? `メッセージ（${REMINDER_MESSAGE_MAX_LENGTH}文字に切り詰めています）`
                : "メッセージ",
        )
        .setStyle(TextInputStyle.Paragraph)
        .setMaxLength(REMINDER_MESSAGE_MAX_LENGTH)
        .setValue(truncateText(reminder.message, REMINDER_MESSAGE_MAX_LENGTH))
        .setRequired(true);

    const isFailed = reminder.status === "failed";
    const datetimeInput = new TextInputBuilder()
        .setCustomId("datetime")
        .setLabel("日時 (例: 明日 9:00)")
        .setStyle(TextInputStyle.Short)
        .setPlaceholder(
            isFailed ? "もう一度送る日時" : "現在日時を変更しない場合は空欄",
        )
        .setRequired(isFailed);

    const row1 = new ActionRowBuilder<TextInputBuilder>().addComponents(
        messageInput,
    );
    const row2 = new ActionRowBuilder<TextInputBuilder>().addComponents(
        datetimeInput,
    );

    modal.addComponents(row1, row2);
    return modal;
}

/**
 * 一覧のページ番号を入力するモーダルを生成する
 * @param position 一覧に表示している現在のページと総数（1/3 など）
 */
export function buildPageJumpModal(
    state: ListState,
    position: string,
): ModalBuilder {
    const pageInput = new TextInputBuilder()
        .setCustomId("page")
        .setLabel(`ページ番号を入力 (現在 ${position})`)
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setValue(String(state.page + 1));
    return new ModalBuilder()
        .setCustomId(encodeList("jump", state))
        .setTitle("ページ指定")
        .addComponents(
            new ActionRowBuilder<TextInputBuilder>().addComponents(pageInput),
        );
}
