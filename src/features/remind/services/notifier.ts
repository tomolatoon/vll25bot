/**
 * notifier.ts - Discord への送信と、登録メッセージの表示の更新
 */
import type { Reminder } from "@db/types";
import { logger } from "@lib/logger";
import {
    type Client,
    DiscordAPIError,
    type MessageEditOptions,
    RESTJSONErrorCodes,
} from "discord.js";
import {
    buildCancelledButtons,
    buildReminderButtons,
} from "../components/actions";
import {
    buildCancelEmbed,
    buildExecutedReminderEmbed,
    buildFailedReminderEmbed,
    buildReminderEmbed,
} from "../components/embeds";
import { NONCE_MAX_LENGTH } from "../constants";
import type { Notifier, SendResult } from "../types";

const UNKNOWN_CHANNEL_MESSAGE = "送信先のチャンネルが見つかりません。";

/** 再送しても成功しないエラーのコードと、利用者に見せる理由 */
const PERMANENT_ERROR_MESSAGES: ReadonlyMap<number | string, string> = new Map([
    [RESTJSONErrorCodes.UnknownChannel, UNKNOWN_CHANNEL_MESSAGE],
    [
        RESTJSONErrorCodes.MissingAccess,
        "Bot が送信先のチャンネルにアクセスできません。",
    ],
    [
        RESTJSONErrorCodes.MissingPermissions,
        "Bot に送信先のチャンネルでメッセージを送信する権限がありません。",
    ],
    [
        RESTJSONErrorCodes.InvalidFormBodyOrContentType,
        "メッセージの内容を Discord が受け付けませんでした。",
    ],
]);

/** エラーを、再送するかどうかと利用者に見せる理由に変える */
function classifyError(error: unknown): SendResult {
    if (!(error instanceof DiscordAPIError)) {
        return { kind: "retryable", error: "Discord と通信できませんでした。" };
    }
    const permanent = PERMANENT_ERROR_MESSAGES.get(error.code);
    return permanent
        ? { kind: "permanent", error: permanent }
        : {
              kind: "retryable",
              error: `Discord がエラーを返しました（コード ${error.code}）。`,
          };
}

/**
 * 重複した送信を防ぐための番号を作る
 * @postcondition 同じリマインダーなら、再送でも同じ値を返す
 */
function nonceOf(reminder: Reminder): string {
    return reminder.id.replaceAll("-", "").slice(0, NONCE_MAX_LENGTH);
}

export class DiscordNotifier implements Notifier {
    private client: Client | null = null;

    /** @precondition client はログイン済みで、準備ができている */
    connect(client: Client): void {
        this.client = client;
    }

    async send(reminder: Reminder): Promise<SendResult> {
        if (!this.client) {
            return {
                kind: "retryable",
                error: "Bot が Discord に接続していません。",
            };
        }
        try {
            const channel = await this.client.channels.fetch(
                reminder.channelId,
            );
            if (!channel?.isSendable()) {
                return { kind: "permanent", error: UNKNOWN_CHANNEL_MESSAGE };
            }
            // メンションは登録時と編集時に validateDestination で確認済みのため、すべて通知する
            await channel.send({
                content: reminder.message,
                allowedMentions: { parse: ["users", "roles", "everyone"] },
                nonce: nonceOf(reminder),
                enforceNonce: true,
            });
            logger.info(
                `📤 リマインダー送信: ${reminder.id} -> ${reminder.channelId}`,
            );
            return { kind: "sent" };
        } catch (error) {
            logger.error(`❌ 送信エラー (${reminder.id}):`, error);
            return classifyError(error);
        }
    }

    async showRegistered(reminder: Reminder): Promise<void> {
        await this.editReply(reminder, () => ({
            embeds: [buildReminderEmbed(reminder)],
            components: [buildReminderButtons(reminder.id)],
        }));
    }

    async showSent(reminder: Reminder): Promise<void> {
        await this.editReply(reminder, () => ({
            embeds: [buildExecutedReminderEmbed(reminder)],
            components: [],
        }));
    }

    async showFailed(reminder: Reminder): Promise<void> {
        await this.editReply(reminder, () => ({
            embeds: [buildFailedReminderEmbed(reminder)],
            components: [buildReminderButtons(reminder.id)],
        }));
    }

    async showCancelled(reminder: Reminder): Promise<void> {
        await this.editReply(reminder, () => ({
            embeds: [buildCancelEmbed(reminder)],
            components: [buildCancelledButtons(reminder.id)],
        }));
    }

    /**
     * 登録メッセージを書き換える
     * @postcondition 登録メッセージの場所がなければ何もしない。
     *   表示の組み立てか更新に失敗しても、警告を残すだけで例外は投げない
     */
    private async editReply(
        reminder: Reminder,
        build: () => MessageEditOptions,
    ): Promise<void> {
        const { replyChannelId, replyMessageId } = reminder;
        if (!this.client || !replyChannelId || !replyMessageId) return;
        try {
            const channel = await this.client.channels.fetch(replyChannelId);
            if (!channel?.isTextBased()) return;
            const message = await channel.messages.fetch(replyMessageId);
            await message.edit(build());
        } catch (error) {
            logger.warn(
                `⚠️ 登録メッセージの表示を更新できませんでした (${reminder.id}):`,
                error,
            );
        }
    }
}
