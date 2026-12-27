/** テスト用のリマインダー */
import type { Reminder } from "@db/types";

/** 送信待ちのリマインダーを作る。overrides で一部の項目を差し替える */
export function reminderOf(overrides: Partial<Reminder> = {}): Reminder {
    return {
        id: "r1",
        channelId: "channel",
        message: "本文",
        remindAt: Date.UTC(2030, 0, 1),
        createdAt: Date.UTC(2029, 0, 1),
        createdBy: "user",
        guildId: "guild",
        replyMessageId: null,
        replyChannelId: null,
        version: 0,
        status: "pending",
        attempts: 0,
        nextAttemptAt: null,
        lastError: null,
        ...overrides,
    };
}
