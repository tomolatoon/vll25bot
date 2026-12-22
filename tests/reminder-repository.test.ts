import { describe, expect, test } from "bun:test";
import { openDatabase } from "@db/client";
import { ReminderRepository } from "@db/repositories/reminder-repository";
import type { ReminderData } from "@db/types";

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
