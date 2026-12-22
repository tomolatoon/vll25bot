import type { Database, SQLQueryBindings } from "bun:sqlite";
import { ConcurrencyError, DatabaseError } from "@db/errors";
import type { FilterOptions, Reminder, ReminderData } from "@db/types";
import { logger } from "@lib/logger";
import { v4 as uuidv4 } from "uuid";

/**
 * リマインダーの保存と取得
 *
 * メソッドはすべて同期関数にする。async にすると、トランザクションの中で
 * await のあとに実行した更新がトランザクションの外に出てしまい、ロールバックされないため。
 */
export class ReminderRepository {
    /** @precondition db はマイグレーション済みである（openDatabase の戻り値） */
    constructor(private readonly db: Database) {}

    /**
     * fn をトランザクションの中で実行する
     * @postcondition fn が投げたら、fn の中の変更をすべて戻して同じ例外を投げる
     */
    transaction<T>(fn: () => T): T {
        return this.db.transaction(fn)();
    }

    create(data: ReminderData & { id?: string; createdAt?: number }): Reminder {
        const reminder: Reminder = {
            ...data,
            id: data.id || uuidv4(),
            createdAt: data.createdAt || Date.now(),
            replyMessageId: data.replyMessageId ?? null,
            replyChannelId: data.replyChannelId ?? null,
            version: 0,
        };

        try {
            this.db
                .query(
                    `INSERT INTO reminders (
                        id, channelId, message, remindAt, createdAt, createdBy, guildId, replyMessageId, replyChannelId, version
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                )
                .run(
                    reminder.id,
                    reminder.channelId,
                    reminder.message,
                    reminder.remindAt,
                    reminder.createdAt,
                    reminder.createdBy,
                    reminder.guildId,
                    reminder.replyMessageId ?? null,
                    reminder.replyChannelId ?? null,
                    reminder.version,
                );
            return reminder;
        } catch (error) {
            logger.error("❌ リマインダーの作成に失敗:", error);
            throw new DatabaseError("リマインダーの作成に失敗しました", error);
        }
    }

    /** @postcondition 見つからなければ null */
    findById(id: string): Reminder | null {
        try {
            return this.db
                .query("SELECT * FROM reminders WHERE id = ?")
                .get(id) as Reminder | null;
        } catch (error) {
            logger.error(`❌ リマインダーの検索に失敗 (id=${id}):`, error);
            throw new DatabaseError("リマインダーの検索に失敗しました", error);
        }
    }

    /** @postcondition remindAt の昇順で返す */
    findAll(filter: FilterOptions = {}): Reminder[] {
        try {
            const { where, params } = buildWhere(filter);
            return this.db
                .query(`SELECT * FROM reminders ${where} ORDER BY remindAt ASC`)
                .all(...params) as Reminder[];
        } catch (error) {
            logger.error("❌ リマインダー一覧の取得に失敗:", error);
            throw new DatabaseError(
                "リマインダー一覧の取得に失敗しました",
                error,
            );
        }
    }

    /**
     * 指定した項目を更新し、version を1つ増やす
     * @postcondition 存在しなければ null。更新する項目がなければ現在の値を返す
     * @throws ConcurrencyError 読み込んでから書き込むまでに version が変わったとき
     */
    update(id: string, data: Partial<ReminderData>): Reminder | null {
        const existing = this.findById(id);
        if (!existing) return null;

        const entries = Object.entries(data).filter(
            ([, value]) => value !== undefined,
        );
        if (entries.length === 0) return existing;

        const assignments = entries.map(([key]) => `${key} = ?`);
        assignments.push("version = version + 1");
        const params = entries.map(([, value]) => value as SQLQueryBindings);

        try {
            const result = this.db
                .query(
                    `UPDATE reminders SET ${assignments.join(", ")} WHERE id = ? AND version = ?`,
                )
                .run(...params, id, existing.version);
            if (result.changes === 0) {
                throw new ConcurrencyError(
                    "リマインダーが他のユーザーによって更新されました。最新のデータを取得してください。",
                );
            }
            return {
                ...existing,
                ...Object.fromEntries(entries),
                version: existing.version + 1,
            };
        } catch (error) {
            if (error instanceof ConcurrencyError) throw error;
            logger.error(`❌ リマインダーの更新に失敗 (id=${id}):`, error);
            throw new DatabaseError("リマインダーの更新に失敗しました", error);
        }
    }

    delete(id: string): void {
        try {
            this.db.query("DELETE FROM reminders WHERE id = ?").run(id);
        } catch (error) {
            logger.error(`❌ リマインダーの削除に失敗 (id=${id}):`, error);
            throw new DatabaseError("リマインダーの削除に失敗しました", error);
        }
    }

    /** フィルタ条件に一致するリマインダーを一括削除する */
    deleteMany(filter: FilterOptions): void {
        try {
            const { where, params } = buildWhere(filter);
            this.db.query(`DELETE FROM reminders ${where}`).run(...params);
        } catch (error) {
            logger.error("❌ リマインダーの一括削除に失敗:", error);
            throw new DatabaseError(
                "リマインダーの一括削除に失敗しました",
                error,
            );
        }
    }
}

/** フィルタ条件から WHERE 句と引数を作る */
function buildWhere(filter: FilterOptions): {
    where: string;
    params: (string | number)[];
} {
    const conditions: string[] = [];
    const params: (string | number)[] = [];
    if (filter.channelId) {
        conditions.push("channelId = ?");
        params.push(filter.channelId);
    }
    if (filter.guildId) {
        conditions.push("guildId = ?");
        params.push(filter.guildId);
    }
    if (filter.minRemindAt) {
        conditions.push("remindAt >= ?");
        params.push(filter.minRemindAt);
    }
    if (filter.maxRemindAt) {
        conditions.push("remindAt <= ?");
        params.push(filter.maxRemindAt);
    }
    return {
        where: conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "",
        params,
    };
}
