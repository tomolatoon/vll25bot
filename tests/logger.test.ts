import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** 書き終わる前に終了する状況を確実に作るための行数 */
const LINE_COUNT = 300;

test("記録した直後に終了しても、すべての行が順番どおりにファイルに残る", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "vll25bot-logger-"));
    const loggerPath = join(import.meta.dir, "..", "src", "lib", "logger.ts");
    const script = `
        const { logger } = await import(${JSON.stringify(loggerPath)});
        for (let i = 0; i < ${LINE_COUNT}; i++) logger.error("行" + i + "。");
        process.exit(1);
    `;
    const proc = Bun.spawn(["bun", "-e", script], {
        cwd,
        env: { ...process.env, DISCORD_TOKEN: "test-token" },
        stdout: "ignore",
        stderr: "ignore",
    });
    expect(await proc.exited).toBe(1);

    const [logFile = ""] = readdirSync(join(cwd, "logs"));
    const log = readFileSync(join(cwd, "logs", logFile), "utf-8");
    const written = [...log.matchAll(/行(\d+)。/g)].map((m) => Number(m[1]));
    expect(written).toEqual([...Array(LINE_COUNT).keys()]);
});
