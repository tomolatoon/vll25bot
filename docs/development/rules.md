# 開発の規約

vll25bot のコードを書くときの規約です。規約の本文はこのファイルだけに置きます。`CLAUDE.md`、`.agent/rules/`、`.github/copilot-instructions.md` には書き写さず、このファイルを参照してください。

## 依存関係

ディレクトリの間の import は次の方向だけを許可します。

| 層 | import できる | import できない |
| --- | --- | --- |
| `src/features/*` | `core`、`db`、`config`、`lib` | ほかの機能 |
| `src/core` | `config`、`lib` | `features` |
| `src/db` | `lib` | `features`、`core` |

import では、パスの別名（`@core/*`、`@db/*`、`@features/*`、`@config/*`、`@lib/*`、`@/*`）を使えます。

## 環境変数

`process.env` を直接読まずに、検証済みの `env`（`src/config/env.ts`）を使ってください。

## Repository パターン

- DB の操作は必ず `src/db/repositories/` の Repository クラスを通してください。コマンドやサービスに SQL を書かないでください。
- データが見つからないときは `null` を返し、想定外のエラーでは例外を投げてください。

## 機能の構成と登録

| ファイル | 役割 | 必須 |
| --- | --- | --- |
| `index.ts` | 機能を組み立てて `Feature` を返す関数 | はい |
| `constants.ts` | 機能の定数すべて | はい |
| `commands/` | スラッシュコマンドの定義 | はい |
| `subcommands/` | `commands/` のコマンドが振り分けるサブコマンド | 必要なとき |
| `handlers/` | ボタン、モーダル、セレクトメニューの処理 | 必要なとき |
| `services/` | 機能の中心になる処理 | 必要なとき |
| `components/` | Embed、ボタン、モーダルの組み立てと、表示する文 | 必要なとき |
| `utils/` | 機能の中で使う補助の関数 | 必要なとき |
| `types.ts` | 機能に固有の型 | 必要なとき |

- 機能は `src/features/index.ts` の `createFeatures` に並べたものだけが登録されます。フォルダを走査して自動で読み込む仕組みはありません。
- DB やサービスはモジュールの中でシングルトンとして作らず、組み立て関数から引数で渡してください。サービスを使うコマンドとハンドラーは、依存を受け取る関数（`createXxxHandler(deps)`）にします。
- コマンド名か、同じ種類のハンドラーの `idPrefix` が重複していると、登録するときに例外になります。
- イベントリスナーとタイマーは `start(client)` で始め、`stop()` で止めてください。`start` はログインして準備ができたあとに登録した順で呼ばれ、`stop` は終了するときに逆の順で呼ばれます。

```typescript
// src/features/[name]/index.ts
export function createMyFeature(deps: FeatureDeps): Feature {
    const service = new MyService(new MyRepository(deps.db));
    return {
        name: "my-feature",
        commands: [createMyCommand({ service })],
        handlers: [createMyButtonHandler({ service })],
        start(client) {
            registerMyListener(client);
        },
        stop() {
            service.stop();
        },
    };
}
```

## 命名

| 対象 | 形式 | 例 |
| --- | --- | --- |
| クラス | `PascalCase` | `ReminderRepository` |
| ファイル | `kebab-case`（クラスのファイルはクラス名に合わせる） | `reminder-repository.ts` |
| 変数、関数 | `camelCase` | `findUserById` |
| 定数 | `UPPER_SNAKE_CASE` | `SCHEDULER_MAX_WAIT_MS` |

## 言語

コメント、JSDoc、ログ、エラーメッセージ、表示する文は日本語で書いてください。型名、変数名、関数名、EBNF の文法、ライブラリの API 名は英語でかまいません。

```typescript
// ❌
logger.error("Failed to create reminder:", error);

// ✅
logger.error("❌ リマインダーの作成に失敗:", error);
```

## テンプレートリテラル

`\n` を書かずに、実際に改行してください。

```typescript
// ❌
const text = `1行目\n2行目`;

// ✅
const text = `1行目
2行目`;
```

## 事前条件と事後条件

ほかのファイルから使う関数、メソッド、クラスには事前条件と事後条件を JSDoc かコメントで書いてください。

## 定数

意味が自明でない数値と文字列には、名前を付けてください。

- 名前が要るもの: タイマーの間隔、文字数の上限、余裕を持たせる値、代わりに使う要素の番号、重みの合計。
- 名前が要らないもの: `/ 1000`（Unix 時刻への変換）、`parseInt(..., 10)`、境界の値の `0`、`1`、`-1`、コメントを付けたデータの中の色コード。

| 使う範囲 | 置く場所 |
| --- | --- |
| 1つの機能 | `src/features/[feature]/constants.ts` |
| 複数の機能 | `src/lib/constants.ts` |
| 1つのファイル | そのファイルの先頭 |

同じ定数を2か所で定義しないでください。ほかの定数から決まる値は `CHECK_INTERVAL_MS + SCHEDULE_BUFFER_MS` のように式で書いてください。`constants.ts` では、`// ─── 分類 ───` のコメントで種類ごとにまとめます。

## エラー処理

| 場面 | 方法 |
| --- | --- |
| 想定外のエラー | 例外を投げる |
| Repository でデータが見つからない | `null` を返す |
| サービスでの想定内の失敗（権限がない、対象がないなど） | 理由を持つ `Result<T>` を返す |
| コマンドとハンドラー | `try-catch` で囲まない |

- コマンドとハンドラーの例外は、`src/core/client.ts` がログに記録し、操作した本人だけに知らせます。
- 失敗の理由から表示する文への変換は `components/` に置いてください。
- ログには `src/lib/logger.ts` の `logger` を使い、先頭に絵文字を付けてください。使い分けは[ログ](log.md)を参照してください。

## customId

customId は `接頭辞:引数1:引数2:...` の形です。

- 接頭辞の定数には `:` を含めず、`buildCustomId()`（`src/core/custom-id.ts`）で組み立ててください。100文字を超えるか、値に `:` が含まれていれば例外を投げます。
- `idPrefix` には必ず定数を使ってください。
- 接頭辞が完全に一致するハンドラーだけが選ばれます。該当するものがなければ、`src/core/client.ts` が画面を開き直すように返答します。
- ハンドラーは分解済みの引数を `args` で受け取ります。`interaction.customId` を自分で分割しないでください。引数は分割代入で取り出し、`undefined` かどうかを必ず確認してください。

| 種類 | 定数の名前 | 例 |
| --- | --- | --- |
| ボタン | `BUTTON_ID_[機能]_[操作]` | `BUTTON_ID_REMIND_EDIT` |
| モーダル | `MODAL_ID_[機能]_[操作]` | `MODAL_ID_REMIND_EDIT` |
| 押せないボタン | `DISABLED_ID_[操作]` | `DISABLED_ID_EDIT` |
| 一覧（操作は引数で分ける） | `LIST_ID_PREFIX` | `LIST_ID_PREFIX` |

```typescript
// ❌
export const BUTTON_ID = "remind_edit:";
const id = interaction.customId.split(":")[1];

// ✅
export const BUTTON_ID_REMIND_EDIT = "remind_edit";
button.setCustomId(buildCustomId(BUTTON_ID_REMIND_EDIT, reminderId));

async execute(interaction, args) {
    const [reminderId] = args;
    if (!reminderId) return;
}
```

## 所有者の確認

リマインダーを変更するハンドラーでは、所有者の確認を自分で書かず、`ReminderService.getEditable()` を使ってください。存在、サーバー、所有者、送信中かどうかをまとめて確認し、確認済みのリマインダーを返します。

```typescript
// ❌ 送信中かどうかの確認が抜ける
const found = reminderService.get(actorOf(interaction), id);
if (found.ok && found.value.createdBy !== interaction.user.id) { ... }

// ✅
const found = reminderService.getEditable(actorOf(interaction), id);
if (!found.ok) {
    await interaction.reply({
        content: `❌ ${describeFailure(found.reason)}`,
        flags: MessageFlags.Ephemeral,
    });
    return;
}
const reminder = found.value;
```

## サービスとハンドラーの分担

`edit()` や `cancel()` などのサービスのメソッドは登録メッセージの更新まで行います。ハンドラーは操作された画面だけを更新してください。同じメッセージを両方から更新しないでください。

```typescript
// ❌ サービスが更新したメッセージを、もう一度更新している
await reminderService.cancel(actor, id);
await (await channel.messages.fetch(reminder.replyMessageId)).edit(...);

// ✅
await interaction.deferUpdate();
const result = await reminderService.cancel(actorOf(interaction), id);
if (!result.ok) {
    await interaction.followUp({
        content: `❌ ${describeFailure(result.reason)}`,
        flags: MessageFlags.Ephemeral,
    });
    return;
}
await interaction.editReply({ embeds: [...], components: [...] });
```

## 型の import

型は定義した層から直接 import してください。ほかの層の型を再エクスポートするだけのファイルは作らないでください。

```typescript
// ❌ features/remind/types.ts は @db/types を再エクスポートしているだけ
import type { Reminder } from "../types";

// ✅
import type { Reminder } from "@db/types";
```

## 日時

- 日時の解釈と表示には日本時間を使い、サーバーのタイムゾーンに依存しないでください。
- 日時を文字で表示するときは `formatDateTime()`（`src/lib/format-date.ts`）を使ってください。
- 現在時刻で結果が変わる関数は、現在時刻を引数で受け取るようにしてください。
