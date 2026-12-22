import { describe, expect, mock, test } from "bun:test";
import { CustomClient } from "@core/client";
import { openDatabase } from "@db/client";
import { ReminderRepository } from "@db/repositories/reminder-repository";
import type { Reminder } from "@db/types";
import { ReminderService } from "../src/features/remind/services/reminder-service";

describe("メンションの設定", () => {
    test("Bot の既定ではユーザーへのメンションだけを許可する", () => {
        const client = new CustomClient();
        expect(client.options.allowedMentions).toEqual({ parse: ["users"] });
        client.destroy();
    });

    test("リマインダーは登録時に確認したメンションをそのまま送る", async () => {
        const send = mock(async () => ({}));
        const reminder: Reminder = {
            id: "mention-test",
            channelId: "channel",
            message: "@everyone 集合",
            remindAt: Date.now(),
            createdAt: Date.now(),
            createdBy: "user",
            guildId: "guild",
            replyMessageId: null,
            replyChannelId: null,
            version: 0,
        };
        const repository = new ReminderRepository(openDatabase(":memory:"));
        repository.create(reminder);
        // 送信処理は private なので、Discord の Client だけを偽物に差し替えて直接呼ぶ
        const service = new ReminderService(repository) as unknown as {
            client: unknown;
            execute: (reminder: Reminder) => Promise<void>;
        };
        service.client = {
            channels: { fetch: async () => ({ name: "channel", send }) },
        };

        await service.execute(reminder);

        expect(send).toHaveBeenCalledWith({
            content: "@everyone 集合",
            allowedMentions: { parse: ["users", "roles", "everyone"] },
        });
    });
});
