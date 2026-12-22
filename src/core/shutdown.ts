/**
 * shutdown.ts - 終了処理の手順
 */
import { logger } from "@lib/logger";

export interface ShutdownStep {
    name: string;
    run(): void | Promise<void>;
}

/**
 * 終了処理を1回だけ実行する関数を返す
 * @postcondition 返した関数は、steps を順に実行して、すべて成功したかを返す。
 *   2回目以降の呼び出しは1回目と同じ Promise を返し、手順を繰り返さない。
 *   途中の手順が失敗しても、ログに残して残りの手順を実行する
 */
export function createShutdown(
    steps: readonly ShutdownStep[],
): () => Promise<boolean> {
    let running: Promise<boolean> | null = null;

    const runAll = async (): Promise<boolean> => {
        let succeeded = true;
        for (const step of steps) {
            try {
                await step.run();
                logger.info(`🛑 終了処理: ${step.name}`);
            } catch (error) {
                succeeded = false;
                logger.error(`❌ 終了処理に失敗: ${step.name}`, error);
            }
        }
        return succeeded;
    };

    return () => {
        running ??= runAll();
        return running;
    };
}
