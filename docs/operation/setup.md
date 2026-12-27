# セットアップガイド

## 必要要件
- [Bun](https://bun.sh/)（v1.3.10 で動作を確認しています）
- Discord アカウント

## 1. Discord Developer Portal での設定
1. [Discord Developer Portal](https://discord.com/developers/applications) にアクセス
2. 「New Application」をクリックしてアプリを作成
3. **Bot** セクションで Token を発行し、コピー
4. **Bot > Privileged Gateway Intents** で **Message Content Intent** を有効化（無効のままでは起動に失敗します）
5. **Installation > Default Install Settings > Guild Install** で次の Scopes と Permissions を設定
   - **Scopes**: `bot`, `applications.commands`
   - **Permissions**: 次の表のとおり
6. **Installation > Install Link** の URL を開き、Bot をサーバーに招待

| Permissions | 使う場面 |
| --- | --- |
| View Channels | チャンネルとメッセージの取得 |
| Send Messages、Send Messages in Threads | リマインダーの送信、`/kanwa`、`/fetch` |
| Embed Links | リマインダーの登録メッセージの表示 |
| Read Message History | `/fetch` と、登録メッセージの更新 |
| Add Reactions | `/fetch` で転送したメッセージに付ける、削除用のリアクション |
| Mention Everyone | `@everyone`、`@here`、メンションを許可していないロールを含むリマインダーの通知 |

Token は Bot を操作できる鍵です。ほかの人に見せたり、コミットしたりしないでください。漏れたときや分からなくなったときは、**Bot** セクションの「Reset Token」で再発行します。古い Token は使えなくなります。

## 2. 環境構築
リポジトリをクローンし、依存関係をインストールします。

```bash
git clone https://github.com/tomolatoon/vll25bot.git
cd vll25bot
bun install
```

## 3. 環境変数の設定
`.env.example` をコピーして `.env` を作成します。

```bash
cp .env.example .env
```

`.env` を編集し、次の値を設定します。

| 名前 | 必須 | 内容 |
| --- | --- | --- |
| `DISCORD_TOKEN` | はい | Bot の Token |
| `CLIENT_ID` | コマンドの登録と削除に必要 | **General Information** の Application ID |
| `GUILD_ID` | `--guild` での登録と削除に必要 | 開発用サーバーの ID |
| `LOG_RETENTION_DAYS` | いいえ | ログのファイルを残す日数（既定値は `7`） |
| `DATABASE_PATH` | いいえ | SQLite のファイルのパス（既定値は `reminders.db`） |

サーバーの ID は Discord の設定で開発者モードを有効にし、サーバーのアイコンを右クリックするとコピーできます。

## 4. コマンドの登録 (デプロイ)
Discord にスラッシュコマンドを登録します。詳しくは[コマンドの管理](command.md)を参照してください。

```bash
# 開発用: ギルドコマンドとして登録 (即座に反映)
bun run deploy --guild

# 本番用: グローバルコマンドとして登録 (反映に時間がかかる場合あり)
bun run deploy --global
```

## 5. 起動

```bash
# 開発モード (ファイルを変更すると自動で再起動)
bun dev

# 本番モード
bun start
```

どちらも Ctrl+C で停止します。起動すると `reminders.db` と `logs/` が作られます。

サーバーで常に動かす方法と、停止や更新の手順は[運用ガイド](service.md)を参照してください。
