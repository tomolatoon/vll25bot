# 第1段階（緊急の修正）実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 権限の確認漏れ、意図しないメンション、入力の上限、サブコマンドの誤登録を直し、単独でリリースできる PR にする。

**Architecture:** 権限の判定を `src/lib/channel-permissions.ts` に集め、`/fetch` と `/remind` の両方から使う。リマインダー固有の規則は `features/remind/utils/` に置く。DB、スケジューラ、サービスのシングルトンには手を付けない（第2、第3段階で扱う）。

**Tech Stack:** Bun 1.3、TypeScript（strict）、discord.js 14.25.1、bun:test、Biome 1.9.4

**Spec:** [2026-12-20-core-redesign-design.md](../specs/2026-12-20-core-redesign-design.md)（「権限と入力の上限」と「進め方」の1）

## Global Constraints

- 依存パッケージを追加しない。
- 投稿済みのボタン（`remind_edit:<id>`、`remind_copy_id:<id>`、`remind_reload:<id>`、`remind_cancel:<id>`）が動き続ける。customId の形は変えない。
- 表示する文、コメント、JSDoc、ログは日本語で書く。
- 意味の分かりにくい数値と文字列は、機能の `constants.ts` か `src/lib/constants.ts` の定数にする。
- 複数行のテンプレートリテラルでは `\n` を使わず、実際に改行する。
- 公開する関数には事前条件と事後条件を JSDoc で書く。
- リマインダーのメッセージは1から2000文字とする。
- 作業は `develop` から切った `fix/urgent-permissions` で行い、`develop` への PR にする。
- 各タスクのコミット前に `bun run format`、`bun run lint-fix`、`bun test`、`bunx --package typescript@5 tsc -p .` を実行し、すべて成功させる。

## Review Focus

1. 権限を外されたばかりの人が `/fetch` を使う場合: 古いキャッシュではなく、取得し直したメンバー情報で断る（Task 3）。
2. コマンドを deploy し直す前に2000文字を超えるメッセージが届く場合: 登録せず、上限を伝える（Task 4）。
3. 登録済みの2000文字を超えるリマインダーを編集する場合: モーダルの表示に失敗せず、切り詰めた本文を編集できる（Task 4）。
4. 送信先のチャンネルが削除された場合: 登録者は引き続き表示と解除ができ、他人には表示されない（Task 5）。
5. 閲覧できない人が公開メッセージの更新ボタンを押す場合: 元のメッセージを書き換えず、押した人だけに知らせる（Task 5）。

## ファイルの構成

| ファイル | 役割 |
| --- | --- |
| `bunfig.toml`、`tests/setup.ts` | テストを一時フォルダで動かし、本番の DB とログに触れないようにする |
| `tests/helpers/fake-discord.ts` | 偽のメンバー、チャンネル、サーバー |
| `src/features/remind/subcommands/*.ts` | `commands/` から移すサブコマンド5つ |
| `src/lib/channel-permissions.ts` | チャンネルに対する権限の判定 |
| `src/features/misc/services/message-access.ts` | `/fetch` の対象メッセージの取得と閲覧権限の確認 |
| `src/features/remind/utils/mentions.ts` | 制限の対象になるメンションの検出 |
| `src/features/remind/utils/destination.ts` | 送信先、文字数、メンションの確認 |
| `src/features/remind/utils/visibility.ts` | リマインダーを閲覧できるかの判定 |

---

### Task 1: コマンドの誤登録と読み込み失敗の見逃しを直す

**Files:**
- Create: `bunfig.toml`, `tests/setup.ts`, `tests/command-loading.test.ts`
- Move: `src/features/remind/commands/{add,cancel,list,modify,show}.ts` → `src/features/remind/subcommands/`
- Modify: `src/features/remind/commands/remind.ts:6-10`, `src/core/loader.ts:29-43,96-112`, `src/deploy-commands.ts:93-95`, `docs/development/structure.md`

**Interfaces:**
- Produces: `loadFeatures(featuresPath: string): Promise<void>` は、モジュールか `setup.ts` の読み込みに1つでも失敗すると例外を投げる。以後のタスクのサブコマンドは `src/features/remind/subcommands/` にある。

- [ ] **Step 1: 作業ブランチと依存を用意する**

```bash
git switch -c fix/urgent-permissions develop
bun install --frozen-lockfile
```

- [ ] **Step 2: テストを一時フォルダで動かす設定を作る**

`src/db/client.ts` は import しただけで作業フォルダの `reminders.db` を開く。先に作業フォルダを移し、本番の DB を開かないようにする。

```toml
# bunfig.toml
[test]
preload = ["./tests/setup.ts"]
```

```typescript
// tests/setup.ts
process.env.DISCORD_TOKEN = "test-token";
process.chdir(mkdtempSync(join(tmpdir(), "vll25bot-test-")));
```

- [ ] **Step 3: 失敗するテストを書く**（`tests/command-loading.test.ts`）

```typescript
const FEATURES_PATH = join(import.meta.dir, "..", "src", "features");

test("登録対象のコマンドは5つだけである", async () => {
    const registry = new Registry();
    await new Loader(registry).loadFeatures(FEATURES_PATH);
    expect([...registry.commands.keys()].sort()).toEqual([
        "fetch", "kanwa", "omikuji", "ping", "remind",
    ]);
});

// 一時フォルダに broken/commands/bad.ts（throw new Error("読み込み失敗");）を作る
test("コマンドの読み込みに失敗したら例外を投げる", async () => {
    await expect(new Loader(new Registry()).loadFeatures(root)).rejects.toThrow("読み込み失敗");
});

// 一時フォルダに broken/setup.ts（同上）を作る
test("setup の読み込みに失敗したら例外を投げる", async () => {
    await expect(new Loader(new Registry()).loadFeatures(root)).rejects.toThrow("読み込み失敗");
});
```

- [ ] **Step 4: 失敗を確認する**

Run: `bun test tests/command-loading.test.ts`
Expected: 3件とも FAIL。1件目では `add`、`cancel`、`list`、`modify`、`show` が余分に含まれる。作業フォルダに `reminders.db` が作られていないことも確認する。

- [ ] **Step 5: サブコマンドを移し、`loader.ts` の2つの `catch` で例外を再送出する**

`git mv` で移し、`remind.ts` の import を `../subcommands/<名前>` に変える。`catch` ではログを残してから `throw error` する。

- [ ] **Step 6: deploy の失敗を終了コードで知らせる**

`deploy-commands.ts` の `main` の `catch` で `process.exitCode = 1` を設定する。

- [ ] **Step 7: テストを通し、`structure.md` の構成図に `subcommands/` を加えてコミットする**

Run: `bun test`
Expected: すべて PASS

```bash
git add -A bunfig.toml tests src docs/development/structure.md
git commit -m "fix: サブコマンドの誤登録と読み込み失敗の見逃しを修正"
```

---

### Task 2: チャンネル権限の判定を作る

**Files:**
- Create: `src/lib/channel-permissions.ts`, `tests/helpers/fake-discord.ts`, `tests/channel-permissions.test.ts`

**Interfaces:**
- Produces（`src/lib/channel-permissions.ts`）:

```typescript
/** ViewChannel を持つか。非公開スレッドでは、参加者か ManageThreads を持つ人に限る */
export function canViewChannel(channel: GuildTextBasedChannel, member: GuildMember): Promise<boolean>;
/** canViewChannel に加えて ReadMessageHistory を持つか */
export function canReadHistory(channel: GuildTextBasedChannel, member: GuildMember): Promise<boolean>;
/** canViewChannel に加えて、スレッドなら SendMessagesInThreads、それ以外は SendMessages を持つか */
export function canSendMessages(channel: GuildTextBasedChannel, member: GuildMember): Promise<boolean>;
/** MentionEveryone を持つか */
export function canMentionEveryone(channel: GuildTextBasedChannel, member: GuildMember): boolean;
/** エラーが「対象がない」か「アクセスできない」ことを示すか */
export function isInaccessibleError(error: unknown): boolean;
```

- Produces（`tests/helpers/fake-discord.ts`）:

```typescript
export function fakeMember(id: string, guild?: Guild): GuildMember;
export function fakeChannel(options: {
    id: string;
    type?: ChannelType;                  // 省略時は GuildText
    grants: Record<string, bigint[]>;    // メンバー ID → 権限
    threadMembers?: string[];
    messages?: Record<string, Message>;
}): GuildTextBasedChannel;
export function fakeGuild(options: {
    id: string;
    channels?: GuildTextBasedChannel[];
    memberIds?: string[];
    mentionableRoleIds?: string[];
    botId?: string;                      // members.fetchMe() が返す ID。省略時は "bot"
}): Guild;
export function fakeClient(guilds: Guild[]): Client;
export function apiError(code: number): DiscordAPIError;
```

偽物の `fetch` は、対象がなければ該当するコードの `DiscordAPIError` を投げる（サーバー10004、チャンネル10003、メンバー10007、メッセージ10008）。`guild.members.fetch` は `mock()` で作り、引数を検査できるようにする。

- [ ] **Step 1: 失敗するテストを書く**（`tests/channel-permissions.test.ts`）

`test.each` で次の表を確かめる。`V`=ViewChannel、`H`=ReadMessageHistory、`S`=SendMessages、`T`=SendMessagesInThreads、`M`=ManageThreads。

| チャンネル | 権限 | 参加 | view | history | send |
| --- | --- | --- | --- | --- | --- |
| 通常 | なし | - | false | false | false |
| 通常 | H, S | - | false | false | false |
| 通常 | V | - | true | false | false |
| 通常 | V, H, S | - | true | true | true |
| 公開スレッド | V, S | なし | true | false | false |
| 公開スレッド | V, T | なし | true | false | true |
| 非公開スレッド | V, H, T | なし | false | false | false |
| 非公開スレッド | V, H, T | あり | true | true | true |
| 非公開スレッド | V, H, T, M | なし | true | true | true |

```typescript
test.each([10003, 10004, 10007, 10008, 50001])("コード %d はアクセス不可とみなす", (code) => {
    expect(isInaccessibleError(apiError(code))).toBe(true);
});
test("別サーバーのチャンネルを指定したエラーはアクセス不可とみなす", () => {
    expect(isInaccessibleError({ code: "GuildChannelUnowned" })).toBe(true);
});
test("その他のエラーはアクセス不可とみなさない", () => {
    expect(isInaccessibleError(apiError(50013))).toBe(false);
    expect(isInaccessibleError(new Error("通信エラー"))).toBe(false);
});
```

- [ ] **Step 2: 失敗を確認する**

Run: `bun test tests/channel-permissions.test.ts`
Expected: FAIL（`@lib/channel-permissions` が見つからない）

- [ ] **Step 3: `channel-permissions.ts` を実装する**

参加の確認には `channel.members.fetch({ member: member.id, force: true })` を使う。`isInaccessibleError` が真のエラーなら不参加とし、それ以外は投げ直す。コードは `discord.js` の `RESTJSONErrorCodes` と `DiscordjsErrorCodes` を使う。

- [ ] **Step 4: テストを通してコミットする**

Run: `bun test tests/channel-permissions.test.ts`
Expected: PASS

```bash
git add src/lib/channel-permissions.ts tests
git commit -m "feat: チャンネル権限の判定を追加"
```

---

### Task 3: `/fetch` で実行者の閲覧権限を確認する

**Files:**
- Create: `src/features/misc/services/message-access.ts`, `tests/message-access.test.ts`
- Modify: `src/features/misc/commands/fetch.ts:18-139`, `docs/features/misc.md`

**Interfaces:**
- Consumes: `canReadHistory`、`isInaccessibleError`（Task 2）
- Produces:

```typescript
export type MessageLocation = { guildId: string; channelId: string; messageId: string };
/** DM（@me）の URL と不正な URL では null を返す */
export function parseMessageUrl(url: string): MessageLocation | null;
/** 対象がない場合も、閲覧できない場合も null を返す。想定外のエラーは投げる */
export function findReadableMessage(client: Client, location: MessageLocation, userId: string): Promise<Message | null>;
```

- [ ] **Step 1: 失敗するテストを書く**（`tests/message-access.test.ts`）

```typescript
test("閲覧できる人にはメッセージを返す", ...);                       // toBe(message)
test("ReadMessageHistory がない人には null を返す", ...);            // toBeNull()
test("サーバーに参加していない人には null を返す", ...);             // toBeNull()
test("サーバー、チャンネル、メッセージがなければ null を返す", ...); // 3通りとも toBeNull()
test("権限がなければメッセージを取得しない", ...);                   // messages.fetch が呼ばれない
test("メンバー情報を取得し直す", ...);
// expect(guild.members.fetch).toHaveBeenCalledWith({ user: "user", force: true })
test("通信エラーは投げ直す", ...);                                   // rejects.toThrow("通信エラー")
test.each([
    ["https://discord.com/channels/1/2/3", { guildId: "1", channelId: "2", messageId: "3" }],
    ["https://canary.discord.com/channels/1/2/3", { guildId: "1", channelId: "2", messageId: "3" }],
    ["https://discord.com/channels/@me/2/3", null],
    ["https://example.com/channels/1/2/3", null],
])("URL を解析する: %s", (url, expected) => expect(parseMessageUrl(url)).toEqual(expected));
```

- [ ] **Step 2: 失敗を確認する**

Run: `bun test tests/message-access.test.ts`
Expected: FAIL（モジュールが見つからない）

- [ ] **Step 3: `message-access.ts` を実装する**

サーバー、メンバー、チャンネル、権限、メッセージの順に確かめる。Bot はメンバー更新の通知を受け取る設定ではないため、`guild.members.fetch({ user: userId, force: true })` で毎回取得し直す。

- [ ] **Step 4: `fetch.ts` を書き換える**

1. `deferReply({ flags: MessageFlags.Ephemeral })` で、本人だけに見える応答にする。
2. URL が不正なら、現在の形式の案内を `editReply` で返す。
3. `findReadableMessage` が `null` なら「❌ メッセージが見つからないか、閲覧する権限がありません。」を返す。
4. 転送し、🗑️ を付け、`deleteReply` で応答を消す。
5. 想定外のエラーは記録し、「❌ メッセージの転送に失敗しました。」を `editReply` で返す。チャンネルへの直接送信はやめる。

- [ ] **Step 5: テストを通し、`misc.md` に「実行者が閲覧できるメッセージだけを転送する」と書いてコミットする**

Run: `bun test`
Expected: すべて PASS

```bash
git add src/features/misc tests docs/features/misc.md
git commit -m "fix: /fetch で実行者の閲覧権限を確認"
```

---

### Task 4: リマインダーの送信先、文字数、メンションを確認する

**Files:**
- Create: `src/features/remind/utils/mentions.ts`, `src/features/remind/utils/destination.ts`, `tests/reminder-destination.test.ts`, `tests/reminder-components.test.ts`
- Modify: `src/core/client.ts:19-27`, `src/features/remind/constants.ts`, `src/features/remind/subcommands/{add,modify}.ts`, `src/features/remind/handlers/modal-edit.ts`, `src/features/remind/components/{embeds,modals}.ts`, `src/features/remind/utils/validation.ts:79-81`, `src/features/remind/services/reminder-service.ts:328`, `src/features/misc/commands/kanwa.ts`, `docs/features/{remind,misc}.md`

**Interfaces:**
- Consumes: `canSendMessages`、`canMentionEveryone`、`isInaccessibleError`（Task 2）
- Produces:

```typescript
// constants.ts
export const REMINDER_MESSAGE_MAX_LENGTH = 2000;
export const CHANGE_MESSAGE_PREVIEW_LENGTH = 200;
// mentions.ts
export function hasRestrictedMention(message: string, isRoleMentionable: (roleId: string) => boolean): boolean;
// destination.ts
export type DestinationResult = { success: true } | { success: false; error: string };
export function validateDestination(input: {
    guild: Guild;
    member: GuildMember;
    channelId: string;
    message: string;
}): Promise<DestinationResult>;
```

- [ ] **Step 1: 失敗するテストを書く**（`tests/reminder-destination.test.ts`）

| 条件 | 期待する結果 |
| --- | --- |
| 実行者も Bot も送信できる | `success: true` |
| 2000文字 | `success: true` |
| 2001文字 | `メッセージは2000文字以内で入力してください。` |
| チャンネルがない | `送信先のチャンネルが見つからないか、メッセージを送信する権限がありません。` |
| 実行者が閲覧できない、または送信できない | 同上 |
| Bot が送信できない | `Bot に送信先のチャンネルへメッセージを送信する権限がありません。` |
| `@everyone`、`@here`、許可していないロールを含み、実行者に MentionEveryone がない | `このチャンネルで @everyone、@here、またはこのロールにメンションする権限がありません。` |
| 同じ内容で、実行者に MentionEveryone がある | `success: true` |
| `<@123>` か、メンションを許可しているロールだけを含む | `success: true` |

- [ ] **Step 2: 表示のテストを書く**（`tests/reminder-components.test.ts`）

```typescript
test("2000文字の詳細を表示できる", () => {
    const message = "あ".repeat(2000);
    expect(buildReminderDetailEmbed({ ...reminder, message }).toJSON().description).toContain(message);
});
test("変更内容の本文は200文字に切り詰める", () => {
    expect(buildChangesArray({ message: "あ".repeat(2000) })).toEqual([`📝 メッセージ: ${"あ".repeat(200)}...`]);
});
test("2000文字を超える本文は切り詰めてモーダルに表示する", () => {
    const input = messageInputOf(buildEditReminderModal("id", "あ".repeat(4001)));
    expect(input.value).toHaveLength(2000);
    expect(input.max_length).toBe(2000);
    expect(input.label).toBe("メッセージ（2000文字に切り詰めています）");
});
test("2000文字以内の本文はそのまま表示する", () => {
    const input = messageInputOf(buildEditReminderModal("id", "本文"));
    expect(input.value).toBe("本文");
    expect(input.label).toBe("メッセージ");
});
```

`messageInputOf` はこのファイルに置き、モーダルの JSON から `custom_id` が `message` の入力欄を返す。

- [ ] **Step 3: 失敗を確認する**

Run: `bun test tests/reminder-destination.test.ts tests/reminder-components.test.ts`
Expected: FAIL

- [ ] **Step 4: `mentions.ts` と `destination.ts` を実装する**

確認の順番は、文字数、チャンネル、実行者、Bot、メンションとする。チャンネルは `guild.channels.fetch(channelId)`、Bot のメンバー情報は `guild.members.fetchMe()` で取得する。ロールは `<@&数字>` で検出し、サーバーにないロールは許可していないものとして扱う。

- [ ] **Step 5: 登録と編集に組み込む**

- 3か所とも `interaction.inCachedGuild()` で絞り込み、`interaction.member` を渡す。失敗したら `❌ ${error}` を本人だけに返す。
- `add`: `deferReply` の前に、送信先とメッセージを確認する。
- `modify`: メッセージか送信先が指定されたときに、変更後の組み合わせを確認する。
- `modal-edit`: メッセージが元と違うときだけ、現在の送信先で確認する。
- `add` と `modify` の `message` オプションに `setMaxLength(REMINDER_MESSAGE_MAX_LENGTH)` を付ける。

- [ ] **Step 6: 表示とメンションの設定を変える**

- 詳細 Embed の本文を field から description に移し、ID の下に空行を挟んで置く。
- `CustomClient` に `allowedMentions: { parse: ["users"] }` を渡す。
- リマインダーの送信だけは `channel.send({ content: fresh.message, allowedMentions: { parse: ["users", "roles", "everyone"] } })` とする。登録時に権限を確認しているため。
- `/kanwa` のオプションに `space` 0から100、`times` 1から5、`reason` 500文字までの制限を付ける。

- [ ] **Step 7: テストを通し、ドキュメントを直してコミットする**

`remind.md` に文字数の上限、送信権限、メンションの条件を書く。`misc.md` では `space` の既定値を実装に合わせて0に直し、範囲を書く。

Run: `bun test`
Expected: すべて PASS

```bash
git add src tests docs/features
git commit -m "fix: リマインダーの送信先・文字数・メンションを確認"
```

---

### Task 5: 閲覧できないチャンネル宛てのリマインダーを表示しない

**Files:**
- Create: `src/features/remind/utils/visibility.ts`, `tests/reminder-visibility.test.ts`
- Modify: `src/features/remind/subcommands/{list,show}.ts`, `src/features/remind/services/renderer.ts`, `src/features/remind/handlers/{action-reload,action-edit,action-cancel,list-show,list-nav,list-select,list-cancel,list-page,modal-page,modal-edit}.ts`, `docs/features/remind.md`

**Interfaces:**
- Consumes: `canViewChannel`、`isInaccessibleError`（Task 2）
- Produces:

```typescript
// visibility.ts
export type ReminderAccess = "visible" | "hidden" | "wrong_guild";
/** 登録者本人は、送信先が削除されていても visible とする */
export function checkReminderAccess(reminder: Reminder, viewer: GuildMember): Promise<ReminderAccess>;
/** 順序を保ち、visible のものだけを返す。同じチャンネルの確認は1回で済ませる */
export function filterVisibleReminders(reminders: Reminder[], viewer: GuildMember): Promise<Reminder[]>;
// renderer.ts
export function getListReminders(viewer: GuildMember, state: ListState): Promise<Reminder[]>;
export function buildReminderListView(viewer: GuildMember, state: ListState, selectedId?: string): Promise<{ embed: EmbedBuilder; components: ActionRowBuilder<MessageActionRowComponentBuilder>[] }>;
```

- [ ] **Step 1: 失敗するテストを書く**（`tests/reminder-visibility.test.ts`）

```typescript
test("閲覧できるチャンネル宛てなら他人にも見せる", ...);           // "visible"
test("閲覧できないチャンネル宛てなら他人には見せない", ...);       // "hidden"
test("送信先が削除されていても登録者本人には見せる", ...);         // "visible"
test("送信先が削除されていれば他人には見せない", ...);             // "hidden"
test("別サーバーのリマインダーは本人でも見せない", ...);           // "wrong_guild"
test("一覧から閲覧できないものを除き、順序を保つ", ...);           // ID の配列を toEqual
test("同じチャンネルの確認は1回だけ行う", ...);                   // channels.fetch が1回
```

更新ボタンのハンドラーも偽のインタラクションで確かめる。リマインダーは `reminderService.getReminderById` を `spyOn` で差し替えて渡す。

```typescript
test("閲覧できない人が更新を押しても元のメッセージを書き換えない", async () => {
    await reloadHandler.execute(interaction, reminder.id);
    expect(interaction.editReply).not.toHaveBeenCalled();
    expect(interaction.followUp).toHaveBeenCalledWith({
        content: "❌ このリマインダーを表示する権限がありません。",
        flags: MessageFlags.Ephemeral,
    });
});
```

- [ ] **Step 2: 失敗を確認する**

Run: `bun test tests/reminder-visibility.test.ts`
Expected: FAIL

- [ ] **Step 3: `visibility.ts` を実装し、`renderer.ts` を置き換える**

`getListReminders` は、サーバーのリマインダーに `filterAndSortReminders` をかけてから `filterVisibleReminders` を通す。`buildReminderListView` と `list-page.ts` のページ数の計算で、同じ関数を使う。

- [ ] **Step 4: 呼び出し元を直す**

- 一覧の表示と操作では `interaction.inCachedGuild()` で絞り込み、`interaction.member` を渡す。
- `show` と `list-show` では `hidden` と `wrong_guild` でも、存在しないときと同じ文を返す。
- `action-reload` では、存在しなければ現在と同じ「既に解除済み」の表示にする。`hidden` と `wrong_guild` では、元のメッセージを変えずに `followUp` で本人だけに知らせる。
- `action-edit`、`action-cancel`、`modal-edit` では、`validateReminderForUpdate` に `interaction.guildId ?? undefined` を渡す。

- [ ] **Step 5: テストを通し、`remind.md` に閲覧の条件を書いてコミットする**

Run: `bun test`
Expected: すべて PASS

```bash
git add src tests docs/features/remind.md
git commit -m "fix: 閲覧できないチャンネル宛てのリマインダーを非表示に"
```

---

### Task 6: 開発用サーバーで確認する

自動テストでは Discord 側の表示と権限の組み合わせを確かめられない。開発用サーバーと、権限の異なる2つのアカウントを使う。Bot のトークンが要るため、依頼者が行う。

- [ ] `bun run deploy --guild` のあと、コマンドが `/fetch`、`/kanwa`、`/omikuji`、`/ping`、`/remind` の5つだけになる。
- [ ] 非公開チャンネルのメッセージは、閲覧できない人が `/fetch` を使うと断られ、閲覧できる人は転送できる。
- [ ] 送信できないチャンネルを `/remind add` の送信先にすると断られる。
- [ ] 権限のない人が `@everyone` を含むリマインダーを登録すると断られる。
- [ ] 修正前に投稿した登録メッセージの4つのボタンが動く。
- [ ] 非公開チャンネル宛てのリマインダーが閲覧できない人の `/remind list user:<登録者>` に出ない。

リリースしたら、本番でも `bun run deploy` を登録時と同じ引数（`--global` か `--guild`）で実行する。実行するまでは余分なコマンドが残り、入力欄の文字数の上限も反映されない。

## この段階で直さないもの

- 登録直後に送信が遅れる問題、送信失敗で消える問題、二重送信（第3段階）
- 一覧の絞り込みがボタン操作で消える問題（第5段階）。消えたあとは本人のリマインダーだけが表示される。
- 修正前に登録されたリマインダーの権限とメンションの再確認。登録された内容のまま送信する。
