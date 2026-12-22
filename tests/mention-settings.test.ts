import { describe, expect, mock, test } from "bun:test";
import { CustomClient } from "@core/client";
import type { Reminder } from "@db/types";
import { reminderService } from "../src/features/remind/services/reminder-service";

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
        const service = reminderService as unknown as {
            client: unknown;
            repository: {
                findById: (id: string) => Promise<Reminder | null>;
                delete: (id: string) => Promise<void>;
            };
            execute: (reminder: Reminder) => Promise<void>;
        };
        service.client = {
            channels: { fetch: async () => ({ name: "channel", send }) },
        };
        service.repository.findById = async () => reminder;
        service.repository.delete = async () => {};

        await service.execute(reminder);

        expect(send).toHaveBeenCalledWith({
            content: "@everyone 集合",
            allowedMentions: { parse: ["users", "roles", "everyone"] },
        });
    });
});
