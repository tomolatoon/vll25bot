/**
 * migrations.ts - 番号付きのマイグレーション
 *
 * 適用済みの番号は PRAGMA user_version で管理する。
 * 1件ずつトランザクションで適用し、失敗したらその1件を戻して例外を投げる。
 */
import type { Database } from "bun:sqlite";

export interface Migration {
    /** 適用後の user_version。1から連番にする */
    version: number;
    description: string;
    up(db: Database): void;
}

function columnNames(db: Database, table: string): Set<string> {
    const rows = db.query(`PRAGMA table_info(${table})`).all() as {
        name: string;
    }[];
    return new Set(rows.map((row) => row.name));
}

export const MIGRATIONS: readonly Migration[] = [
    {
        version: 1,
        description: "reminders の表を作り、古い表に足りない列を足す",
        up(db) {
            db.run(`
                CREATE TABLE IF NOT EXISTS reminders (
                    id TEXT PRIMARY KEY,
                    channelId TEXT NOT NULL,
                    message TEXT NOT NULL,
                    remindAt INTEGER NOT NULL,
                    createdAt INTEGER NOT NULL,
                    createdBy TEXT NOT NULL,
                    guildId TEXT NOT NULL,
                    replyMessageId TEXT,
                    replyChannelId TEXT,
                    version INTEGER NOT NULL DEFAULT 0
                )
            `);
            const columns = columnNames(db, "reminders");
            if (!columns.has("replyMessageId")) {
                db.run("ALTER TABLE reminders ADD COLUMN replyMessageId TEXT");
            }
            if (!columns.has("replyChannelId")) {
                db.run("ALTER TABLE reminders ADD COLUMN replyChannelId TEXT");
            }
            if (!columns.has("version")) {
                db.run(
                    "ALTER TABLE reminders ADD COLUMN version INTEGER NOT NULL DEFAULT 0",
                );
            }
            db.run(
                "CREATE INDEX IF NOT EXISTS idx_remindAt ON reminders(remindAt)",
            );
        },
    },
    {
        version: 2,
        description: "配信の状態を表す列を足す",
        up(db) {
            db.run(
                "ALTER TABLE reminders ADD COLUMN status TEXT NOT NULL DEFAULT 'pending'",
            );
            db.run(
                "ALTER TABLE reminders ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0",
            );
            db.run("ALTER TABLE reminders ADD COLUMN nextAttemptAt INTEGER");
            db.run("ALTER TABLE reminders ADD COLUMN lastError TEXT");
        },
    },
];

/** 現在の user_version を返す */
export function getUserVersion(db: Database): number {
    const row = db.query("PRAGMA user_version").get() as {
        user_version: number;
    };
    return row.user_version;
}

/**
 * 未適用のマイグレーションを番号順に適用する
 * @param beforeApply - 1件以上適用する場合に、最初の適用の前に1回だけ呼ぶ（バックアップ用）
 * @precondition migrations の version は1からの連番である
 * @postcondition 成功すれば user_version は最後の version になり、適用した件数を返す
 * @throws いずれかの適用に失敗したとき。失敗した1件の変更は戻り、それより前の適用は残る
 */
export function applyMigrations(
    db: Database,
    migrations: readonly Migration[] = MIGRATIONS,
    beforeApply?: (fromVersion: number) => void,
): number {
    const current = getUserVersion(db);
    const pending = migrations.filter((m) => m.version > current);
    if (pending.length === 0) return 0;

    beforeApply?.(current);
    for (const migration of pending) {
        db.transaction(() => {
            migration.up(db);
            // PRAGMA は引数を受け取れないため、整数だけを埋め込む
            db.run(`PRAGMA user_version = ${Math.trunc(migration.version)}`);
        })();
    }
    return pending.length;
}
