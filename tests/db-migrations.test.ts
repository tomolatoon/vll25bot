import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDatabase } from "@db/client";
import { MIGRATIONS, type Migration, applyMigrations } from "@db/migrations";

const CURRENT_COLUMNS = [
    "attempts",
    "channelId",
    "createdAt",
    "createdBy",
    "guildId",
    "id",
    "lastError",
    "message",
    "nextAttemptAt",
    "remindAt",
    "replyChannelId",
    "replyMessageId",
    "status",
    "version",
];

const BASE_COLUMNS = `id TEXT PRIMARY KEY,
    channelId TEXT NOT NULL,
    message TEXT NOT NULL,
    remindAt INTEGER NOT NULL,
    createdAt INTEGER NOT NULL,
    createdBy TEXT NOT NULL,
    guildId TEXT NOT NULL`;

/** これまでに使われていた表の形 */
const LEGACY_SHAPES = {
    "reply の列なし": `CREATE TABLE reminders (${BASE_COLUMNS})`,
    "version の列なし": `CREATE TABLE reminders (${BASE_COLUMNS},
        replyMessageId TEXT, replyChannelId TEXT)`,
    現在の形: `CREATE TABLE reminders (${BASE_COLUMNS},
        replyMessageId TEXT, replyChannelId TEXT,
        version INTEGER NOT NULL DEFAULT 0)`,
};

function columnsOf(db: Database): string[] {
    const rows = db.query("PRAGMA table_info(reminders)").all() as {
        name: string;
    }[];
    return rows.map((row) => row.name).sort();
}

function userVersionOf(db: Database): number {
    const row = db.query("PRAGMA user_version").get() as {
        user_version: number;
    };
    return row.user_version;
}

function createLegacyDatabase(db: Database, shape: string): void {
    db.run(shape);
    db.run(
        "INSERT INTO reminders (id, channelId, message, remindAt, createdAt, createdBy, guildId) VALUES ('r1', 'c', '本文', 1, 1, 'u', 'g')",
    );
}

function tempDir(): string {
    return mkdtempSync(join(tmpdir(), "vll25bot-db-"));
}

describe("マイグレーション", () => {
    test("新しい DB ではすべての列がそろい user_version が最新になる", () => {
        const db = openDatabase(":memory:");
        expect(columnsOf(db)).toEqual(CURRENT_COLUMNS);
        expect(userVersionOf(db)).toBe(MIGRATIONS.length);
        db.close();
    });

    test.each(Object.entries(LEGACY_SHAPES))(
        "%s の表に列を足し、行を残す",
        (_label, shape) => {
            const db = new Database(":memory:");
            createLegacyDatabase(db, shape);
            applyMigrations(db);
            expect(columnsOf(db)).toEqual(CURRENT_COLUMNS);
            expect(
                db
                    .query(
                        "SELECT id, message, version, status, attempts, nextAttemptAt, lastError FROM reminders",
                    )
                    .all(),
            ).toEqual([
                {
                    id: "r1",
                    message: "本文",
                    version: 0,
                    status: "pending",
                    attempts: 0,
                    nextAttemptAt: null,
                    lastError: null,
                },
            ]);
            expect(userVersionOf(db)).toBe(2);
            db.close();
        },
    );

    test("失敗したマイグレーションだけを戻して例外を投げる", () => {
        const failing: Migration = {
            version: MIGRATIONS.length + 1,
            description: "失敗するマイグレーション",
            up(db) {
                db.run("CREATE TABLE half_done (x INTEGER)");
                throw new Error("途中で失敗");
            },
        };
        const db = new Database(":memory:");
        expect(() => applyMigrations(db, [...MIGRATIONS, failing])).toThrow(
            "途中で失敗",
        );
        expect(userVersionOf(db)).toBe(MIGRATIONS.length);
        expect(
            db
                .query(
                    "SELECT name FROM sqlite_master WHERE name = 'half_done'",
                )
                .all(),
        ).toEqual([]);
        db.close();
    });
});

describe("適用前のバックアップ", () => {
    test("既存のファイルを開くと、適用前の内容をバックアップする", () => {
        const path = join(tempDir(), "reminders.db");
        const legacy = new Database(path);
        createLegacyDatabase(legacy, LEGACY_SHAPES["reply の列なし"]);
        legacy.close();

        openDatabase(path).close();

        const backup = new Database(`${path}.v0.bak`, { readonly: true });
        expect(columnsOf(backup)).not.toContain("version");
        expect(backup.query("SELECT id FROM reminders").all()).toEqual([
            { id: "r1" },
        ]);
        backup.close();
    });

    test("前の段階のファイルを開くと、その番号のバックアップを作る", () => {
        const path = join(tempDir(), "reminders.db");
        const previous = new Database(path);
        applyMigrations(previous, MIGRATIONS.slice(0, 1));
        previous.close();

        openDatabase(path).close();

        const backup = new Database(`${path}.v1.bak`, { readonly: true });
        expect(columnsOf(backup)).not.toContain("status");
        backup.close();
    });

    test("同じ名前のバックアップがあれば別の名前で作る", () => {
        const dir = tempDir();
        const path = join(dir, "reminders.db");
        const legacy = new Database(path);
        createLegacyDatabase(legacy, LEGACY_SHAPES["reply の列なし"]);
        legacy.close();
        writeFileSync(`${path}.v0.bak`, "既存のバックアップ");

        openDatabase(path).close();

        const backups = readdirSync(dir).filter((name) =>
            name.endsWith(".bak"),
        );
        expect(backups).toHaveLength(2);
    });

    test("新しいファイルと最新のファイルではバックアップを作らない", () => {
        const dir = tempDir();
        const path = join(dir, "reminders.db");
        openDatabase(path).close();
        openDatabase(path).close();
        expect(
            readdirSync(dir).filter((name) => name.endsWith(".bak")),
        ).toEqual([]);
        expect(existsSync(path)).toBe(true);
    });
});
