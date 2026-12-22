/**
 * client.ts - DB を開く
 *
 * import しただけでは DB を開かない。openDatabase を呼んだときにだけ開く。
 */
import { Database } from "bun:sqlite";
import { existsSync, statSync } from "node:fs";
import { logger } from "@lib/logger";
import { MIGRATIONS, applyMigrations } from "./migrations";

/** メモリ上の DB を表すパス */
const MEMORY_PATH = ":memory:";

/** バックアップのファイル名。同名があれば時刻を付ける */
function backupPathFor(path: string, fromVersion: number): string {
    const base = `${path}.v${fromVersion}`;
    if (!existsSync(`${base}.bak`)) return `${base}.bak`;
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    return `${base}.${timestamp}.bak`;
}

/**
 * DB を開き、未適用のマイグレーションを適用して返す
 * @param path - ファイルのパスか ":memory:"
 * @postcondition 返した DB の user_version は最新である。
 *   開く前から中身のあるファイルに適用したときは、適用前の内容を `<path>.v<番号>.bak` に残す
 * @throws マイグレーションかバックアップに失敗したとき（DB は閉じてから投げる）
 */
export function openDatabase(path: string): Database {
    const isExistingFile =
        path !== MEMORY_PATH && existsSync(path) && statSync(path).size > 0;
    const db = new Database(path);
    try {
        const applied = applyMigrations(db, MIGRATIONS, (fromVersion) => {
            if (!isExistingFile) return;
            const backupPath = backupPathFor(path, fromVersion);
            db.run("VACUUM INTO ?", [backupPath]);
            logger.info(
                `💾 マイグレーション前の DB を保存しました: ${backupPath}`,
            );
        });
        if (applied > 0) {
            logger.info(`🔄 マイグレーションを${applied}件適用しました`);
        }
        return db;
    } catch (error) {
        db.close();
        throw error;
    }
}
