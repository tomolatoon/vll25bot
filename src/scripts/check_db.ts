import { env } from "@config/env";
import { openDatabase } from "@db/client";
import { ReminderRepository } from "@db/repositories/reminder-repository";
/**
 * check_db.ts - DB に登録されているリマインダーを一覧表示する
 *
 * 実行: bun run src/scripts/check_db.ts
 */
import { formatDateTime } from "@lib/format-date";
import { logger } from "@lib/logger";

/** 表示する ID の文字数 */
const ID_PREVIEW_LENGTH = 8;

logger.info("🔍 データベースの内容を確認します...");

const db = openDatabase(env.DATABASE_PATH);
try {
    const reminders = new ReminderRepository(db).findAll();
    logger.info(`📊 登録総数: ${reminders.length} 件`);

    if (reminders.length === 0) {
        logger.info("(リマインダーはありません)");
    }
    for (const r of reminders) {
        const date = formatDateTime(r.remindAt);
        logger.info(
            `[${date}] ID:${r.id.substring(0, ID_PREVIEW_LENGTH)}... Channel:${r.channelId} User:${r.createdBy}`,
        );
        logger.info(`   Message: ${r.message}`);
    }
} catch (e) {
    logger.error("❌ エラーが発生しました:", e);
} finally {
    db.close();
}
