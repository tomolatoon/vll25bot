import { expect, test } from "bun:test";
import { createShutdown } from "@core/shutdown";

test("手順を順に実行する", async () => {
    const order: string[] = [];
    const shutdown = createShutdown([
        { name: "機能", run: () => void order.push("機能") },
        { name: "Client", run: async () => void order.push("Client") },
        { name: "DB", run: () => void order.push("DB") },
    ]);
    expect(await shutdown()).toBe(true);
    expect(order).toEqual(["機能", "Client", "DB"]);
});

test("2回呼んでも1回しか実行しない", async () => {
    let count = 0;
    const shutdown = createShutdown([
        { name: "数える", run: () => void count++ },
    ]);
    const first = shutdown();
    const second = shutdown();
    expect(second).toBe(first);
    await first;
    await shutdown();
    expect(count).toBe(1);
});

test("途中で失敗しても残りを実行し、false を返す", async () => {
    const order: string[] = [];
    const shutdown = createShutdown([
        {
            name: "失敗",
            run: () => {
                throw new Error("停止に失敗");
            },
        },
        { name: "DB", run: () => void order.push("DB") },
    ]);
    expect(await shutdown()).toBe(false);
    expect(order).toEqual(["DB"]);
});
