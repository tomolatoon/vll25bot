import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { Registry } from "@core/registry";
import type { ButtonHandler, Feature, ModalHandler } from "@core/types";
import { openDatabase } from "@db/client";
import { createFeatures } from "@features/index";

const noop = async () => {};

function featureWith(overrides: Partial<Feature>): Feature {
    return { name: "test", commands: [], handlers: [], ...overrides };
}

const button = (idPrefix: string): ButtonHandler => ({
    idPrefix,
    type: "BUTTON",
    execute: noop,
});
const modal = (idPrefix: string): ModalHandler => ({
    idPrefix,
    type: "MODAL",
    execute: noop,
});

describe("機能の登録", () => {
    test("登録するコマンドは5つだけである", () => {
        const features = createFeatures({ db: openDatabase(":memory:") });
        const names = features.flatMap((f) =>
            f.commands.map((c) => c.data.name),
        );
        expect(names.sort()).toEqual([
            "fetch",
            "kanwa",
            "omikuji",
            "ping",
            "remind",
        ]);
    });

    test("機能を組み立てても作業フォルダに DB を作らない", () => {
        createFeatures({ db: openDatabase(":memory:") });
        expect(existsSync(join(process.cwd(), "reminders.db"))).toBe(false);
    });

    test("同じ名前のコマンドを登録すると例外を投げる", () => {
        const [misc] = createFeatures({ db: openDatabase(":memory:") });
        const registry = new Registry();
        const commands = misc?.commands ?? [];
        registry.registerFeature(featureWith({ commands }));
        expect(() =>
            registry.registerFeature(featureWith({ name: "dup", commands })),
        ).toThrow();
    });

    test("同じ種類で同じ接頭辞のハンドラーを登録すると例外を投げる", () => {
        const registry = new Registry();
        registry.registerFeature(featureWith({ handlers: [button("same")] }));
        expect(() =>
            registry.registerFeature(
                featureWith({ name: "dup", handlers: [button("same")] }),
            ),
        ).toThrow();
    });

    test("種類が違えば同じ接頭辞でも登録できる", () => {
        const registry = new Registry();
        registry.registerFeature(
            featureWith({ handlers: [button("same"), modal("same")] }),
        );
        expect(registry.resolveModalHandler("same:x:y")?.args).toEqual([
            "x",
            "y",
        ]);
    });

    test("接頭辞が完全に一致するハンドラーだけを選ぶ", () => {
        const registry = new Registry();
        registry.registerFeature(
            featureWith({ handlers: [button("remind_edit")] }),
        );
        expect(registry.resolveButtonHandler("remind_edit:1")).not.toBeNull();
        expect(registry.resolveButtonHandler("remind_edit_x:1")).toBeNull();
    });
});
