/**
 * index.ts - Bot の組み立てと起動、終了処理
 *
 * 順番: 環境変数 → DB → 機能 → Client → ログイン。
 * 終了するときは、機能の停止 → Client の破棄 → DB を閉じる、の順に行う。
 */
import type { Database } from "bun:sqlite";
import { env } from "@config/env";
import { CustomClient } from "@core/client";
import { createShutdown } from "@core/shutdown";
import { openDatabase } from "@db/client";
import { createFeatures } from "@features/index";
import { logger } from "@lib/logger";

/** 正常に終了したときの終了コード */
const EXIT_SUCCESS = 0;
/** 起動か終了処理に失敗したときの終了コード */
const EXIT_FAILURE = 1;

let db: Database;
try {
    db = openDatabase(env.DATABASE_PATH);
} catch (error) {
    // マイグレーションの失敗もここに来る。運用者がログで原因を追えるよう、ファイルにも残す
    logger.error(
        `❌ データベースを開けませんでした (${env.DATABASE_PATH}):`,
        error,
    );
    process.exit(EXIT_FAILURE);
}
let client: CustomClient | null = null;

const shutdown = createShutdown([
    { name: "機能を停止", run: () => client?.stopFeatures() },
    { name: "Client を破棄", run: () => client?.destroy() },
    { name: "DB を閉じる", run: () => db.close() },
]);

const exitAfterShutdown = async (code: number): Promise<never> => {
    const succeeded = await shutdown();
    process.exit(succeeded ? code : EXIT_FAILURE);
};

const onSignal = (signal: NodeJS.Signals) => {
    logger.info(`🛑 ${signal} を受け取りました。Bot を終了します`);
    void exitAfterShutdown(EXIT_SUCCESS);
};
process.on("SIGINT", onSignal);
process.on("SIGTERM", onSignal);

try {
    client = new CustomClient(createFeatures({ db }));
    await client.start(env.DISCORD_TOKEN);
} catch (error) {
    logger.error("❌ アプリケーションの起動に失敗しました:", error);
    await exitAfterShutdown(EXIT_FAILURE);
}
