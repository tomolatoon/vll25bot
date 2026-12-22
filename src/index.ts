import { env } from "@config/env";
import { CustomClient } from "@core/client";
import { openDatabase } from "@db/client";
import { createFeatures } from "@features/index";
import { logger } from "@lib/logger";

const db = openDatabase(env.DATABASE_PATH);
const client = new CustomClient(createFeatures({ db }));

// メイン処理
const main = async () => {
    try {
        await client.start(env.DISCORD_TOKEN);
    } catch (error) {
        logger.error("❌ アプリケーションの起動に失敗しました:", error);
        process.exit(1);
    }
};

// Graceful shutdown
let isShuttingDown = false;
const shutdown = () => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    logger.info("🛑 Botをシャットダウン中...");

    client
        .stopFeatures()
        .then(() => client.destroy())
        .then(() => {
            db.close();
            logger.info("👋 オフラインになりました");
            process.exit(0);
        });
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

// 実行
main();
