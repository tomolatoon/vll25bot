# トランザクションと楽観的ロック

vll25bot におけるトランザクション処理と楽観的ロック（Optimistic Locking）の実装について説明します。

## 概要

Phase 2 の実装により、以下の機能が追加されました：

- **トランザクション処理**: 複数のDB操作を原子的に実行
- **楽観的ロック**: 同時更新時の競合検出とデータ整合性の保証

これにより、複数ユーザーが同時にリマインダーを操作しても、データの整合性が保たれます。

---

## トランザクション処理

### 概要

トランザクションは、複数のデータベース操作を「全て成功」または「全て失敗」のいずれかにまとめる仕組みです。

### 実装

**ファイル**: `src/db/repositories/reminder-repository.ts`

```typescript
export class ReminderRepository {
    /**
     * トランザクション内で複数のDB操作を実行する
     * @param fn - トランザクション内で実行する関数
     * @returns 関数の戻り値
     * @throws トランザクション内でエラーが発生した場合、ロールバックして例外をスロー
     */
    public transaction<T>(fn: () => T): T {
        return this.db.transaction(fn)();
    }
}
```

### 使用例

#### 基本的な使い方

```typescript
// 複数の操作を原子的に実行
repository.transaction(() => {
    repository.update(id1, { message: "更新1" });
    repository.update(id2, { message: "更新2" });
    // 両方成功するか、両方失敗するか
});
```

#### エラーハンドリング

```typescript
try {
    const result = repository.transaction(() => {
        const reminder1 = repository.update(id1, { ... });
        const reminder2 = repository.update(id2, { ... });
        return { reminder1, reminder2 };
    });

    console.log("トランザクション成功:", result);
} catch (error) {
    console.error("トランザクション失敗（ロールバック済み）:", error);
}
```

#### 実用例: 複数リマインダーの一括移動

```typescript
function moveRemindersToChannel(
    guildId: string,
    oldChannelId: string,
    newChannelId: string
): number {
    return repository.transaction(() => {
        const reminders = repository.findAll({
            guildId,
            channelId: oldChannelId
        });

        let count = 0;
        for (const reminder of reminders) {
            repository.update(reminder.id, {
                channelId: newChannelId
            });
            count++;
        }

        return count;
    });
}
```

### トランザクションの仕組み

1. `transaction()` メソッドが呼ばれると、SQLite の `BEGIN TRANSACTION` が実行される
2. 関数内の全ての操作が成功すれば、`COMMIT` が実行される
3. いずれかの操作が失敗すれば、`ROLLBACK` が実行され、全ての変更が取り消される

---

## 楽観的ロック (Optimistic Locking)

### 概要

楽観的ロックは、同時更新時の競合を検出する仕組みです。各レコードに `version` カラムを持たせ、更新時にバージョン番号をチェックすることで、競合を検出します。

### 仕組み

```
┌────────────────────────────────────────────────────────────┐
│ ユーザーA                    ユーザーB                      │
├────────────────────────────────────────────────────────────┤
│ 1. リマインダー取得          1. リマインダー取得            │
│    { id: "123", version: 0 }    { id: "123", version: 0 }  │
│                                                              │
│ 2. 編集開始                  2. 編集開始                    │
│    message: "会議" → "重要"     remindAt: 10:00 → 11:00    │
│                                                              │
│ 3. 更新実行 ✅                                              │
│    UPDATE ... WHERE id=123                                  │
│    AND version=0                                            │
│    SET version=1                                            │
│                                                              │
│                             4. 更新実行 ❌                   │
│                                UPDATE ... WHERE id=123      │
│                                AND version=0  ← 一致しない！│
│                                → 競合として断る             │
└────────────────────────────────────────────────────────────┘
```

### 実装

#### データベーススキーマ

```sql
CREATE TABLE reminders (
    -- ... 他のカラム ...
    version INTEGER NOT NULL DEFAULT 0
);
```

#### 画面を開いた時点の version を渡す

編集モーダルの customId に、開いた時点の `version` を入れます。

```
remind_edit_modal:<リマインダーの ID>:<version>
```

`version` のない古いモーダルが送信されたら、何も変えずに、開き直すように返答します。

#### Service 層で照合する

**ファイル**: `src/features/remind/services/reminder-service.ts`

```typescript
const result = await reminderService.edit(
    actorOf(interaction),
    reminderId,
    { message: newMessage, remindAt },
    expectedVersion,
);
if (!result.ok) {
    // 競合していれば result.reason は "conflict"
    await interaction.editReply({ content: `❌ ${describeFailure(result.reason)}` });
    return;
}
```

- `edit()` は現在の `version` が `expectedVersion` と違えば `conflict` を返し、何も変えません。
- `expectedVersion` を省略すると照合しません。画面を開いて待つ時間がない `/remind modify` では省略します。
- `version` は内容を編集したときにだけ増えます。送信、再送の予約、登録メッセージの場所の保存では増えないので、編集画面を開いている間に再送待ちになっても競合にはなりません。

#### Repository 層

`update()` は読み込みと書き込みを続けて行い、`WHERE id = ? AND version = ?` で更新します。1つのプロセスの中では途中にほかの処理が割り込まないため、ここで競合することはほとんどありません。別のプロセスが書き換えた場合などに更新した行が0件になると `ConcurrencyError` を投げ、`edit()` がそれを `conflict` に変えます。

### 楽観的ロックのメリット

✅ **競合検出**: 同時更新時に片方の変更が失われるのを防ぐ
✅ **デッドロック回避**: 悲観的ロックと異なり、ロック待ちが発生しない
✅ **パフォーマンス**: 読み取り操作にロックが不要
✅ **ユーザー体験**: 競合時に適切なフィードバック

### 楽観的ロックのデメリット

❌ **競合頻度が高い場合**: 頻繁に競合が発生すると、リトライが必要になる
❌ **実装の複雑さ**: エラーハンドリングが必要

vll25bot のような Discord Bot では、同じリマインダーを複数ユーザーが同時に編集することは稀なため、楽観的ロックが適しています。

---

## テスト

### 楽観的ロックのテスト例

`tests/reminder-service.test.ts` の「開いたあとに変わったリマインダーは上書きしない」を参照してください。

### トランザクションのテスト例

```typescript
test("トランザクション: エラー時にロールバック", () => {
    const repository = new ReminderRepository(openDatabase(":memory:"));

    // リマインダーを2つ作成
    const reminder1 = repository.create({ ... });
    const reminder2 = repository.create({ ... });

    try {
        repository.transaction(() => {
            repository.update(reminder1.id, { message: "更新1" });

            // 意図的にエラーを発生させる
            throw new Error("テストエラー");

            repository.update(reminder2.id, { message: "更新2" });
        });
    } catch (error) {
        // エラーをキャッチ
    }

    // 両方のリマインダーが元のまま（ロールバックされている）
    const check1 = repository.findById(reminder1.id);
    const check2 = repository.findById(reminder2.id);

    expect(check1?.message).not.toBe("更新1");
    expect(check2?.message).not.toBe("更新2");
});
```

---

## ベストプラクティス

### トランザクションの使用

- ✅ **複数の操作を原子的に実行したい場合**に使用
- ✅ **短時間で完了する操作**に限定（長時間のロックを避ける）
- ❌ **単一の操作**には不要（オーバーヘッドが増える）

### 楽観的ロックの使用

- ✅ **ユーザーからの入力を受け付ける更新操作**で使用
- ✅ **競合時にはユーザーに適切なエラーメッセージを表示**
- ❌ **競合頻度が非常に高い場合**は悲観的ロックを検討

### エラーハンドリング

- ✅ 競合は `Result` の `conflict` で受け取り、`describeFailure()` でユーザーに見せる文に変える
- ✅ エラーメッセージは具体的に（「更新済み」「再読み込みが必要」など）
- ✅ ログには競合の詳細を記録（デバッグ用）

---

## 関連ドキュメント

- [データベース設計](database.md)
- [アーキテクチャルール](rules.md)
- [エラーハンドリング](../features/remind.md#エラーハンドリング)
