# Copilot Instructions — vll25bot

## プロジェクト概要

Discord.js v14 + Bun + TypeScript の Discord Bot。主要機能はリマインダー（`remind`）とその他小規模コマンド（`misc`）。

## アーキテクチャ

3層構造で、依存方向は **Feature → Core/DB → Config/Lib** の一方向のみ。Feature 間の相互依存は禁止。

- **Core層** (`src/core/`): `CustomClient` は受け取った `Feature` の一覧を `Registry` に登録する。コマンド名かハンドラーの接頭辞が重複していれば例外を投げる。`src/index.ts` が環境変数、DB、機能、Client、ログインの順に組み立てる。
- **DB層** (`src/db/`): `bun:sqlite` による SQLite。`openDatabase(path)` が接続を開き、マイグレーションを適用する。Repository は `Database` をコンストラクタで受け取る。データアクセスは必ず `src/db/repositories/` の Repository クラス経由。
- **Feature層** (`src/features/`): 機能単位のディレクトリ。大規模機能は `commands/`, `subcommands/`, `handlers/`, `services/`, `components/`, `utils/`, `constants.ts`, `types.ts`, `index.ts` で構成。

## 新コマンド追加パターン

- **単純コマンド**: `src/features/misc/commands/<name>.ts` に `Command` を `default export` し、`src/features/misc/index.ts` の `commands` に加える。
- **大規模機能**: `src/features/<name>/` にディレクトリを作成し、`index.ts` に `Feature` を返す関数を作り、`src/features/index.ts` の一覧に加える。サブコマンドは `subcommands/` に置き、親のコマンド（例: `remind.ts`）が名前で振り分ける。
- **ハンドラー**: `ButtonHandler`/`ModalHandler`/`SelectMenuHandler` を `handlers/` に配置する。サービスを使うハンドラーは依存を引数で受け取る関数（`createXxxHandler(deps)`）にし、機能の `handlers` に加える。`customId` は `buildCustomId()` で組み立て、ハンドラーは分解済みの引数を `args` で受け取る。ID 定数は `constants.ts` に定義し `:` を含めない。

## コーディング規約

- ランタイム: **Bun**（`bun:sqlite`, `bun:test`, `.env` 自動読み込み）
- リンター/フォーマッター: **Biome**（インデント: スペース4、ダブルクォート、セミコロンあり、trailing comma あり）
- 命名: ファイル `kebab-case`、クラス `PascalCase`、関数/変数 `camelCase`、定数 `UPPER_SNAKE_CASE`
- 環境変数: `src/config/env.ts` で Zod バリデーション済みの `env` オブジェクトを使う
- パスエイリアス: `@core/*`, `@db/*`, `@features/*`, `@config/*`, `@lib/*`, `@/*`
- ログ: `@lib/logger` の `logger` を使用（絵文字プレフィックス付き）
- ドキュメント・コメントは日本語

## 開発ワークフロー

```bash
bun run dev          # ホットリロード付き起動
bun run deploy --guild  # ギルドコマンド登録（即反映）
bun test             # Bun テストランナー実行
bun lint-fix         # Biome 自動修正
bun format           # Biome フォーマット
```

コミット前に `bun lint-fix` と `bun format` を必ず実行。コミットメッセージは `feat:`, `fix:`, `refac:`, `docs:` 等のプレフィックス付き日本語 or 英語。

## テスト

- テストファイルは `tests/` に配置、`bun:test` の `describe`/`test`/`expect` を使用
- 時刻依存テストは `setSystemTime()` で固定（例: [tests/date-parser.test.ts](../tests/date-parser.test.ts)）

## 重要な注意点

- イベントリスナーやタイマーは `Feature` の `start(client)` で始め、`stop()` で止める。`start` はログインして準備ができたあとに登録順で呼ばれ、`stop` は終了時に逆順で呼ばれる。
- サービスクラス（例: `ReminderService`）はシングルトンにしない。機能の組み立て関数で作り、使う側に引数で渡す。
- マジックナンバーは `constants.ts` に集約。許容例: `/ 1000`, `parseInt(..., 10)`, `0`, `1`, `-1`。
