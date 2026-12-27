# 第3段階（配信）実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 送信に失敗したリマインダーを再送し、届けられなかったことを登録者に知らせる。遅延と二重送信をなくす。

**Architecture:** 配信の状態を DB の `status` 列だけに持たせる。`ReminderScheduler` は1本のタイマーで期限を監視し、`UPDATE ... RETURNING` で行を `sending` に変えてから送る。送信と表示の更新は `Notifier` インターフェースを通すので、テストでは偽の `Notifier` と時計を渡す。

**Tech Stack:** Bun、TypeScript 5（strict）、discord.js 14.25、bun:sqlite

**Spec:** `docs/superpowers/specs/2026-12-20-core-redesign-design.md`（「DB」「配信」「テスト」の節）

## Global Constraints

- 依存を追加しない。
- 既存の `reminders.db` をそのまま読み込める。行を失わない。
- 投稿済みの登録メッセージのボタンの customId を変えない。
- `reminder-service.ts` と `scheduler.ts` は `discord.js` を import しない。
- 再送の間隔は30秒、1分、5分、15分、60分。5回再送しても失敗したら `failed` にする。
- `permanent` にする Discord のエラーコードは 10003、50001、50013、50035。それ以外の API エラーと通信エラーは `retryable`。
- タイマーの上限は60秒。終了処理で送信を待つのは最大10秒。`nonce` は ID からハイフンを除いた先頭25文字で、`enforceNonce` を有効にする。
- 表示する文、コメント、ログは日本語で書く。数値と文字列は定数にする。JSDoc に事前条件と事後条件を書く。
- 結果型の統一と `version` の照合は第4段階で行う。この段階では `cancel()` がすでに使っている `{ success, reason }` の形に `update()` を合わせるだけにする。
- ブランチは `feat/reminder-delivery` で、`refac/foundation` から作る。PR の向き先は `refac/foundation` とし、第2段階がマージされたら向け直す。
- 各コミットの前に `bun run format`、`bun run lint`、`bun run typecheck`、`bun test` を実行する。

## Review Focus

1. 登録の直後、登録メッセージの場所を保存する前に送信が終わるか失敗したとき: 登録メッセージの表示が「登録しました」のまま残らない（Task 4）。
2. 送信中に編集か解除をしたとき: 理由を添えて断り、行は変わらない（Task 4）。
3. DB のエラーで期限の来た行を取得できないとき: 間を置かずに繰り返さず、60秒後にやり直す（Task 3）。
4. 送信が終わらないまま Bot を止めたとき: 10秒で待つのをやめて終了し、次の起動で送り直す（Task 3）。
5. 送信に失敗したリマインダーの登録メッセージで「更新」を押したとき: 失敗の表示を保つ（Task 4）。

---

### Task 1: 配信の状態を DB に持たせる

**Files:**
- Modify: `src/db/migrations.ts`、`src/db/types.ts`、`src/db/repositories/reminder-repository.ts`
- Create: `tests/helpers/reminder.ts`
- Test: `tests/db-migrations.test.ts`、`tests/reminder-repository.test.ts`

**Interfaces（Produces）:**

```typescript
// db/types.ts
export type ReminderStatus = "pending" | "sending" | "failed";
// Reminder に status, attempts: number, nextAttemptAt: number | null, lastError: string | null を足す
// ReminderData は id, createdAt と上の4項目を除いたもの

// ReminderRepository
nextDueAt(): number | null;                 // pending の最も早い期限。COALESCE(nextAttemptAt, remindAt)
claimDue(now: number): Reminder[];          // 期限が now 以前の pending を sending に変えて返す
releaseSending(): number;                   // sending をすべて pending に戻し、件数を返す
markRetry(id: string, nextAttemptAt: number, error: string): void;  // pending、attempts を1増やす
markFailed(id: string, error: string): Reminder | null;             // failed、attempts を1増やす
attachReply(id: string, replyMessageId: string, replyChannelId: string): Reminder | null; // version は変えない
// update() は remindAt を渡されたとき、status、attempts、nextAttemptAt、lastError を初期値に戻す

// tests/helpers/reminder.ts
export function reminderOf(overrides?: Partial<Reminder>): Reminder;
```

- [ ] **Step 1: 失敗するテストを書く。**
  - マイグレーション: 新しい DB と古い3つの形で、列に `status`、`attempts`、`nextAttemptAt`、`lastError` が加わり、`user_version` が2になる。残った行は `status: "pending"`、`attempts: 0`、`nextAttemptAt: null`、`lastError: null`
  - マイグレーション1まで適用したファイルを開くと、`<path>.v1.bak` ができる
  - `nextDueAt`: `nextAttemptAt` があれば `remindAt` より優先し、`sending` と `failed` は数えない。対象がなければ null
  - `claimDue`: 期限ちょうどの行を含み、返した行は `status: "sending"`。続けて呼ぶと空の配列を返す
  - `releaseSending`: `sending` だけを `pending` に戻し、`failed` は変えない
  - `markRetry` と `markFailed`: `attempts`、`nextAttemptAt`、`lastError` を保存する
  - `attachReply`: `version` を変えない。行がなければ null
  - `update`: `failed` の行に `remindAt` を渡すと初期値に戻り、`message` だけなら `failed` のまま
- [ ] **Step 2:** `bun test tests/db-migrations.test.ts tests/reminder-repository.test.ts` を実行する。Expected: FAIL
- [ ] **Step 3:** 実装する。`claimDue` は1つの `UPDATE reminders SET status = 'sending' WHERE status = 'pending' AND COALESCE(nextAttemptAt, remindAt) <= ? RETURNING *` で行う。
- [ ] **Step 4:** すべて通ることを確かめてコミットする。`feat: 配信の状態を DB に保存`

### Task 2: Discord への送信と表示の更新

**Files:**
- Create: `src/features/remind/services/notifier.ts`
- Modify: `src/features/remind/types.ts`、`src/features/remind/components/embeds.ts`、`src/features/remind/constants.ts`
- Test: `tests/notifier.test.ts`

**Interfaces（Produces）:**

```typescript
// types.ts
export type SendResult =
    | { kind: "sent" }
    | { kind: "retryable"; error: string }
    | { kind: "permanent"; error: string };

/** どのメソッドも例外を投げない。表示の更新に失敗したら警告をログに残す */
export interface Notifier {
    send(reminder: Reminder): Promise<SendResult>;
    showRegistered(reminder: Reminder): Promise<void>;
    showSent(reminder: Reminder): Promise<void>;
    showFailed(reminder: Reminder): Promise<void>;
    showCancelled(reminder: Reminder): Promise<void>;
}

// services/notifier.ts
export class DiscordNotifier implements Notifier {
    connect(client: Client): void;   // 呼ぶ前の send は retryable を返す
}

// components/embeds.ts
export function buildFailedReminderEmbed(reminder: Reminder): EmbedBuilder;
```

- [ ] **Step 1: 失敗するテストを書く。**
  - 送信の引数が `content`、`allowedMentions: { parse: ["users", "roles", "everyone"] }`、`nonce`（ハイフンを除いた先頭25文字）、`enforceNonce: true` になる
  - コード 10003、50001、50013、50035 は `permanent`、それ以外の `DiscordAPIError` と普通の `Error` は `retryable`
  - チャンネルが null か、送信できない種類なら `permanent`
  - `connect` の前の `send` は `retryable`
  - `showFailed` は失敗の理由を含む Embed と、編集と解除のボタンでメッセージを書き換える
  - 表示の更新で API エラーが起きても例外を投げない。登録メッセージの場所がなければ何もしない
- [ ] **Step 2:** `bun test tests/notifier.test.ts` を実行する。Expected: FAIL
- [ ] **Step 3:** 実装する。`error` は利用者に見せる日本語の文にし、元のエラーはログに残す。`tests/mention-settings.test.ts` の送信のテストは `notifier.test.ts` に移す。
- [ ] **Step 4:** すべて通ることを確かめてコミットする。`feat: 送信の結果を分類する Notifier を追加`

### Task 3: スケジューラ

**Files:**
- Create: `src/features/remind/services/scheduler.ts`、`tests/helpers/fake-clock.ts`
- Modify: `src/features/remind/constants.ts`
- Test: `tests/scheduler.test.ts`

**Interfaces（Consumes: Task 1 の Repository、Task 2 の Notifier。Produces）:**

```typescript
export interface Clock {
    now(): number;
    setTimeout(callback: () => void, delayMs: number): unknown;
    clearTimeout(handle: unknown): void;
}

export class ReminderScheduler {
    constructor(repository: ReminderRepository, notifier: Notifier, clock?: Clock);
    start(): void;          // sending の行を pending に戻して監視を始める
    wake(): void;           // 期限を調べ直す。開始前と停止後は何もしない
    stop(): Promise<void>;  // 新しい取得を止め、送信中のものを最大10秒待つ
}
```

- [ ] **Step 1: 失敗するテストを書く（偽の時計と偽の Notifier を使い、実時間を待たない）。**
  - 3秒後の予定を登録して `wake()` すると、3秒後に送る。送信後は行がなく、`showSent` が呼ばれる
  - 送信が終わらないうちに60秒の確認が走っても、送信は1回だけ
  - `retryable` が続くと、30秒、1分、5分、15分、60分の間隔で再送し、6回目の失敗で `failed` になり `showFailed` が呼ばれる
  - `permanent` なら1回で `failed` になる
  - `send` が例外を投げても `retryable` として扱う
  - `start()` は残っていた `sending` の行を送り直す。期限が過ぎた行もすぐに送る
  - 期限が60秒より先なら、60秒ごとに確認し直す
  - `claimDue` が例外を投げたら60秒後にやり直す
  - `stop()` のあとは送らない。送信中のものが終われば解決し、終わらなければ10秒で解決する
  - 送信中に保存された登録メッセージの場所が `showSent` に渡る
- [ ] **Step 2:** `bun test tests/scheduler.test.ts` を実行する。Expected: FAIL
- [ ] **Step 3:** 実装する。送信に成功したら行を読み直してから削除し、読み直した内容を `showSent` に渡す。
- [ ] **Step 4:** すべて通ることを確かめてコミットする。`feat: 再送と二重送信の防止を行うスケジューラを追加`

### Task 4: 操作と表示をつなぐ

**Files:**
- Modify: `src/features/remind/services/reminder-service.ts`、`src/features/remind/index.ts`、`src/features/remind/utils/validation.ts`、`src/features/remind/components/{embeds,actions}.ts`、`src/features/remind/constants.ts`、`src/features/remind/subcommands/{add,modify,cancel}.ts`、`src/features/remind/handlers/{action-cancel,action-reload,list-cancel,modal-edit}.ts`
- Test: `tests/reminder-service.test.ts`、`tests/reminder-components.test.ts`、`tests/reminder-visibility.test.ts`

**Interfaces（Consumes: Task 1〜3。Produces）:**

```typescript
export type ReminderFailure =
    | "not_found" | "not_owner" | "wrong_guild"
    | "sending" | "past_datetime" | "datetime_required";
export type ReminderResult =
    | { success: true; reminder: Reminder }
    | { success: false; reason: ReminderFailure };

export class ReminderService {
    constructor(repository: ReminderRepository, notifier: Notifier, scheduler: Pick<ReminderScheduler, "wake">);
    update(id: string, updates: Partial<ReminderData>): Promise<ReminderResult>;  // 表示も更新する
    cancel(id: string, userId: string, guildId?: string): Promise<ReminderResult>; // 表示も更新する
    attachReply(reminder: Reminder, replyMessageId: string, replyChannelId: string): Promise<void>;
}
// delete、updateOriginalMessageAsEdited、start、stop は廃止する

// utils/validation.ts
export function describeFailure(reason: ReminderFailure): string;
```

- [ ] **Step 1: 失敗するテストを書く。**
  - `create`、`update`、`cancel` のあとに `wake()` が呼ばれる
  - `sending` の行の `update` と `cancel` は `sending` を返し、行を変えない
  - `failed` の行を日時なしで更新すると `datetime_required`、日時を渡すと `pending` に戻る
  - 過去の日時は `past_datetime`
  - `update` は `showRegistered`、`cancel` は `showCancelled` を呼ぶ
  - `attachReply`: 行がすでになければ `showSent`、`failed` なら `showFailed` を、登録メッセージの場所を入れて呼ぶ。`pending` なら表示を変えない
  - 更新ボタン: `failed` なら失敗の Embed を表示する
  - 一覧と選択メニューと詳細で、`failed` の行に送信に失敗したことを表示する
- [ ] **Step 2:** `bun test tests/reminder-service.test.ts tests/reminder-components.test.ts tests/reminder-visibility.test.ts` を実行する。Expected: FAIL
- [ ] **Step 3:** 実装する。状態の確認と DB の更新の間に `await` を挟まない。`action-cancel` は先に `deferUpdate` し、断るときは本人だけに `followUp` で返す。`list-cancel` も `cancel()` を使う。`createRemindFeature` の `start` は JSON の取り込み、`notifier.connect(client)`、`scheduler.start()` の順に行い、`stop` は `scheduler.stop()` を返す。使わなくなった定数を削除する。
- [ ] **Step 4:** すべて通ることを確かめてコミットする。`fix: 送信に失敗したリマインダーを残して再送する`

### Task 5: ドキュメント

**Files:**
- Modify: `docs/features/remind.md`、`docs/development/{database,structure}.md`

- [ ] **Step 1:** `remind.md` に、再送の間隔、失敗したときの表示、日時を指定して編集すれば再送できること、停止中に期限が過ぎたものは起動時に送ること、まれに二重に届くことを書く。
- [ ] **Step 2:** `database.md` に、マイグレーション2の列、状態の遷移、前のバージョンに戻すときに `failed` の行を削除することを書く。`structure.md` の `services/` に `scheduler.ts` と `notifier.ts` を加える。
- [ ] **Step 3:** コミットする。`docs: 配信の仕組みと失敗時の表示を追記`

### Task 6: 手動の確認（利用者が行う）

- [ ] 開発用サーバーで、3秒後の予定が時間どおりに1回だけ届く。
- [ ] 送信先のチャンネルを削除してから期限を迎えると、登録メッセージに失敗の理由が表示され、日時を指定して編集できる。
- [ ] Bot を止めている間に期限が過ぎたリマインダーが、起動後に届く。
