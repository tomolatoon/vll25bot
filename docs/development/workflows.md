# ワークフロー (Workflows)

開発時のテスト、静的解析、フォーマットの手順です。

## 静的解析 (Lint)

コードの品質を保つため、Biome を使用しています。
コミット前に必ず実行してください。

```bash
# 問題の検出
bun lint

# 自動修正可能な問題の修正
bun lint-fix
```

## フォーマット (Format)

コードスタイルを統一します。

```bash
bun format
```

## テスト (Test)

Bun のテストランナーを使用しています。

```bash
# 全テストの実行
bun test

# 特定のファイルのテスト
bun test tests/date-parser.test.ts
```

## コミットメッセージ

[Conventional Commits](https://www.conventionalcommits.org/) に従ってください。

| プレフィックス | 用途 |
| --- | --- |
| `feat:` | 新機能 |
| `fix:` | バグ修正・機能変更を伴う修正 |
| `lint:` | lint についての修正（`lint&fix:` もよく用いる） |
| `refac:` | コードの再構築（狭義リファクタリング．動作変更なし） |
| `rec:` | コードの再構築（広義リファクタリング．動作変更あり） |
| `docs:` | ドキュメントの変更のみ |
| `chore:` | 小さな変更（他のプレフィックスに該当しないもの） |

## ブランチ

| ブランチ | 用途 |
| --- | --- |
| `main` | リリース済みのコード。本番の Bot で使う |
| `develop` | 次のリリースに入れる変更をまとめる |
| `feat/...`、`fix/...`、`docs/...` など | 1つの変更。`develop` から作る |

`main` と `develop` には直接 push できません。変更は Pull Request で入れ、作業用のブランチは `develop` に向けてください。

## リリース

1. `develop` に向けた Pull Request で、次の3つを新しいバージョンに合わせます。
   - `docs/history.md` に変更の内容を加える
   - `README.md` の「バージョン」を書き換える
   - `package.json` の `version` を書き換える
2. `develop` から `main` への Pull Request を `vX.Y.Z` という題で作り、CI が成功したらマージします。
3. `main` のマージコミットに `vX.Y.Z` のタグを付け、同じ名前で GitHub のリリースを作ります。本文は `docs/history.md` の内容と同じにします。
4. 本番の Bot を[運用ガイドの手順](../operation/service.md#更新)で更新します。

## CI

Pull Request を作ったときと、`main` か `develop` が更新されたときに、GitHub Actions が次の3つを確かめます。手元でも事前に実行してください。

```bash
bunx biome ci ./src ./tests
bun run typecheck
bun test
```
