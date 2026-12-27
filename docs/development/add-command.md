# コマンドの追加方法 (Add Command)

新しい機能やコマンドを追加する際の手順とルールです。

## ディレクトリ選択のルール

機能の規模によって、配置する場所を決定してください。

1. **Misc (その他) 機能**: `src/features/misc/`
    - 1ファイルで完結するシンプルなコマンド（例: おみくじ、Ping、メッセージ取得）
    - 複雑な状態管理やデータベース操作を伴わないもの
    - **配置場所**: `src/features/misc/commands/` に `.ts` ファイルを作成

2. **独立した機能 (Feature)**: `src/features/[feature-name]/`
    - 複数のコマンド、データベース操作、UIコンポーネントを持つ規模の大きい機能（例: リマインダー）
    - **配置場所**: `src/features/` 直下に新しいディレクトリを作成

## 実装手順 (Miscの場合)

1. **コマンドファイルの作成**
   `src/features/misc/commands/my-command.ts` を作成します。

   ```typescript
   import {
       type ChatInputCommandInteraction,
       SlashCommandBuilder,
   } from "discord.js";

   const data = new SlashCommandBuilder()
       .setName("mycommand")
       .setDescription("サンプルのコマンドです");

   async function execute(interaction: ChatInputCommandInteraction) {
       await interaction.reply("Hello!");
   }

   export default { data, execute };
   ```

2. **機能への登録**
   `src/features/misc/index.ts` で作ったコマンドを import し、`commands` に加えます。
   フォルダを走査して自動で読み込む仕組みはないので、加えないと登録されません。

3. **デプロイ**
   ```bash
   bun run deploy --guild  # 開発用（即反映）
   ```

4. **ドキュメントの更新**
   `docs/features/misc.md` に使い方を書き、`README.md` の一覧に加えます。

## 実装手順 (Featureの場合)

1. **ディレクトリ作成**
   `src/features/new-feature/` を作成します。

2. **構成**
   以下のような構成を推奨します。
   ```
   src/features/new-feature/
   ├── commands/      # Slash Command
   ├── subcommands/   # サブコマンド (必要なとき)
   ├── handlers/      # Button/Modal/Select Handler
   ├── services/      # ロジック
   ├── components/    # UIコンポーネント (Embed, Button, Modal)
   ├── utils/         # 機能固有のユーティリティ
   ├── constants.ts   # 定数定義 (ID, カラー, タイマー等)
   ├── types.ts       # 型定義
   └── index.ts       # 機能の組み立て (Feature を返す関数)
   ```

3. **実装**
   `Command` インターフェース（`@core/types`）を実装したファイルを `commands/` に配置します。
   サービスや DB を使うコマンドとハンドラーは、依存を引数で受け取る関数にします。

4. **機能の登録**
   `index.ts` に `Feature` を返す関数を作り、`src/features/index.ts` の `createFeatures` に加えます。
   イベントリスナーやタイマーは `start(client)` で始め、`stop()` で止めます。

5. **デプロイとドキュメントの更新**
   Misc と同じようにコマンドを登録し、`docs/features/` に仕様書を加えます。
