import { join } from "node:path";
/**
 * remind フィーチャーのセットアップ
 *
 * clientReady 時に Loader/Registry 経由で自動的に呼び出される。
 *
 * @precondition client が ready 状態であること
 * @postcondition reminderService が動き始め、reminders.json があれば取り込まれる
 */
import type { Client } from "discord.js";
import { LEGACY_JSON_FILE_NAME } from "./constants";
import { importLegacyJson } from "./services/migration";
import { reminderService } from "./services/reminder-service";

export default async function setup(client: Client): Promise<void> {
    importLegacyJson(
        reminderService.repository,
        join(process.cwd(), LEGACY_JSON_FILE_NAME),
        Date.now(),
    );
    reminderService.setClient(client);
}
