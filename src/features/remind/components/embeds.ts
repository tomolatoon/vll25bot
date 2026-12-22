import type { Reminder } from "@db/types";
import { formatDateTime } from "@lib/format-date";
import { EmbedBuilder } from "discord.js";
import {
    LIST_MESSAGE_PREVIEW_LENGTH,
    NUMBER_EMOJIS,
    REMINDER_MESSAGE_MAX_LENGTH,
    REMIND_COLOR_ERROR,
    REMIND_COLOR_INFO,
    REMIND_COLOR_SUCCESS,
} from "../constants";
import type { ListState } from "../utils/list";
import { truncateText } from "../utils/text";

/**
 * 表示用の本文
 * 以前のバージョンで登録した上限を超える本文は、Embed の上限に収まるよう切り詰める
 */
function displayMessageOf(reminder: Reminder): string {
    return truncateText(reminder.message, REMINDER_MESSAGE_MAX_LENGTH);
}

/**
 * リマインダー登録完了のEmbedを生成
 */
export function buildAddResponseEmbed(
    reminder: Reminder,
    remindAtDate: Date,
): EmbedBuilder {
    const embed = new EmbedBuilder()
        .setColor(REMIND_COLOR_SUCCESS)
        .setTitle("✅ リマインダーをセットしました！")
        .setDescription(
            `**${formatDateTime(remindAtDate)}** にリマインドします。\n` +
                `ID: \`${reminder.id}\``,
        )
        .addFields({
            name: "📝 メッセージ",
            value: reminder.message,
        });

    return embed;
}

/**
 * リマインダー更新後の返信Embedを生成
 */
export function buildUpdateResponseEmbed(
    updated: Reminder,
    changes: string[],
): EmbedBuilder {
    const embed = new EmbedBuilder()
        .setColor(REMIND_COLOR_SUCCESS)
        .setTitle("✏️ リマインダー更新")
        .setDescription("リマインダーを更新しました！");

    if (changes.length > 0) {
        embed.addFields({
            name: "変更内容",
            value: changes.join("\n"),
        });
    }

    if (updated.replyMessageId && updated.replyChannelId) {
        const messageLink = `https://discord.com/channels/${updated.guildId}/${updated.replyChannelId}/${updated.replyMessageId}`;
        embed.addFields({
            name: "リンク",
            value: `[リマインダーを表示](${messageLink})`,
        });
    } else {
        embed.setFooter({
            text: `ID: ${updated.id} (元メッセージが見つかりませんでした)`,
        });
    }

    return embed;
}

/**
 * リマインダー詳細のEmbedを生成
 */
export function buildReminderDetailEmbed(reminder: Reminder): EmbedBuilder {
    const remindAtDate = new Date(reminder.remindAt);
    const embed = new EmbedBuilder()
        .setColor(REMIND_COLOR_INFO)
        .setTitle("📋 リマインダー詳細")
        // 本文は最大2000文字になるため、上限1024文字の field ではなく description に置く
        .setDescription(`ID: \`${reminder.id}\`

${displayMessageOf(reminder)}`)
        .addFields(
            {
                name: "📅 日時",
                value: formatDateTime(remindAtDate),
                inline: true,
            },
            {
                name: "👤 作成者",
                value: `<@${reminder.createdBy}>`,
                inline: true,
            },
            {
                name: "📢 チャンネル",
                value: `<#${reminder.channelId}>`,
                inline: true,
            },
        );

    if (reminder.status === "failed") {
        embed.addFields({
            name: "⚠️ 送信失敗",
            value: failureReasonOf(reminder),
        });
    }

    if (reminder.replyMessageId && reminder.replyChannelId) {
        const messageLink = `https://discord.com/channels/${reminder.guildId}/${reminder.replyChannelId}/${reminder.replyMessageId}`;
        embed.addFields({
            name: "🔗 リンク",
            value: `[登録メッセージへ移動](${messageLink})`,
        });
    }

    return embed;
}

/**
 * エラーEmbedを生成
 */
export function buildErrorEmbed(message: string): EmbedBuilder {
    return new EmbedBuilder()
        .setColor(REMIND_COLOR_ERROR)
        .setTitle("❌ エラー")
        .setDescription(message);
}

/**
 * リマインダー情報のEmbedを生成（汎用）
 */
export function buildReminderEmbed(
    reminder: Reminder,
    title = "✅ リマインダーを登録しました！",
): EmbedBuilder {
    const remindAt = new Date(reminder.remindAt);
    const unixTime = Math.floor(remindAt.getTime() / 1000);

    return new EmbedBuilder()
        .setColor(REMIND_COLOR_SUCCESS)
        .setTitle(title)
        .setDescription(`${displayMessageOf(reminder)}\n\u200b`)
        .addFields(
            {
                name: "📅 日時",
                value: `<t:${unixTime}:S>`,
                inline: true,
            },
            {
                name: "📢 チャンネル",
                value: `<#${reminder.channelId}>`,
                inline: true,
            },
            {
                name: "🆔 ID",
                value: `\`${reminder.id}\``,
                inline: false,
            },
        );
}

/**
 * リマインダー送信完了時のEmbedを生成
 */
export function buildExecutedReminderEmbed(reminder: Reminder): EmbedBuilder {
    const remindAt = new Date(reminder.remindAt);
    const unixTime = Math.floor(remindAt.getTime() / 1000);

    return new EmbedBuilder()
        .setColor(REMIND_COLOR_INFO)
        .setTitle("🚀 リマインダーを送信しました！")
        .setDescription(`${displayMessageOf(reminder)}\n\u200b`)
        .addFields(
            {
                name: "📅 日時",
                value: `<t:${unixTime}:S>`,
                inline: true,
            },
            {
                name: "📢 チャンネル",
                value: `<#${reminder.channelId}>`,
                inline: true,
            },
        );
}

/** 送信に失敗した理由 */
function failureReasonOf(reminder: Reminder): string {
    return reminder.lastError ?? "不明なエラーです。";
}

/**
 * 登録メッセージに表示する、現在の状態のEmbedを生成
 * @postcondition 送信に失敗していれば失敗の表示、それ以外は登録済みの表示を返す
 */
export function buildCurrentReminderEmbed(reminder: Reminder): EmbedBuilder {
    return reminder.status === "failed"
        ? buildFailedReminderEmbed(reminder)
        : buildReminderEmbed(reminder);
}

/**
 * 送信に失敗したリマインダーのEmbedを生成
 * @precondition reminder.status は failed である
 */
export function buildFailedReminderEmbed(reminder: Reminder): EmbedBuilder {
    const unixTime = Math.floor(reminder.remindAt / 1000);

    return new EmbedBuilder()
        .setColor(REMIND_COLOR_ERROR)
        .setTitle("⚠️ リマインダーを送信できませんでした")
        .setDescription(displayMessageOf(reminder))
        .addFields(
            {
                name: "❌ 理由",
                value: failureReasonOf(reminder),
            },
            {
                name: "📅 日時",
                value: `<t:${unixTime}:S>`,
                inline: true,
            },
            {
                name: "📢 チャンネル",
                value: `<#${reminder.channelId}>`,
                inline: true,
            },
            {
                name: "🔁 もう一度送るには",
                value: "「編集」から新しい日時を指定してください。送信先も変えるときは `/remind modify` を使ってください。",
            },
        );
}

/**
 * キャンセル済みのリマインダーEmbedを生成
 */
export function buildCancelEmbed(reminder: Reminder): EmbedBuilder {
    const remindAt = new Date(reminder.remindAt);
    const unixTime = Math.floor(remindAt.getTime() / 1000);

    return new EmbedBuilder()
        .setColor(REMIND_COLOR_ERROR)
        .setTitle("🗑️ このリマインダーは解除されました")
        .setDescription(displayMessageOf(reminder))
        .addFields({
            name: "📅 日時",
            value: `<t:${unixTime}:S>`,
            inline: true,
        })
        .addFields({
            name: "📢 チャンネル",
            value: `<#${reminder.channelId}>`,
            inline: true,
        });
}

/**
 * 解除成功時のEmbedを生成
 */
export function buildCancelSuccessEmbed(reminder: Reminder): EmbedBuilder {
    const embed = new EmbedBuilder()
        .setColor(REMIND_COLOR_SUCCESS)
        .setTitle("🗑️ リマインダー解除")
        .setDescription(`リマインダー \`${reminder.id}\` を解除しました。`);

    if (reminder.replyMessageId && reminder.replyChannelId) {
        const messageLink = `https://discord.com/channels/${reminder.guildId}/${reminder.replyChannelId}/${reminder.replyMessageId}`;
        embed.addFields({
            name: "リンク",
            value: `[リマインダーを表示](${messageLink})`,
        });
    }

    return embed;
}

/**
 * 一覧のEmbedを生成する
 */
export function buildListEmbed(
    reminders: Reminder[],
    state: ListState,
    totalPages: number,
): EmbedBuilder {
    const orderLabel = state.order === "asc" ? "⬆️ 昇順" : "⬇️ 降順";

    if (reminders.length === 0) {
        return new EmbedBuilder()
            .setColor(REMIND_COLOR_INFO)
            .setTitle(`📋 リマインダー一覧 (${state.page + 1}/${totalPages})`)
            .setDescription("📭 リマインダーはありません。");
    }

    const embed = new EmbedBuilder()
        .setColor(REMIND_COLOR_INFO)
        .setTitle(`📋 リマインダー一覧 (${state.page + 1}/${totalPages})`)
        .setDescription(`ソート順: ${orderLabel}`);

    reminders.forEach((r, index) => {
        const remindAt = new Date(r.remindAt);
        const unixTime = Math.floor(remindAt.getTime() / 1000);
        const msgPreview =
            r.message.length > LIST_MESSAGE_PREVIEW_LENGTH
                ? `${r.message.substring(0, LIST_MESSAGE_PREVIEW_LENGTH)}...`
                : r.message;

        const emoji = NUMBER_EMOJIS[index] || `#${index + 1}`;
        const failure =
            r.status === "failed"
                ? `
⚠️ 送信失敗: ${failureReasonOf(r)}`
                : "";

        embed.addFields({
            name: `\u200B\n${emoji} \`${r.id}\``,
            value: `📅 <t:${unixTime}:S> 📢 <#${r.channelId}>\n📝 ${msgPreview}${failure}`,
            inline: false,
        });
    });

    return embed;
}
