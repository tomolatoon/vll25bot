import { describe, expect, mock, test } from "bun:test";
import { openDatabase } from "@db/client";
import { ReminderRepository } from "@db/repositories/reminder-repository";
import type { Client } from "discord.js";
import { createRemindFeature } from "../src/features/remind/index";
import { reminderOf } from "./helpers/reminder";

/** 送信が始まるまで待つ時間の上限 */
const SEND_TIMEOUT_MS = 2000;

describe("remind 機能の組み立て", () => {
    test("開始すると期限の来たものを送り、停止すると送信が終わるまで待つ", async () => {
        const db = openDatabase(":memory:");
        const repository = new ReminderRepository(db);
        repository.create(reminderOf({ remindAt: Date.now() - 1 }));

        const sending = Promise.withResolvers<void>();
        const response = Promise.withResolvers<void>();
        const send = mock(async () => {
            sending.resolve();
            await response.promise;
        });
        const client = {
            channels: { fetch: async () => ({ isSendable: () => true, send }) },
        } as unknown as Client<true>;

        const feature = createRemindFeature({
            db,
            legacyJsonPath: "存在しない.json",
        });
        await feature.start?.(client);
        await Promise.race([sending.promise, Bun.sleep(SEND_TIMEOUT_MS)]);
        expect(send).toHaveBeenCalledTimes(1);

        const stopping = Promise.resolve(feature.stop?.());
        response.resolve();
        await stopping;
        expect(send).toHaveBeenCalledTimes(1);
        expect(repository.findAll()).toEqual([]);
    });
});
