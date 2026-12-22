# Copilot Instructions — vll25bot

## プロジェクト概要

Discord.js v14 + Bun + TypeScript の Discord Bot。主要機能はリマインダー（`remind`）とその他小規模コマンド（`misc`）。

## 規約

アーキテクチャとコーディングの規約は [docs/development/rules.md](../docs/development/rules.md) にまとめています。コードを変更する前に読み、従ってください。

## 構成

- `src/index.ts` が環境変数、DB、機能、Client、ログインの順に組み立てる。
- 単純なコマンドは `src/features/misc/commands/<name>.ts` に `Command` を `default export` し、`src/features/misc/index.ts` の `commands` に加える。
- ランタイムは **Bun**（`bun:sqlite`、`bun:test`、`.env` の自動読み込み）。
- リンターとフォーマッターは **Biome**（インデントはスペース4つ、ダブルクォート、セミコロンあり、末尾のカンマあり）。
- 環境変数は `src/config/env.ts` で検証済みの `env` を使う。
- パスエイリアス: `@core/*`, `@db/*`, `@features/*`, `@config/*`, `@lib/*`, `@/*`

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
- 現在時刻は引数で渡す（例: [tests/date-parser.test.ts](../tests/date-parser.test.ts)）
