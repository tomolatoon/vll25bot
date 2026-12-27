# 第2段階（基盤）実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** DB を import で開かないようにし、機能を明示的に登録して、型検査と CI を整える。

**Architecture:** `index.ts` が `openDatabase(path)` で DB を開き、`createFeatures({ db })` に渡す。各機能はサービスを組み立て、コマンドとハンドラーに引数で渡す。シングルトン、フォルダの走査、`setup.ts` は廃止する。

**Tech Stack:** Bun、TypeScript 5（strict、`noUncheckedIndexedAccess`）、discord.js 14、bun:sqlite、Biome、GitHub Actions

**Spec:** `docs/superpowers/specs/2026-12-20-core-redesign-design.md`

## Global Constraints

- 依存を追加するのは `typescript`（開発依存、5系）だけにする。
- 既存の `reminders.db` をそのまま読み込める。行を失わない。
- 投稿済みの登録メッセージのボタン（`remind_edit:<id>`、`remind_copy_id:<id>`、`remind_reload:<id>`、`remind_cancel:<id>`）の customId を変えない。
- 表示する文、コメント、ログは日本語で書く。数値と文字列は定数にする。テンプレートでは `\n` ではなく実際に改行する。JSDoc に事前条件と事後条件を書く。
- ブランチは `refac/foundation` で、`fix/urgent-permissions` から作る。PR の向き先は `fix/urgent-permissions` とし、第1段階がマージされたら `develop` に向け直す。
- 各コミットの前に `bun run format`、`bun run lint`、`bun run typecheck`、`bun test` を実行する（Task 1 以降）。

## Review Focus

1. 古い形の `reminders.db`（`reply` の列なし、`version` の列なし、現在の形）を開いたとき: 行を保ったまま `user_version` が1になり、適用前のバックアップが1つできる（Task 3）。
2. マイグレーションの途中で失敗したとき: 変更がすべて戻り、例外で起動が止まる（Task 3）。
3. `bun run deploy` を実行したとき: `reminders.db` を作らず、開きもしない（Task 4）。
4. コマンド名か customId の接頭辞が重複したとき: 登録の時点で例外を投げる（Task 4）。
5. 起動中や終了中に SIGINT を2回受けたとき: 終了処理は1回だけ動き、機能を止めてから DB を閉じる（Task 5）。

---

### Task 1: 型検査と CI

**Files:**
- Modify: `package.json`、`bun.lock`、`tsconfig.json`、`.gitignore`、型エラーの出た `src/**`、`tests/**`
- Create: `.github/workflows/ci.yml`
- Delete: `pnpm-lock.yaml`

- [ ] **Step 1:** `bun add -d typescript@5` を実行する。`scripts` に `"typecheck": "tsc -p ."` を足し、`lint`、`lint-fix`、`format` の対象を `./src ./tests` にする。
- [ ] **Step 2:** `tsconfig.json` の `include` に `tests/**/*` を足し、`noUncheckedIndexedAccess` を有効にする。
- [ ] **Step 3:** `bun run typecheck` を実行する。Expected: 型エラーが出る。分割代入とガードで直し、非 null アサーション（`!`）は使わない。
- [ ] **Step 4:** `.gitignore` に `*.bak`、`reminders.db-wal`、`reminders.db-shm` を足し、`pnpm-lock.yaml` を削除する。
- [ ] **Step 5:** `ci.yml` を作る。`pull_request` と、`develop`・`main` への `push` で、`oven-sh/setup-bun@v2`、`bun install --frozen-lockfile`、`bunx biome ci ./src ./tests`、`bun run typecheck`、`bun test` を実行する。
- [ ] **Step 6:** 4つのコマンドがすべて通ることを確かめてコミットする。`chore: 型検査と CI を追加`

### Task 2: logger の移動

**Files:**
- Move: `src/utils/logger.ts` → `src/lib/logger.ts`
- Modify: `@utils/logger` を import するすべてのファイル、`tsconfig.json`（`@utils/*` を削除）

- [ ] **Step 1:** `git mv` で移し、import を `@lib/logger` に置き換える。`src/utils/` と `@utils/*` の別名を削除する。
- [ ] **Step 2:** `bun run typecheck` と `bun test` が通ることを確かめてコミットする。`refac: logger を lib に移動`

### Task 3: DB の接続とマイグレーション1

**Files:**
- Create: `src/db/migrations.ts`、`tests/db-migrations.test.ts`、`tests/reminder-repository.test.ts`、`tests/json-import.test.ts`
- Modify: `src/db/client.ts`、`src/db/repositories/reminder-repository.ts`、`src/config/env.ts`、`src/features/remind/services/migration.ts`、`src/features/remind/services/reminder-service.ts`、`src/features/remind/constants.ts`
- Delete: `src/constants.ts`

**Interfaces:**
- Produces:

```typescript
// db/migrations.ts
export interface Migration { version: number; description: string; up(db: Database): void }
export const MIGRATIONS: readonly Migration[];
/** 未適用のものを1件ずつトランザクションで適用し、適用した件数を返す。失敗したら戻して投げる */
export function applyMigrations(db: Database, migrations?: readonly Migration[], beforeApply?: (fromVersion: number) => void): number;
// db/client.ts
/** ファイル（または ":memory:"）を開き、マイグレーションを適用して返す */
export function openDatabase(path: string): Database;
// db/repositories/reminder-repository.ts
export class ReminderRepository {
    constructor(db: Database);
    create(data: ReminderData & { id?: string; createdAt?: number }): Reminder;
    findById(id: string): Reminder | null;
    findAll(filter?: FilterOptions): Reminder[];
    update(id: string, data: Partial<ReminderData>): Reminder | null; // version が合わなければ ConcurrencyError
    delete(id: string): void;
    deleteMany(filter: FilterOptions): void;
    transaction<T>(fn: () => T): T;
}
// features/remind/services/migration.ts
/** JSON の移行を1つのトランザクションで行う。登録済みの ID と過去の日時は飛ばす。失敗したら投げ、ファイルは残す */
export function importLegacyJson(repository: ReminderRepository, jsonPath: string, now: number): number;
```

- [ ] **Step 1: 失敗するテストを書く。**
  - `db-migrations.test.ts`
    - 新しい `:memory:` の DB で `user_version` が1になり、10列がそろう
    - `reply` の列がない表と `version` の列がない表に列が足され、行が残る
    - 現在の形の表は行も列も変わらない
    - 2件目で投げる偽のマイグレーションを渡すと、1件目も戻り `user_version` が0のまま投げる
    - 既存のファイルを開くと `<名前>.v0.bak` ができ、同名があれば時刻を付けた名前になる
    - 新しいファイルと最新のファイルではバックアップを作らない
  - `reminder-repository.test.ts`
    - 作成、取得、更新、削除
    - 古い `version` での更新が `ConcurrencyError` になる
    - `transaction` の中で投げると、その中の更新が戻る
  - `json-import.test.ts`
    - 未来の項目だけを取り込む
    - 登録済みの ID を飛ばす
    - 途中で失敗したら DB が変わらず、ファイルの名前も変わらない
- [ ] **Step 2:** `bun test tests/db-migrations.test.ts tests/reminder-repository.test.ts tests/json-import.test.ts` を実行する。Expected: FAIL
- [ ] **Step 3:** 上の Interfaces どおりに実装する。
  - `user_version` の更新は各マイグレーションと同じトランザクションで行う。
  - バックアップは、開く前からファイルがあり、未適用のマイグレーションがあるときだけ `VACUUM INTO` で作る。
  - `env.ts` に `DATABASE_PATH`（既定値 `reminders.db`）を足し、`DATABASE_URL` を削除する。
  - `ReminderService` は `ReminderRepository` をコンストラクタで受け取る（シングルトンの廃止は Task 4）。
- [ ] **Step 4:** すべてのテストが通ることを確かめてコミットする。`refac: DB の接続とマイグレーションを明示的に`

### Task 4: 機能の明示的な登録

**Files:**
- Create: `src/features/index.ts`、`src/features/misc/index.ts`、`src/features/remind/index.ts`、`tests/feature-registry.test.ts`
- Modify: `src/core/{types,registry,client}.ts`、`src/deploy-commands.ts`、`src/features/remind/{commands,subcommands,handlers}/*.ts`、`src/features/remind/utils/validation.ts`、`src/features/remind/services/{reminder-service,renderer}.ts`、既存のテスト
- Delete: `src/core/loader.ts`、`src/features/*/setup.ts`、`tests/command-loading.test.ts`

**Interfaces:**
- Consumes: `openDatabase`、`ReminderRepository`、`importLegacyJson`（Task 3）
- Produces:

```typescript
// core/types.ts
export type InteractionHandler = ButtonHandler | SelectMenuHandler | ModalHandler;
export interface Feature {
    name: string;
    commands: Command[];
    handlers: InteractionHandler[];
    start?(client: Client<true>): void | Promise<void>;
    stop?(): void | Promise<void>;
}
// core/registry.ts
registerFeature(feature: Feature): void; // コマンド名、同じ種類の接頭辞が重複したら投げる
// features/index.ts
export interface FeatureDeps { db: Database; legacyJsonPath?: string }
export function createFeatures(deps: FeatureDeps): Feature[];
// features/remind/index.ts
export interface RemindDeps { reminderService: ReminderService }
export function createRemindFeature(deps: FeatureDeps): Feature;
```

- [ ] **Step 1: 失敗するテストを書く（`feature-registry.test.ts`）。**
  - `createFeatures({ db: openDatabase(":memory:") })` のコマンド名をソートすると `["fetch","kanwa","omikuji","ping","remind"]`
  - 同じコマンド名の機能を2つ登録すると投げる
  - 同じ種類で同じ接頭辞のハンドラーを2つ登録すると投げる。種類が違えば投げない
  - 作業フォルダに `reminders.db` ができない
- [ ] **Step 2:** `bun test tests/feature-registry.test.ts` を実行する。Expected: FAIL
- [ ] **Step 3:** remind のコマンド、サブコマンド、ハンドラーを `create…(deps: RemindDeps)` を返す形にする。`validation.ts` と `renderer.ts` の関数はサービスを引数で受け取る。`ReminderService` の `getInstance` と `setClient` をやめ、`start(client)` と `stop()` にする。
- [ ] **Step 4:** `CustomClient` は `Feature[]` を受け取って登録し、`clientReady` で各機能の `start` を順に呼ぶ。`loader.ts`、`setup.ts` を削除し、`deploy-commands.ts` は `:memory:` の DB で `createFeatures` を呼ぶ。
- [ ] **Step 5:** 既存のテストをシングルトンに頼らない形に直し、`bun test` がすべて通ることを確かめてコミットする。`refac: 機能を明示的に登録`

### Task 5: 起動と終了処理、ドキュメント

**Files:**
- Create: `src/core/shutdown.ts`、`tests/shutdown.test.ts`
- Modify: `src/index.ts`、`src/core/client.ts`、`docs/development/structure.md`、`CLAUDE.md`、`.agent/rules/*.md`、`.github/copilot-instructions.md`（構成の記述がある所）

**Interfaces:**

```typescript
// core/shutdown.ts
/** steps を順に1回だけ実行する関数を返す。途中で失敗しても残りを実行し、最後に失敗があったかを返す */
export function createShutdown(steps: readonly { name: string; run(): void | Promise<void> }[]): () => Promise<boolean>;
```

- [ ] **Step 1: 失敗するテストを書く（`shutdown.test.ts`）。**
  - 手順を順に実行する
  - 2回呼んでも1回しか実行しない（2回目は1回目と同じ Promise を返す）
  - 途中で失敗しても残りを実行し、false を返す
- [ ] **Step 2:** `bun test tests/shutdown.test.ts` を実行する。Expected: FAIL
- [ ] **Step 3:** `index.ts` で、環境変数、`openDatabase(env.DATABASE_PATH)`、`createFeatures`、`CustomClient`、ログインの順に組み立てる。終了は「機能の停止（逆順）」「Client の破棄」「DB を閉じる」の順に行う。起動に失敗したら DB を閉じて終了コード1で終える。
- [ ] **Step 4:** ドキュメントの構成と規約を直す。`subcommands/`、`index.ts` での明示的な登録、`setup.ts` と `loader.ts` の廃止、`@lib/logger`、`DATABASE_PATH` を反映する。
- [ ] **Step 5:** すべて通ることを確かめてコミットする。`refac: 起動と終了の手順を整理`

---

### Task 6: 手動の確認（依頼者が行う）

- 本番の `reminders.db` の複製を使って起動し、リマインダーが残っていて `reminders.db.v0.bak` ができることを確かめる。
- `bun run deploy --guild` のあと、作業フォルダの `reminders.db` の更新日時が変わっていないことを確かめる。
- Ctrl+C で止めたとき、ログに終了の手順が出て、終了コードが0であることを確かめる。
