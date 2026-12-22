import { describe, expect, mock, test } from "bun:test";
import { openDatabase } from "@db/client";
import { ReminderRepository } from "@db/repositories/reminder-repository";
import type { Reminder } from "@db/types";
import { ReminderService } from "../src/features/remind/services/reminder-service";
import { fakeNotifier } from "./helpers/fake-notifier";
import { reminderOf } from "./helpers/reminder";

const FUTURE = Date.UTC(2031, 0, 1);

/** 指定した状態の行 r1 を持つサービスを作る */
function setup(state: "none" | "pending" | "sending" | "failed" = "none") {
    const repository = new ReminderRepository(openDatabase(":memory:"));
    const notifier = fakeNotifier();
    const wake = mock(() => {});
    const service = new ReminderService(repository, notifier, { wake });
    if (state !== "none") {
        repository.create(reminderOf());
        if (state === "sending") repository.claimDue(FUTURE);
        if (state === "failed") repository.markFailed("r1", "権限なし");
    }
    return { repository, notifier, wake, service };
}

describe("登録", () => {
    test("登録すると、期限を調べ直させる", async () => {
        const { repository, wake, service } = setup();
        const reminder = await service.create(
            "channel",
            "本文",
            new Date(FUTURE),
            "user",
            "guild",
        );
        expect(repository.findAll()).toEqual([reminder as Reminder]);
        expect(wake).toHaveBeenCalledTimes(1);
    });
});

describe("編集", () => {
    test("更新して期限を調べ直させ、登録メッセージを書き換える", async () => {
        const { notifier, wake, service } = setup("pending");
        const result = await service.update("r1", { message: "新しい本文" });
        expect(result).toMatchObject({
            success: true,
            reminder: { message: "新しい本文" },
        });
        expect(wake).toHaveBeenCalledTimes(1);
        expect(notifier.showRegistered.mock.calls[0]?.[0].message).toBe(
            "新しい本文",
        );
    });

    test("送信中なら断り、行を変えない", async () => {
        const { repository, notifier, service } = setup("sending");
        const before = repository.findById("r1");
        expect(await service.update("r1", { remindAt: FUTURE })).toEqual({
            success: false,
            reason: "sending",
        });
        expect(repository.findById("r1")).toEqual(before);
        expect(notifier.showRegistered).not.toHaveBeenCalled();
    });

    test("失敗したリマインダーは、日時を指定したときだけ送信待ちに戻す", async () => {
        const { repository, service } = setup("failed");
        expect(await service.update("r1", { message: "x" })).toEqual({
            success: false,
            reason: "datetime_required",
        });
        expect(repository.findById("r1")?.status).toBe("failed");

        const result = await service.update("r1", { remindAt: FUTURE });
        expect(result).toMatchObject({
            success: true,
            reminder: { status: "pending", attempts: 0, lastError: null },
        });
    });

    test("保存済みの本文が2000文字を超えるなら、本文も指定するまで断る", async () => {
        const { repository, service } = setup();
        repository.create(reminderOf({ message: "あ".repeat(2001) }));
        repository.markFailed("r1", "受け付けられない本文");
        expect(await service.update("r1", { remindAt: FUTURE })).toEqual({
            success: false,
            reason: "message_too_long",
        });
        expect(repository.findById("r1")?.status).toBe("failed");

        const result = await service.update("r1", {
            message: "短い本文",
            remindAt: FUTURE,
        });
        expect(result.success).toBe(true);
    });

    test("過去の日時と、存在しない ID を断る", async () => {
        const { service } = setup("pending");
        expect(await service.update("r1", { remindAt: 1 })).toEqual({
            success: false,
            reason: "past_datetime",
        });
        expect(await service.update("missing", { message: "x" })).toEqual({
            success: false,
            reason: "not_found",
        });
    });
});

describe("解除", () => {
    test("行を削除して期限を調べ直させ、登録メッセージを書き換える", async () => {
        const { repository, notifier, wake, service } = setup("failed");
        const result = await service.cancel("r1", "user", "guild");
        expect(result.success).toBe(true);
        expect(repository.findById("r1")).toBeNull();
        expect(wake).toHaveBeenCalledTimes(1);
        expect(notifier.showCancelled).toHaveBeenCalledTimes(1);
    });

    test.each([
        ["sending", "sending", "user", "guild"],
        ["pending", "not_owner", "other", "guild"],
        ["pending", "wrong_guild", "user", "other"],
        ["none", "not_found", "user", "guild"],
    ] as const)(
        "%s の行を %s の理由で断る",
        async (state, reason, userId, guildId) => {
            const { repository, notifier, service } = setup(state);
            const before = repository.findAll();
            expect(await service.cancel("r1", userId, guildId)).toEqual({
                success: false,
                reason,
            });
            expect(repository.findAll()).toEqual(before);
            expect(notifier.showCancelled).not.toHaveBeenCalled();
        },
    );
});

describe("登録メッセージの場所の保存", () => {
    const REPLY = { replyMessageId: "m1", replyChannelId: "c1" };

    test("送信待ちなら、保存するだけで表示を変えない", async () => {
        const { repository, notifier, service } = setup("pending");
        await service.attachReply(reminderOf(), "m1", "c1");
        expect(repository.findById("r1")).toMatchObject(REPLY);
        expect(notifier.showSent).not.toHaveBeenCalled();
        expect(notifier.showFailed).not.toHaveBeenCalled();
    });

    test("保存する前に送信が終わっていたら、送信済みの表示にする", async () => {
        const { notifier, service } = setup();
        await service.attachReply(
            reminderOf({ remindAt: Date.now() - 1 }),
            "m1",
            "c1",
        );
        expect(notifier.showSent.mock.calls[0]?.[0]).toMatchObject(REPLY);
    });

    test("保存する前に解除されていたら、送信済みの表示にしない", async () => {
        const { notifier, service } = setup();
        await service.attachReply(reminderOf(), "m1", "c1");
        expect(notifier.showSent).not.toHaveBeenCalled();
    });

    test("保存する前に送信に失敗していたら、失敗の表示にする", async () => {
        const { notifier, service } = setup("failed");
        await service.attachReply(reminderOf(), "m1", "c1");
        expect(notifier.showFailed.mock.calls[0]?.[0]).toMatchObject({
            ...REPLY,
            lastError: "権限なし",
        });
    });
});
