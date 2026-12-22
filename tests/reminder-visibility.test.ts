import { describe, expect, mock, test } from "bun:test";
import { openDatabase } from "@db/client";
import { ReminderRepository } from "@db/repositories/reminder-repository";
import type { Reminder } from "@db/types";
import {
    type ButtonInteraction,
    type Guild,
    MessageFlags,
    PermissionFlagsBits,
} from "discord.js";
import { createReloadHandler } from "../src/features/remind/handlers/action-reload";
import { ReminderService } from "../src/features/remind/services/reminder-service";
import {
    checkReminderAccess,
    filterVisibleReminders,
} from "../src/features/remind/utils/visibility";
import { fakeChannel, fakeGuild, fakeMember } from "./helpers/fake-discord";
import { reminderOf } from "./helpers/reminder";

const OWNER = "owner";
const OTHER = "other";
const V = PermissionFlagsBits.ViewChannel;

/** OWNER と OTHER がどちらも見られる open と、OWNER だけが見られる secret を持つサーバー */
function setupGuild(): Guild {
    return fakeGuild({
        id: "guild",
        memberIds: [OWNER, OTHER],
        channels: [
            fakeChannel({
                id: "open",
                grants: { [OWNER]: [V], [OTHER]: [V] },
            }),
            fakeChannel({ id: "secret", grants: { [OWNER]: [V] } }),
        ],
    });
}

/** OWNER が登録したリマインダー */
function ownedReminder(
    id: string,
    channelId: string,
    guildId = "guild",
): Reminder {
    return reminderOf({ id, channelId, guildId, createdBy: OWNER });
}

describe("リマインダーを閲覧できるかの判定", () => {
    test("閲覧できるチャンネル宛てなら他人にも見せる", async () => {
        const guild = setupGuild();
        expect(
            await checkReminderAccess(
                ownedReminder("a", "open"),
                fakeMember(OTHER, guild),
            ),
        ).toBe("visible");
    });

    test("閲覧できないチャンネル宛てなら他人には見せない", async () => {
        const guild = setupGuild();
        expect(
            await checkReminderAccess(
                ownedReminder("a", "secret"),
                fakeMember(OTHER, guild),
            ),
        ).toBe("hidden");
    });

    test("送信先が削除されていても登録者本人には見せる", async () => {
        const guild = setupGuild();
        expect(
            await checkReminderAccess(
                ownedReminder("a", "deleted"),
                fakeMember(OWNER, guild),
            ),
        ).toBe("visible");
    });

    test("送信先が削除されていれば他人には見せない", async () => {
        const guild = setupGuild();
        expect(
            await checkReminderAccess(
                ownedReminder("a", "deleted"),
                fakeMember(OTHER, guild),
            ),
        ).toBe("hidden");
    });

    test("別サーバーのリマインダーは本人でも見せない", async () => {
        const guild = setupGuild();
        expect(
            await checkReminderAccess(
                ownedReminder("a", "open", "another"),
                fakeMember(OWNER, guild),
            ),
        ).toBe("wrong_guild");
    });
});

describe("一覧の絞り込み", () => {
    test("一覧から閲覧できないものを除き、順序を保つ", async () => {
        const guild = setupGuild();
        const reminders = [
            ownedReminder("1", "open"),
            ownedReminder("2", "secret"),
            ownedReminder("3", "deleted"),
            ownedReminder("4", "open"),
        ];
        const visible = await filterVisibleReminders(
            reminders,
            fakeMember(OTHER, guild),
        );
        expect(visible.map((r) => r.id)).toEqual(["1", "4"]);
    });

    test("同じチャンネルの確認は1回だけ行う", async () => {
        const guild = setupGuild();
        await filterVisibleReminders(
            [ownedReminder("1", "open"), ownedReminder("2", "open")],
            fakeMember(OTHER, guild),
        );
        expect(guild.channels.fetch).toHaveBeenCalledTimes(1);
    });
});

describe("更新ボタン", () => {
    test("閲覧できない人が更新を押しても元のメッセージを書き換えない", async () => {
        const guild = setupGuild();
        const reminder = ownedReminder("r", "secret");
        const repository = new ReminderRepository(openDatabase(":memory:"));
        repository.create(reminder);
        const reloadHandler = createReloadHandler({
            reminderService: new ReminderService(repository),
        });
        const interaction = {
            customId: `remind_reload:${reminder.id}`,
            guildId: "guild",
            member: fakeMember(OTHER, guild),
            message: { embeds: [] },
            inCachedGuild: () => true,
            deferUpdate: mock(async () => {}),
            editReply: mock(async () => {}),
            followUp: mock(async () => {}),
        } as unknown as ButtonInteraction;

        await reloadHandler.execute(interaction, reminder.id);

        expect(interaction.editReply).not.toHaveBeenCalled();
        expect(interaction.followUp).toHaveBeenCalledWith({
            content: "❌ このリマインダーを表示する権限がありません。",
            flags: MessageFlags.Ephemeral,
        });
    });
});
