import { describe, expect, mock, test } from "bun:test";
import { Registry } from "@core/registry";
import { openDatabase } from "@db/client";
import { ReminderRepository } from "@db/repositories/reminder-repository";
import { type ButtonInteraction, type Client, MessageFlags } from "discord.js";
import { copyIdHandler } from "../src/features/remind/handlers/action-copy-id";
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

    test("送信済みのメッセージにある customId を、すべて処理できる", () => {
        const registry = new Registry();
        registry.registerFeature(
            createRemindFeature({ db: openDatabase(":memory:") }),
        );
        for (const customId of [
            "remind_edit:r1",
            "remind_copy_id:r1",
            "remind_reload:r1",
            "remind_cancel:r1",
            "rl:next:0:a:-:-:-",
        ]) {
            expect([
                customId,
                registry.resolveButtonHandler(customId),
            ]).not.toContain(null);
        }
        const select = "rl:select:0:a:-:-:-";
        expect(registry.resolveSelectMenuHandler(select)).not.toBeNull();
        for (const customId of [
            "remind_edit_modal:r1:0",
            "rl:jump:0:a:-:-:-",
        ]) {
            expect([
                customId,
                registry.resolveModalHandler(customId),
            ]).not.toContain(null);
        }
    });

    test("ID ボタンは、リマインダーの ID を本人だけに返答する", async () => {
        const reply = mock(async (_payload: unknown) => {});
        await copyIdHandler.execute({ reply } as unknown as ButtonInteraction, [
            "r1",
        ]);
        expect(reply.mock.calls).toEqual([
            [{ content: "`r1`", flags: MessageFlags.Ephemeral }],
        ]);
    });
});
