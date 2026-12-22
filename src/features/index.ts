/**
 * index.ts - 機能の一覧
 *
 * Bot が登録する機能はここに並べたものだけ。フォルダの走査はしない。
 */
import type { Database } from "bun:sqlite";
import type { Feature } from "@core/types";
import { createMiscFeature } from "./misc";
import { createRemindFeature } from "./remind";

export interface FeatureDeps {
    /** マイグレーション済みの DB。deploy では ":memory:" を渡す */
    db: Database;
    /** 起動時に取り込む旧形式の JSON のパス。省略時は作業フォルダの reminders.json */
    legacyJsonPath?: string;
}

/**
 * すべての機能を組み立てる
 * @postcondition DB は deps.db だけを使い、ほかに開かない
 */
export function createFeatures(deps: FeatureDeps): Feature[] {
    return [createMiscFeature(), createRemindFeature(deps)];
}
