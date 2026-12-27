# 運用ガイド

本番の Bot を起動、停止、更新する手順です。systemd が動く Linux で、Bot をユーザーサービスとして動かす場合について説明します。初めて動かすときは、先に[サービスの作成](#サービスの作成)を済ませてください。

コマンドは Bot を動かすサーバーで実行します。ユーザーサービスなので `sudo` は付けません。

## 起動と停止

| 操作 | コマンド |
| --- | --- |
| 起動 | `systemctl --user start vll25bot` |
| 停止 | `systemctl --user stop vll25bot` |
| 再起動 | `systemctl --user restart vll25bot` |
| 状態の確認 | `systemctl --user status vll25bot` |
| 自動起動を有効にして起動 | `systemctl --user enable --now vll25bot` |
| 自動起動を無効にして停止 | `systemctl --user disable --now vll25bot` |

開発用の Bot を操作するときは、`vll25bot` を `vll25bot-dev` に変えてください。

- `stop` で止めても自動起動の設定は残るので、サーバーを再起動すると Bot も起動します。止めたままにするときは `disable --now` を使ってください。
- `.env` は起動するときに読み込みます。書き換えたら再起動してください。
- 停止するときは送信中のリマインダーを最大10秒待ってから終了します。
- 停止中に日時が過ぎたリマインダーは、次に起動したときに送信します。

## ログ

```bash
# 最近の50行を見る
journalctl --user -u vll25bot -n 50

# 新しいログを表示し続ける（Ctrl+C で終わる）
journalctl --user -u vll25bot -f
```

同じ内容が `logs/app_<起動した日時>.log` にも残ります。最後の書き込みから `LOG_RETENTION_DAYS`（既定値は7日）を過ぎたファイルは、次に起動したときに削除します。

## 更新

1. 新しいコードと依存関係を取り込みます。

   ```bash
   cd ~/vll25bot
   git pull --ff-only
   bun install --frozen-lockfile
   ```

2. コマンドの名前、説明、引数が変わったバージョンでは、コマンドを登録し直します。

   ```bash
   bun run deploy --global
   ```

3. 再起動し、`オンラインになりました` とログに出ることを確かめます。

   ```bash
   systemctl --user restart vll25bot
   journalctl --user -u vll25bot -n 20
   ```

DB の列などが変わるバージョンでは、起動するときに自動でマイグレーションを適用します。適用する前の DB は `reminders.db.v<番号>.bak` に残ります。

`ssh サーバー "bun ..."` の形で実行して `bun` が見つからないときは、`~/.bun/bin/bun` と書いてください。

### 前のバージョンに戻すとき

停止してから、戻したいバージョンのタグに切り替えます。DB の行を先に削除しなければならないことがあるので、起動する前に[データベース設計の説明](../development/database.md#前のバージョンに戻すとき)を確認してください。

```bash
systemctl --user stop vll25bot
cd ~/vll25bot
git switch --detach v2.0.0
bun install --frozen-lockfile
bun run deploy --global
systemctl --user start vll25bot
```

最新のバージョンに戻るときは、`git switch main` を実行してから[更新](#更新)の手順を行います。

## DB の確認とバックアップ

登録されているリマインダーを一覧で表示します。本文も画面とログに出ます。

```bash
cd ~/vll25bot
bun run src/scripts/check_db.ts
```

バックアップを取るときは、Bot を止めてから DB のファイルをコピーします。

```bash
systemctl --user stop vll25bot
cp ~/vll25bot/reminders.db ~/vll25bot/reminders.db.$(date +%Y%m%d).bak
systemctl --user start vll25bot
```

## 本番と開発の分け方

本番と開発では、フォルダと Discord のアプリを分けます。DB とログはフォルダごとに作られます。

| | 本番 | 開発 |
| --- | --- | --- |
| フォルダ | `~/vll25bot` | `~/vll25bot-dev` |
| ブランチ | `main` | `develop` |
| サービス | `vll25bot` | `vll25bot-dev` |
| コマンドの登録 | `bun run deploy --global` | `bun run deploy --guild` |

同じトークンの Bot を2つ同時に動かさないでください。1つの操作を両方が処理しようとして、エラーになります。

## サービスの作成

1. リポジトリを clone し、[セットアップガイド](setup.md)の「コマンドの登録」までを済ませます。開発用は `-b develop` を付けて `~/vll25bot-dev` に clone します。

   ```bash
   git clone -b main https://github.com/tomolatoon/vll25bot.git ~/vll25bot
   ```

2. ほかのユーザーが `.env` や DB を読めないようにします。

   ```bash
   chmod 700 ~/vll25bot
   chmod 600 ~/vll25bot/.env
   ```

3. `~/.config/systemd/user/vll25bot.service` を次の内容で作ります。開発用は `vll25bot-dev.service` とし、`%h/vll25bot` を `%h/vll25bot-dev` に変えます。

   ```ini
   [Unit]
   Description=vll25bot (production, main)
   # .env を用意するまでは起動しない
   AssertPathExists=%h/vll25bot/.env
   StartLimitIntervalSec=600
   StartLimitBurst=10

   [Service]
   # DB とログを自分だけが読めるように作る
   UMask=0077
   WorkingDirectory=%h/vll25bot
   ExecStart=%h/.bun/bin/bun run src/index.ts
   # 日時をサーバーのタイムゾーンで解釈する v2.0.0 以前でも、日本時間で動かす
   Environment=TZ=Asia/Tokyo
   Restart=on-failure
   RestartSec=15
   # 送信中のリマインダーを待ってから終了させる
   TimeoutStopSec=30

   [Install]
   WantedBy=default.target
   ```

4. ログアウトしても動き続けるようにします。サーバーごとに1回だけ実行します。

   ```bash
   loginctl enable-linger
   ```

5. サービスを読み込み、起動します。

   ```bash
   systemctl --user daemon-reload
   systemctl --user enable --now vll25bot
   ```

## 起動しないとき

エラーで終了したときは、15秒後に自動で起動し直します。10分間に10回起動しても失敗が続くと、そこで止まります。原因を直してから、失敗の記録を消して起動してください。

```bash
systemctl --user reset-failed vll25bot
systemctl --user start vll25bot
```

| ログか `status` の表示 | 確かめること |
| --- | --- |
| `Assertion failed` | フォルダに `.env` があるか |
| `環境変数が不正です` | `.env` に `DISCORD_TOKEN` があるか、`LOG_RETENTION_DAYS` が正の整数か |
| `アプリケーションの起動に失敗しました` | トークンが正しいか、Message Content Intent が有効か |
| `データベースを開けませんでした` | `DATABASE_PATH` のフォルダがあり、書き込めるか |

オンラインなのにコマンドが表示されないときは、[コマンドの管理](command.md)を参照して登録し直してください。
