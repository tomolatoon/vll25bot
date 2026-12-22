import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** 起動の失敗を待つ時間の上限 (ms) */
const STARTUP_TIMEOUT_MS = 30_000;

test(
    "DB を開けないときは、ログファイルに理由を残して終了コード1で終える",
    async () => {
        const cwd = mkdtempSync(join(tmpdir(), "vll25bot-startup-"));
        const proc = Bun.spawn(
            ["bun", join(import.meta.dir, "..", "src", "index.ts")],
            {
                cwd,
                env: {
                    ...process.env,
                    DISCORD_TOKEN: "test-token",
                    // フォルダは DB として開けない
                    DATABASE_PATH: cwd,
                },
                stdout: "pipe",
                stderr: "pipe",
            },
        );

        expect(await proc.exited).toBe(1);
        const [logFile] = readdirSync(join(cwd, "logs"));
        expect(logFile).toBeDefined();
        const log = readFileSync(join(cwd, "logs", logFile ?? ""), "utf-8");
        expect(log).toContain("データベースを開けませんでした");
    },
    STARTUP_TIMEOUT_MS,
);
