import { describe, expect, mock, spyOn, test } from "bun:test";
import { openDatabase } from "@db/client";
import { ConcurrencyError } from "@db/errors";
import { ReminderRepository } from "@db/repositories/reminder-repository";
import type { Reminder } from "@db/types";
import { ReminderService } from "../src/features/remind/services/reminder-service";
import { fakeNotifier } from "./helpers/fake-notifier";
import { reminderOf } from "./helpers/reminder";

const FUTURE = Date.UTC(2031, 0, 1);
const OWNER = { userId: "user", guildId: "guild" };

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
    const INPUT = {
        actor: OWNER,
        channelId: "channel",
        message: "本文",
        remindAt: FUTURE,
    };

    test("登録すると、期限を調べ直させる", () => {
        const { repository, wake, service } = setup();
        const result = service.create(INPUT);
        expect(result).toEqual({
            ok: true,
            value: repository.findAll()[0] as Reminder,
        });
        expect(repository.findAll()).toMatchObject([
            { createdBy: "user", guildId: "guild", remindAt: FUTURE },
        ]);
        expect(wake).toHaveBeenCalledTimes(1);
    });

    test("過去の日時と、2000文字を超える本文を断る", () => {
        const { repository, service } = setup();
        expect(service.create({ ...INPUT, remindAt: 1 })).toEqual({
            ok: false,
            reason: "past_datetime",
        });
        expect(
            service.create({ ...INPUT, message: "あ".repeat(2001) }),
        ).toEqual({ ok: false, reason: "message_too_long" });
        expect(repository.findAll()).toEqual([]);
    });

    test("DB のエラーは例外のまま上げる", () => {
        const { repository, service } = setup();
        spyOn(repository, "create").mockImplementation(() => {
            throw new Error("database is locked");
        });
        expect(() => service.create(INPUT)).toThrow("database is locked");
    });
});

describe("取得", () => {
    test("別のサーバーのものは wrong_guild、ないものは not_found で断る", () => {
        const { service } = setup("sending");
        const other = { userId: "other", guildId: "guild" };
        expect(service.get(other, "r1").ok).toBe(true);
        expect(service.get({ ...OWNER, guildId: "x" }, "r1")).toEqual({
            ok: false,
            reason: "wrong_guild",
        });
        expect(service.get(OWNER, "missing")).toEqual({
            ok: false,
            reason: "not_found",
        });
    });
});

describe("編集", () => {
    test("更新して期限を調べ直させ、登録メッセージを書き換える", async () => {
        const { notifier, wake, service } = setup("pending");
        const result = await service.edit(OWNER, "r1", {
            message: "新しい本文",
        });
        expect(result).toMatchObject({
            ok: true,
            value: { message: "新しい本文" },
        });
        expect(wake).toHaveBeenCalledTimes(1);
        expect(notifier.showRegistered.mock.calls[0]?.[0].message).toBe(
            "新しい本文",
        );
    });

    test("送信中なら断り、行を変えない", async () => {
        const { repository, notifier, service } = setup("sending");
        const before = repository.findById("r1");
        expect(await service.edit(OWNER, "r1", { remindAt: FUTURE })).toEqual({
            ok: false,
            reason: "sending",
        });
        expect(repository.findById("r1")).toEqual(before);
        expect(notifier.showRegistered).not.toHaveBeenCalled();
    });

    test("失敗したリマインダーは、日時を指定したときだけ送信待ちに戻す", async () => {
        const { repository, service } = setup("failed");
        expect(await service.edit(OWNER, "r1", { message: "x" })).toEqual({
            ok: false,
            reason: "datetime_required",
        });
        expect(repository.findById("r1")?.status).toBe("failed");

        const result = await service.edit(OWNER, "r1", { remindAt: FUTURE });
        expect(result).toMatchObject({
            ok: true,
            value: { status: "pending", attempts: 0, lastError: null },
        });
    });

    test("開いたあとに変わったリマインダーは上書きしない", async () => {
        const { service } = setup("pending");
        const opened = service.getEditable(OWNER, "r1");
        if (!opened.ok) throw new Error("取得できませんでした");
        await service.edit(OWNER, "r1", { message: "先の編集" });

        expect(
            await service.edit(
                OWNER,
                "r1",
                { message: "後の編集" },
                opened.value.version,
            ),
        ).toEqual({ ok: false, reason: "conflict" });
        expect(service.get(OWNER, "r1")).toMatchObject({
            value: { message: "先の編集" },
        });
    });

    test("開いたあとに再送待ちになっても、編集を受け付ける", async () => {
        const { repository, service } = setup("pending");
        repository.claimDue(FUTURE);
        repository.markRetry("r1", FUTURE, "通信エラー");
        const result = await service.edit(
            OWNER,
            "r1",
            { message: "新しい本文" },
            0,
        );
        expect(result.ok).toBe(true);
    });

    test("DB の更新で競合が見つかったときも conflict で断る", async () => {
        const { repository, service } = setup("pending");
        spyOn(repository, "update").mockImplementation(() => {
            throw new ConcurrencyError("競合");
        });
        expect(await service.edit(OWNER, "r1", { message: "x" })).toEqual({
            ok: false,
            reason: "conflict",
        });
    });

    test.each([
        ["not_owner", { userId: "other", guildId: "guild" }],
        ["wrong_guild", { userId: "user", guildId: "other" }],
    ] as const)("%s の理由で断る", async (reason, actor) => {
        const { repository, service } = setup("pending");
        const refused = { ok: false, reason } as const;
        expect(service.getEditable(actor, "r1")).toEqual(refused);
        expect(await service.edit(actor, "r1", { message: "x" })).toEqual(
            refused,
        );
        expect(repository.findById("r1")?.message).toBe("本文");
    });

    test("保存済みの本文が2000文字を超えるなら、本文も指定するまで断る", async () => {
        const { repository, service } = setup();
        repository.create(reminderOf({ message: "あ".repeat(2001) }));
        repository.markFailed("r1", "受け付けられない本文");
        expect(await service.edit(OWNER, "r1", { remindAt: FUTURE })).toEqual({
            ok: false,
            reason: "message_too_long",
        });
        expect(repository.findById("r1")?.status).toBe("failed");

        const result = await service.edit(OWNER, "r1", {
            message: "短い本文",
            remindAt: FUTURE,
        });
        expect(result.ok).toBe(true);
    });

    test("過去の日時と、存在しない ID を断る", async () => {
        const { service } = setup("pending");
        expect(await service.edit(OWNER, "r1", { remindAt: 1 })).toEqual({
            ok: false,
            reason: "past_datetime",
        });
        expect(await service.edit(OWNER, "missing", { message: "x" })).toEqual({
            ok: false,
            reason: "not_found",
        });
    });
});

describe("解除", () => {
    test("行を削除して期限を調べ直させ、登録メッセージを書き換える", async () => {
        const { repository, notifier, wake, service } = setup("failed");
        const result = await service.cancel(OWNER, "r1");
        expect(result.ok).toBe(true);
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
            expect(await service.cancel({ userId, guildId }, "r1")).toEqual({
                ok: false,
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
