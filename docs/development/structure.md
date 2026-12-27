# ディレクトリ構成 (Structure)

vll25bot のディレクトリ構成とその役割について解説します。

## 全体構造

```
vll25bot/
├── .agent/                 # AIエージェント向けのルールとワークフロー
├── .claude/                # Claude Code のコマンドと設定
├── .github/                # CI と Copilot 向けの説明
├── CLAUDE.md               # Claude Code 向けの説明
├── docs/                   # 人間向けのドキュメント (日本語)
│   ├── CONTRIBUTING.md     # 開発者ガイドの目次
│   ├── history.md          # バージョン履歴
│   ├── development/        # 開発者ガイド
│   ├── features/           # 機能仕様書
│   ├── operation/          # セットアップと運用の手順
│   └── superpowers/        # v3.0.0 の設計書と実装計画 (作成時の記録。更新しない)
├── logs/                   # アプリケーションログ (中身は Git管理外)
├── src/                    # ソースコード
│   ├── deploy-commands.ts  # スラッシュコマンドの登録 (DB は :memory: を使う)
│   ├── clear-commands.ts   # スラッシュコマンドの削除
│   ├── config/             # 設定ファイル・環境変数定義
│   ├── core/               # アプリケーションのコア機能
│   ├── db/                 # データベースアクセス層
│   ├── features/           # 機能ごとの実装 (Feature層)
│   ├── lib/                # 汎用ユーティリティ
│   ├── scripts/            # 手動で実行するスクリプト (check_db.ts: DB の内容を表示)
│   └── index.ts            # エントリーポイント
├── tests/                  # テストコード
└── README.md               # プロジェクトトップページ
```

## src/ ディレクトリ詳細

### `src/config/`
環境変数の読み込みとバリデーションを行います。
- `env.ts`: Zod を使用して `process.env` を検証し、型安全な設定オブジェクトをエクスポートします。

### `src/core/`
Bot の基盤です。個々の機能（`src/features/`）には依存しません。
- `client.ts`: Discord Client の初期化と、機能の登録・開始・停止
- `registry.ts`: コマンドとハンドラーの登録。名前や接頭辞が重複していれば例外を投げる。接頭辞が完全に一致するハンドラーを選ぶ
- `custom-id.ts`: customId の組み立てと分解
- `replies.ts`: 複数の場所で使う、本人だけに見せる返答
- `shutdown.ts`: 終了処理の手順を1回だけ順に実行する
- `types.ts`: アプリケーション全体で使う型定義 (`Command`、`Feature`、ハンドラーなど)

### `src/db/`
SQLite データベースへのアクセスを管理します。
- `client.ts`: `openDatabase(path)`。接続を開き、マイグレーションを適用する
- `migrations.ts`: マイグレーションの一覧と適用（`PRAGMA user_version` でスキーマのバージョンを管理する）
- `repositories/`: データアクセスロジック (Repository Pattern)
- `types.ts`: DB に保存するデータの型
- `errors.ts`: DB 操作のエラー

### `src/features/`
Botの機能（Feature）ごとにディレクトリを分けて管理します。
登録する機能は `src/features/index.ts` の `createFeatures` に並べたものだけで、フォルダは走査しません。
詳細は [開発の規約](rules.md) を参照してください。

```
src/features/
├── misc/                 # 単発のコマンドや小規模な機能 (omikuji, ping, fetchなど)
│   ├── commands/         # スラッシュコマンド定義
│   ├── handlers/         # イベントの処理 (転送したメッセージの削除)
│   ├── services/         # 取得できるメッセージの判定
│   ├── constants.ts      # 定数定義 (入力の上限)
│   ├── index.ts          # 機能の組み立て（コマンドとイベントハンドラーの登録）
│   └── types.ts          # 型定義
└── remind/               # 大規模な機能 (リマインダー)
    ├── commands/         # スラッシュコマンド (remind)
    ├── subcommands/      # remind のサブコマンド (add, list, modify...)。commands/ に置くと単独のコマンドとして登録されるため分けている
    ├── components/       # UIコンポーネント (Embed, Button, Modalビルダー)
    ├── handlers/         # インタラクションハンドラー (ボタン/モーダル操作)
    ├── services/         # ビジネスロジック
    │   ├── reminder-service.ts  # 登録、編集、解除、参照
    │   ├── scheduler.ts         # 期限の監視と再送 (discord.js に依存しない)
    │   ├── notifier.ts          # Discord への送信と登録メッセージの更新
    │   ├── renderer.ts          # 一覧の取得と描画
    │   └── migration.ts         # reminders.json の取り込み
    ├── utils/            # 機能固有のユーティリティ
    ├── constants.ts      # 定数定義 (ID, カラー, タイマー, 表示制限)
    ├── types.ts          # 機能固有の型 (RemindDeps, Subcommand)
    └── index.ts          # 機能の組み立て（サービスを作り、コマンドとハンドラーに渡す）
    # ※ types.ts は feature 固有の型を定義する場合のみ作成する
    # ※ DB層の型 (Reminder 等) は @db/types から直接インポートする
```

### `src/lib/`
特定の機能に依存しない、共通の処理です。
- `logger.ts`: ログの出力とファイルへの記録
- `channel-permissions.ts`: チャンネルを閲覧、送信できるかの判定
- `parser/`: 日時の解析（文法は `EBNF.txt`）
- `format-date.ts`: 日時を日本時間の文字列にする
