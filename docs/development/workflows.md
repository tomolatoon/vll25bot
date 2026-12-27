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

## CI

Pull Request を作ると、GitHub Actions が次の3つを確かめます。手元でも事前に実行してください。

```bash
bunx biome ci ./src ./tests
bun run typecheck
bun test
```
