import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDatabase } from "@db/client";
import { ReminderRepository } from "@db/repositories/reminder-repository";
import { importLegacyJson } from "../src/features/remind/services/migration";

const NOW = Date.UTC(2030, 0, 1);
const FUTURE = new Date(NOW + 60_000).toISOString();
const PAST = new Date(NOW - 60_000).toISOString();

function item(id: string, remindAt: string, extra: object = {}) {
    return {
        id,
        channelId: "channel",
        message: `本文 ${id}`,
        remindAt,
        createdAt: PAST,
        createdBy: "user",
        guildId: "guild",
        ...extra,
    };
}

function setup(items: object[]) {
    const path = join(
        mkdtempSync(join(tmpdir(), "vll25bot-json-")),
        "reminders.json",
    );
    writeFileSync(path, JSON.stringify(items));
    const repository = new ReminderRepository(openDatabase(":memory:"));
    return { path, repository };
}

describe("reminders.json の移行", () => {
    test("未来のものだけを取り込み、登録済みの ID は飛ばす", () => {
        const { path, repository } = setup([
            item("future", FUTURE),
            item("past", PAST),
            item("existing", FUTURE),
        ]);
        repository.create({
            id: "existing",
            channelId: "channel",
            message: "登録済みの本文",
            remindAt: NOW,
            createdBy: "user",
            guildId: "guild",
            version: 0,
        });

        expect(importLegacyJson(repository, path, NOW)).toBe(1);
        expect(repository.findById("future")).toMatchObject({
            message: "本文 future",
        });
        expect(repository.findById("past")).toBeNull();
        expect(repository.findById("existing")).toMatchObject({
            message: "登録済みの本文",
        });
        expect(existsSync(path)).toBe(false);
        expect(existsSync(`${path}.migrated`)).toBe(true);
    });

    test("途中で失敗したら何も取り込まず、ファイルを残して投げる", () => {
        const { path, repository } = setup([
            item("ok", FUTURE),
            item("broken", FUTURE, { channelId: null }),
        ]);
        expect(() => importLegacyJson(repository, path, NOW)).toThrow();
        expect(repository.findById("ok")).toBeNull();
        expect(existsSync(path)).toBe(true);
    });

    test("ファイルがなければ何もしない", () => {
        const repository = new ReminderRepository(openDatabase(":memory:"));
        expect(importLegacyJson(repository, "missing.json", NOW)).toBe(0);
    });
});
