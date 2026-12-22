import { describe, expect, test } from "bun:test";
import { openDatabase } from "@db/client";
import { ReminderRepository } from "@db/repositories/reminder-repository";
import type { Reminder, ReminderData } from "@db/types";
import { reminderOf } from "./helpers/reminder";

const DATA: ReminderData = {
    channelId: "channel",
    message: "本文",
    remindAt: Date.UTC(2030, 0, 1),
    createdBy: "user",
    guildId: "guild",
    replyMessageId: null,
    replyChannelId: null,
    version: 0,
};

function newRepository(): ReminderRepository {
    return new ReminderRepository(openDatabase(":memory:"));
}

describe("ReminderRepository", () => {
    test("作成したものを ID とサーバーで取得できる", () => {
        const repository = newRepository();
        const created = repository.create({ ...DATA, id: "r1" });
        expect(repository.findById("r1")).toEqual(created);
        expect(repository.findAll({ guildId: "guild" })).toEqual([created]);
        expect(repository.findAll({ guildId: "other" })).toEqual([]);
    });

    test("更新すると version が1つ増える", () => {
        const repository = newRepository();
        repository.create({ ...DATA, id: "r1" });
        const updated = repository.update("r1", { message: "新しい本文" });
        expect(updated).toMatchObject({ message: "新しい本文", version: 1 });
        expect(repository.findById("r1")).toMatchObject({
            message: "新しい本文",
            version: 1,
        });
    });

    test("存在しないものの更新は null を返す", () => {
        expect(newRepository().update("missing", { message: "x" })).toBeNull();
    });

    test("削除したものは取得できない", () => {
        const repository = newRepository();
        repository.create({ ...DATA, id: "r1" });
        repository.delete("r1");
        expect(repository.findById("r1")).toBeNull();
    });

    test("トランザクションの中で投げると、その中の更新が戻る", () => {
        const repository = newRepository();
        repository.create({ ...DATA, id: "r1" });
        expect(() =>
            repository.transaction(() => {
                repository.update("r1", { message: "戻るはずの本文" });
                throw new Error("途中で失敗");
            }),
        ).toThrow("途中で失敗");
        expect(repository.findById("r1")).toMatchObject({
            message: "本文",
            version: 0,
        });
    });
});

describe("配信の状態", () => {
    const NOW = Date.UTC(2030, 0, 1);

    /** 指定した状態の行だけを持つ Repository を作る */
    function repositoryWith(...rows: Partial<Reminder>[]): ReminderRepository {
        const db = openDatabase(":memory:");
        const repository = new ReminderRepository(db);
        for (const row of rows) {
            const reminder = reminderOf(row);
            repository.create(reminder);
            db.query(
                "UPDATE reminders SET status = ?, attempts = ?, nextAttemptAt = ?, lastError = ? WHERE id = ?",
            ).run(
                reminder.status,
                reminder.attempts,
                reminder.nextAttemptAt,
                reminder.lastError,
                reminder.id,
            );
        }
        return repository;
    }

    test("作成した行は送信待ちになる", () => {
        const repository = repositoryWith();
        expect(repository.create({ ...DATA, id: "r1" })).toMatchObject({
            status: "pending",
            attempts: 0,
            nextAttemptAt: null,
            lastError: null,
        });
    });

    test("最も早い期限は、再送の日時を優先し、送信待ちの行だけから求める", () => {
        const repository = repositoryWith(
            { id: "sending", remindAt: NOW - 3, status: "sending" },
            { id: "failed", remindAt: NOW - 2, status: "failed" },
            { id: "retry", remindAt: NOW - 1, nextAttemptAt: NOW + 20 },
            { id: "later", remindAt: NOW + 30 },
        );
        expect(repository.nextDueAt()).toBe(NOW + 20);
    });

    test("送信待ちの行がなければ、最も早い期限は null", () => {
        expect(repositoryWith().nextDueAt()).toBeNull();
        expect(repositoryWith({ status: "failed" }).nextDueAt()).toBeNull();
    });

    test("期限が来た行を1回だけ取得できる", () => {
        const repository = repositoryWith(
            { id: "due", remindAt: NOW },
            { id: "waiting", remindAt: NOW - 1, nextAttemptAt: NOW + 1 },
            { id: "later", remindAt: NOW + 1 },
            { id: "failed", remindAt: NOW - 1, status: "failed" },
        );
        const claimed = repository.claimDue(NOW);
        expect(claimed.map((r) => [r.id, r.status])).toEqual([
            ["due", "sending"],
        ]);
        expect(repository.findById("due")?.status).toBe("sending");
        expect(repository.claimDue(NOW)).toEqual([]);
    });

    test("送信中の行だけを送信待ちに戻す", () => {
        const repository = repositoryWith(
            { id: "sending", status: "sending", attempts: 2 },
            { id: "failed", status: "failed" },
        );
        expect(repository.releaseSending()).toBe(1);
        expect(repository.findById("sending")).toMatchObject({
            status: "pending",
            attempts: 2,
        });
        expect(repository.findById("failed")?.status).toBe("failed");
    });

    test("再送の予約と失敗を記録する", () => {
        const repository = repositoryWith({ status: "sending", attempts: 1 });
        repository.markRetry("r1", NOW + 5, "通信エラー");
        expect(repository.findById("r1")).toMatchObject({
            status: "pending",
            attempts: 2,
            nextAttemptAt: NOW + 5,
            lastError: "通信エラー",
        });
        expect(repository.markFailed("r1", "権限なし")).toMatchObject({
            status: "failed",
            attempts: 3,
            nextAttemptAt: null,
            lastError: "権限なし",
        });
    });

    test("登録メッセージの場所を保存しても version は変わらない", () => {
        const repository = repositoryWith({ status: "sending" });
        expect(repository.attachReply("r1", "m1", "c1")).toMatchObject({
            replyMessageId: "m1",
            replyChannelId: "c1",
            version: 0,
            status: "sending",
        });
        expect(repository.attachReply("missing", "m1", "c1")).toBeNull();
    });

    test("日時を更新すると、失敗した行が送信待ちに戻る", () => {
        const failed = {
            status: "failed",
            attempts: 6,
            lastError: "権限なし",
        } as const;
        const repository = repositoryWith({ ...failed });
        repository.update("r1", { message: "新しい本文" });
        expect(repository.findById("r1")).toMatchObject(failed);

        const updated = repository.update("r1", { remindAt: NOW + 1 });
        expect(updated).toMatchObject({
            remindAt: NOW + 1,
            status: "pending",
            attempts: 0,
            nextAttemptAt: null,
            lastError: null,
        });
        expect(repository.findById("r1")).toEqual(updated);
    });
});
