# 第6段階（日時とドキュメント）実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 存在しない日時を受け付けないようにし、サーバーのタイムゾーンにかかわらず日本時間で解釈と表示をする。あわせて規約の記載を1か所にまとめる。

**Architecture:** パーサコンビネータの構成は残し、解析と日時の決定を分ける。解析は「年月日の一部と時刻」か「現在からの経過時間」を返し、決定する関数が範囲と実在を確かめて未来の日時を選ぶ。規約の本文は `docs/development/rules.md` だけに置く。

**Tech Stack:** Bun、TypeScript 5（strict）

**Spec:** `docs/superpowers/specs/2026-12-20-core-redesign-design.md`（「日時」と「進め方」の6）

## Global Constraints

- 依存を追加しない。DB のスキーマを変えない。
- 日本時間は UTC+9 で計算し、サーバーのタイムゾーンに依存しない。文字で日時を表示するときは `Asia/Tokyo` を指定する。
- 結果は日時か、`syntax`、`out_of_range`、`past` のいずれかの理由とする。
- 日付だけの絶対指定（`2027/1/15`）は受け付けない。
- 週は月曜日から始まるものとする。
- 今まで受け付けていた書き方と、その解釈を変えない（存在しない日時を除く）。
- 表示する文、コメント、ログは日本語で書く。JSDoc に事前条件と事後条件を書く。
- ブランチは `feat/datetime-parser` で、`feat/reminder-list` から作る。PR の向き先は `feat/reminder-list` とする。

## Review Focus

1. サーバーのタイムゾーンが UTC で、日本では日付が変わっているとき（日本時間の0時から9時）: `明日` や曜日を日本の日付から数える（Task 1）。
2. `99999999年後` のように極端に大きい数を指定したとき: 例外にせず `out_of_range` とする（Task 1）。
3. `2/30 10:00` のように、どの年にも存在しない日を指定したとき: 探し続けずに `out_of_range` とする（Task 1）。
4. 12月31日に `31日 10:00` や `1/1 10:00` を指定したとき: 年をまたいで正しく繰り越す（Task 1）。
5. 編集モーダルに存在しない日時を入力したとき: 「形式が違う」ではなく、存在しない日時であることを伝える（Task 1）。

---

### Task 1: 日時の解析と表示

**Files:**
- Create: `src/lib/format-date.ts`
- Modify: `src/lib/parser/date-parser.ts`、`src/lib/parser/combinator.ts`、`src/lib/parser/EBNF.txt`、`src/lib/logger.ts`、`src/features/remind/`（`subcommands/add.ts`、`utils/validation.ts`、`components/failures.ts`、`components/actions.ts`、`components/embeds.ts`、`services/reminder-service.ts`）、`src/scripts/check_db.ts`
- Test: `tests/date-parser.test.ts`、`tests/format-date.test.ts`、`tests/reminder-inputs.test.ts`

**Interfaces（Produces）:**

```typescript
export type DateTimeFailure = "syntax" | "out_of_range" | "past";
export type DateTimeResult = { ok: true; date: Date } | { ok: false; reason: DateTimeFailure };
export function parseFutureDateTime(input: string, now: Date): DateTimeResult;

export function formatDateTime(at: Date | number): string; // lib/format-date.ts
export function describeDateTimeFailure(reason: DateTimeFailure): string; // components/failures.ts
```

- [ ] **Step 1:** `UTC`、`Asia/Tokyo`、`America/New_York` のそれぞれで同じ結果になることを、入力と期待する日時の表で確かめるテストを書く。Review Focus の5件と、`9時`、`9時30分`、`来週月曜 10:00`、1月31日の1か月後、`31日 10:00` の繰り越し、`2/29 10:00` を含める。
- [ ] **Step 2:** `bun test` で失敗を確かめ、実装する。
- [ ] **Step 3:** 検査してコミットする。`fix: 日時を日本時間で解釈し、存在しない日時を断る`

### Task 2: 使われていないコードの削除

**Files:**
- Modify: `src/db/errors.ts`、`src/db/types.ts`、`src/db/repositories/reminder-repository.ts`、`src/features/remind/constants.ts`、`components/embeds.ts`、`docs/development/database.md`

- [ ] **Step 1:** `buildAddResponseEmbed`、`buildErrorEmbed`、`NotFoundError`、`ValidationError`、`REMIND_COLOR_WARN`、`deleteMany`、`FilterOptions` を削除し、検査してコミットする。`chore: 使われていないコードを削除`

### Task 3: 規約を1か所にまとめる

**Files:**
- Modify: `docs/development/rules.md`、`CLAUDE.md`、`.agent/rules/*.md`、`.github/copilot-instructions.md`、`docs/features/remind.md`

- [ ] **Step 1:** 3か所の規約を突き合わせ、すべての項目を `docs/development/rules.md` に移す。ほかの3か所には概要、作業の手順、規約への参照だけを残す。
- [ ] **Step 2:** `docs/features/remind.md` に日時の書き方を書き、コミットする。`docs: 規約を rules.md にまとめ、日時の書き方を更新`
