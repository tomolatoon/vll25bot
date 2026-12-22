/**
 * migration.ts - 旧形式の reminders.json を DB に取り込む
 */
import { existsSync, readFileSync, renameSync } from "node:fs";
import type { ReminderRepository } from "@db/repositories/reminder-repository";
import { logger } from "@lib/logger";

/** 取り込み済みのファイルに付ける拡張子 */
const MIGRATED_SUFFIX = ".migrated";

/** reminders.json の1件（日時は文字列か数値） */
interface LegacyReminder {
    id: string;
    channelId: string;
    message: string;
    remindAt: string | number;
    createdAt?: string | number;
    createdBy: string;
    guildId: string;
    replyMessageId?: string | null;
    replyChannelId?: string | null;
}

/**
 * reminders.json を1つのトランザクションで取り込む
 * @postcondition ファイルがなければ0を返す。成功すれば取り込んだ件数を返し、ファイルの名前に `.migrated` を付ける。
 *   日時が now 以前のものと、登録済みの ID は飛ばす
 * @throws 読み込みか登録に失敗したとき。DB は変わらず、ファイルも残る（起動を止めるため）
 */
export function importLegacyJson(
    repository: ReminderRepository,
    jsonPath: string,
    now: number,
): number {
    if (!existsSync(jsonPath)) return 0;

    logger.info(`📂 ${jsonPath} を DB に取り込みます`);
    const items = JSON.parse(
        readFileSync(jsonPath, "utf-8"),
    ) as LegacyReminder[];

    const count = repository.transaction(() => {
        let imported = 0;
        for (const item of items) {
            const remindAt = new Date(item.remindAt).getTime();
            if (remindAt <= now) {
                logger.info(`⏭️ 過去のリマインダーを飛ばします: ${item.id}`);
                continue;
            }
            if (repository.findById(item.id)) {
                logger.info(`⏭️ 登録済みのリマインダーを飛ばします: ${item.id}`);
                continue;
            }
            repository.create({
                id: item.id,
                channelId: item.channelId,
                message: item.message,
                remindAt,
                createdBy: item.createdBy,
                guildId: item.guildId,
                createdAt: item.createdAt
                    ? new Date(item.createdAt).getTime()
                    : now,
                replyMessageId: item.replyMessageId ?? null,
                replyChannelId: item.replyChannelId ?? null,
                version: 0,
            });
            imported++;
        }
        return imported;
    });

    const migratedPath = `${jsonPath}${MIGRATED_SUFFIX}`;
    renameSync(jsonPath, migratedPath);
    logger.info(
        `✅ ${count}件のリマインダーを取り込み、元のファイルを ${migratedPath} に移しました`,
    );
    return count;
}
