/** テスト用の Notifier。呼び出しを記録し、send の結果を差し替えられる */
import { mock } from "bun:test";
import type { Reminder } from "@db/types";
import type { Notifier, SendResult } from "../../src/features/remind/types";

export function fakeNotifier(
    send: (reminder: Reminder) => Promise<SendResult> = async () => ({
        kind: "sent",
    }),
) {
    return {
        send: mock(send),
        showRegistered: mock(async (_reminder: Reminder) => {}),
        showSent: mock(async (_reminder: Reminder) => {}),
        showFailed: mock(async (_reminder: Reminder) => {}),
        showCancelled: mock(async (_reminder: Reminder) => {}),
    } satisfies Notifier;
}
