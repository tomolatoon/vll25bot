# アーキテクチャルール (Rules)

vll25bot の開発におけるアーキテクチャ上のルールです。
保守性を維持するために、以下のルールを遵守してください。

## 依存関係ルール (Dependency Rules)

ディレクトリ間の import は、以下の方向にのみ許可されます。

1. **Feature層 (`src/features/*`)**
    - ✅ **依存OK**: `src/core`, `src/db`, `src/config`, `src/lib`
    - 🚫 **依存NG**: 他の Feature (`src/features/other-feature`)

2. **Core層 (`src/core`)**
    - ✅ **依存OK**: `src/config`, `src/lib`
    - 🚫 **依存NG**: `src/features`

3. **DB層 (`src/db`)**
    - 可能な限り他の層に依存せず、純粋なデータアクセス層として保ってください。

## Repository パターン
- データベース操作は必ず **Repositoryクラス** (`src/db/repositories/*.ts`) を介して行ってください。
- Command や Service から直接 `db.query` などを呼び出してはいけません。
- **エラーハンドリング**:
    - データが見つからない場合: `null` を返す (`Promise<T | null>`)
    - 接続エラーなど予期しない場合: 例外をスローする

## 機能の登録
- 機能は `src/features/[name]/index.ts` で `Feature` を返す関数として組み立て、`src/features/index.ts` の一覧に加えてください。フォルダを走査して自動で読み込む仕組みはありません。
- サービスや DB はモジュールの中でシングルトンとして作らず、組み立て関数から引数で渡してください。

## コーディング規約

- **命名規則**:
    - クラス: PascalCase (`ReminderRepository`)
    - ファイル: kebab-case (`reminder-repository.ts`)
    - 関数/変数: camelCase (`findUserById`)
    - 定数: UPPER_SNAKE_CASE (`CHECK_INTERVAL_MS`)
- **エラー処理**:
    - 予期しないエラーは例外をスローしてください。`src/core/client.ts` がログに記録し、本人だけにエラーを知らせます。コマンドやハンドラーを `try-catch` で囲まないでください。
    - 想定内の失敗（権限がない、対象がないなど）は例外にせず、理由を持つ `Result` で返してください。理由から表示する文への変換は `components/` に置きます。
    - ログを適切に記録してください（`src/lib/logger.ts` を使用してください）。
- **マジックナンバー禁止**:
    - 意味のある数値・文字列リテラルは名前付き定数にしてください。
    - 定数は `src/features/[feature]/constants.ts` に集約してください。
    - 許容例: `/ 1000`（Unix timestamp変換）、`parseInt(..., 10)`、`0`, `1`, `-1`
- **ハンドラーID規約**:
    - カスタムIDの定数には `:` を含めず、`buildCustomId()`（`src/core/custom-id.ts`）で組み立ててください。100文字を超えるか、値に `:` が含まれていれば例外を投げます。
    - ハンドラーは `idPrefix` が完全に一致するものだけが選ばれます。該当するものがなければ、`src/core/client.ts` が画面を開き直すように返答します。
    - `idPrefix` は文字列リテラルではなく、必ず定数を使用してください。
    - 命名: `BUTTON_ID_[FEATURE]_[ACTION]`, `MODAL_ID_[FEATURE]_[ACTION]` 等
- **customId 解析パターン**:
    - ハンドラーは分解済みの引数を `args` で受け取ります。`interaction.customId` を自分で分割しないでください。
    - 引数は分割代入で取り出し、`undefined` かどうかを必ず確認してください。
    - ❌ `const id = interaction.customId.split(":")[1];`
    - ✅ `const [id] = args;` + `if (!id) return;`
- **ハンドラーのバリデーションパターン**:
    - ユーザー所有リソースを操作するハンドラーでは、手動で所有権チェックを実装せず、`ReminderService.getEditable()` を使ってください。
    - `getEditable()` は存在、サーバー、所有者、送信中かどうかをまとめて確認し、確認済みのリマインダーを返します。
- **サービスとハンドラーの責務分担**:
    - `edit()` や `cancel()` などのサービスメソッドは、自身の副作用（元Replyメッセージの更新など）を内包します。
    - ハンドラーは同じ Discord メッセージをサービスと**二重に更新してはいけません**。ハンドラーはインタラクション元のメッセージ更新 (`interaction.update()`) のみ担当してください。
- **型インポートポリシー**:
    - 型は定義元の層から直接インポートしてください。`@db/types` の型を Feature の `types.ts` で再エクスポートするだけのファイルは作らないでください。
    - `types.ts` は Feature 固有の型を定義する場合のみ作成してください。
