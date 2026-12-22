/**
 * テストの前処理
 *
 * src/db/client.ts と src/utils/logger.ts は import した時点で作業フォルダに
 * reminders.db と logs/ を作るため、一時フォルダへ移ってから読み込ませる。
 * 本番の DB とログには触れない。
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DISCORD_TOKEN = "test-token";
process.chdir(mkdtempSync(join(tmpdir(), "vll25bot-test-")));
