import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Loader } from "@core/loader";
import { Registry } from "@core/registry";

const FEATURES_PATH = join(import.meta.dir, "..", "src", "features");
const BROKEN_MODULE = 'throw new Error("読み込み失敗");';

/** 指定した相対パスに壊れたモジュールを置いた機能フォルダを作る */
function createBrokenFeatures(relativePath: string): string {
    const root = mkdtempSync(join(tmpdir(), "vll25bot-features-"));
    const filePath = join(root, "broken", relativePath);
    mkdirSync(join(filePath, ".."), { recursive: true });
    writeFileSync(filePath, BROKEN_MODULE);
    return root;
}

describe("コマンドの読み込み", () => {
    test("登録対象のコマンドは5つだけである", async () => {
        const registry = new Registry();
        await new Loader(registry).loadFeatures(FEATURES_PATH);
        expect([...registry.commands.keys()].sort()).toEqual([
            "fetch",
            "kanwa",
            "omikuji",
            "ping",
            "remind",
        ]);
    });

    test("コマンドの読み込みに失敗したら例外を投げる", async () => {
        const root = createBrokenFeatures(join("commands", "bad.ts"));
        await expect(
            new Loader(new Registry()).loadFeatures(root),
        ).rejects.toThrow("読み込み失敗");
    });

    test("setup の読み込みに失敗したら例外を投げる", async () => {
        const root = createBrokenFeatures("setup.ts");
        await expect(
            new Loader(new Registry()).loadFeatures(root),
        ).rejects.toThrow("読み込み失敗");
    });
});
