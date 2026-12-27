# 第4段階（操作の統一）実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** リマインダーの操作の結果を1つの型にそろえ、編集モーダルを開いている間に変わったリマインダーを上書きしないようにする。

**Architecture:** `ReminderService` の操作は `Actor` を受け取り、`Result<Reminder>` を返す。想定外の失敗は例外のまま `core/client.ts` に届き、そこで記録して利用者に知らせる。編集モーダルの customId に `version` を入れ、送信時に照合する。

**Tech Stack:** Bun、TypeScript 5（strict）、discord.js 14.25、bun:sqlite

**Spec:** `docs/superpowers/specs/2026-12-20-core-redesign-design.md`（「リマインダーの操作」の節）

## Global Constraints

- 依存を追加しない。DB のスキーマを変えない。
- 登録メッセージのボタン（`remind_edit:<id>`、`remind_copy_id:<id>`、`remind_reload:<id>`、`remind_cancel:<id>`）の customId を変えない。
- 編集モーダルの customId は `remind_edit_modal:<id>:<version>` とする。`version` のない古いモーダルには、開き直すように返答する。
- `/remind modify` は `version` を照合しない。
- `reminder-service.ts` は `discord.js` を import しない。状態の確認と DB の更新の間に `await` を挟まない。
- 理由から日本語の文への変換は `components/` に置く。
- 一覧の customId、SQL でのページ分割、該当するハンドラーがないときの返答は第5段階で行う。
- 表示する文、コメント、ログは日本語で書く。JSDoc に事前条件と事後条件を書く。
- ブランチは `refac/reminder-operations` で、`feat/reminder-delivery` から作る。PR の向き先は `feat/reminder-delivery` とする。

## Review Focus

1. モーダルを開いている間に、同じリマインダーが別の画面で編集されたとき: `conflict` で断り、先の編集を残す（Task 1）。
2. モーダルを開いている間に送信に失敗して再送待ちになったとき: 内容は変わっていないので `conflict` にせず、編集を受け付ける（Task 1）。
3. 更新前の Bot で開いたモーダルを、更新後に送信したとき: 何も変えず、開き直すように返答する（Task 1）。
4. 応答を保留したあとに DB のエラーが起きたとき: 「考え中」のまま残さず、本人にエラーを知らせる（Task 2）。
5. `/kanwa` が応答を消したあとに送信に失敗したとき: 本人にエラーを知らせる（Task 2）。

---

### Task 1: 操作の結果をそろえ、`version` を照合する

**Files:**
- Modify: `src/features/remind/types.ts`、`services/reminder-service.ts`、`components/modals.ts`、`utils/validation.ts`、`handlers/`、`subcommands/`
- Create: `src/features/remind/components/failures.ts`
- Test: `tests/reminder-service.test.ts`、`tests/reminder-inputs.test.ts`、`tests/reminder-buttons.test.ts`

**Interfaces（Produces）:**

```typescript
// types.ts
export type Actor = { userId: string; guildId: string };
export type RemindFailure = "not_found" | "not_owner" | "wrong_guild" | "sending"
    | "conflict" | "past_datetime" | "datetime_required" | "message_too_long";
export type Result<T> = { ok: true; value: T } | { ok: false; reason: RemindFailure };

// ReminderService
create(input: { actor: Actor; channelId: string; message: string; remindAt: number }): Result<Reminder>;
attachReply(reminder: Reminder, replyMessageId: string, replyChannelId: string): Promise<void>;
get(actor: Actor, id: string): Result<Reminder>;          // 別のサーバーなら wrong_guild
getEditable(actor: Actor, id: string): Result<Reminder>;  // 登録者以外なら not_owner、送信中なら sending
edit(actor: Actor, id: string, changes: ReminderChanges, expectedVersion?: number): Promise<Result<Reminder>>;
cancel(actor: Actor, id: string): Promise<Result<Reminder>>;

// components/failures.ts
export function describeFailure(reason: RemindFailure): string;
```

- [ ] **Step 1:** テストを書く。`edit` に古い `version` を渡すと `conflict` で行が変わらない。`markRetry` のあとでも、開いた時点の `version` で編集できる。`create` は過去の日時と2001文字の本文を断る。DB のエラーは例外のまま上がる。モーダルは customId の `version` を使い、`version` がなければ行を変えずに開き直すように返答する。
- [ ] **Step 2:** `bun test` で失敗を確かめる。
- [ ] **Step 3:** 実装する。`validateReminderForUpdate` は `getEditable` に置き換えて削除する。Repository が `ConcurrencyError` を投げたときも `conflict` にする。
- [ ] **Step 4:** format、lint、型検査、テストを実行し、コミットする。`refac: リマインダーの操作の結果をそろえ、編集の競合を検出する`

### Task 2: エラー処理を1か所にまとめる

**Files:**
- Modify: `src/core/client.ts`、`src/features/misc/commands/*.ts`、`src/features/remind/subcommands/*.ts`、`handlers/modal-edit.ts`
- Test: `tests/interaction-errors.test.ts`

- [ ] **Step 1:** テストを書く。応答の前に失敗したら `reply`、保留したあとなら `followUp` で、どちらも本人だけに「❌ エラーが発生しました。」と返す。`/kanwa` が応答を消したあとに送信に失敗したときと、`/remind add` で登録に失敗したときも同じになる。
- [ ] **Step 2:** `bun test` で失敗を確かめる。
- [ ] **Step 3:** 各コマンドの同じ形の `try-catch` を削除する。ログにはコマンド名か customId を残す。
- [ ] **Step 4:** format、lint、型検査、テストを実行し、コミットする。`refac: コマンドのエラー処理を client に集める`

### Task 3: ドキュメント

**Files:**
- Modify: `CLAUDE.md`、`.agent/rules/coding-rules.md`、`docs/development/rules.md`、`docs/development/transaction-and-locking.md`、`docs/development/database.md`、`docs/features/remind.md`

- [ ] **Step 1:** 所有者の確認、エラー処理、競合の検出の説明を実装に合わせ、コミットする。`docs: 操作の結果と競合の検出の説明を更新`
