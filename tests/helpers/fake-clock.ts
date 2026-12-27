/** テスト用の時計。advance で時刻を進めたときだけタイマーが発火する */
import type { Clock } from "../../src/features/remind/services/scheduler";

export class FakeClock implements Clock {
    private readonly timers = new Map<
        number,
        { at: number; callback: () => void }
    >();
    private lastHandle = 0;

    constructor(private current: number) {}

    now(): number {
        return this.current;
    }

    setTimeout(callback: () => void, delayMs: number): number {
        this.lastHandle++;
        this.timers.set(this.lastHandle, {
            at: this.current + delayMs,
            callback,
        });
        return this.lastHandle;
    }

    clearTimeout(handle: unknown): void {
        this.timers.delete(handle as number);
    }

    /** 待っているタイマーの数 */
    get pendingCount(): number {
        return this.timers.size;
    }

    /**
     * 時刻を進め、期限が来たタイマーを早い順に発火する
     * @postcondition 発火で始まった非同期処理も、外部を待たない範囲で終わっている
     */
    async advance(durationMs: number): Promise<void> {
        const target = this.current + durationMs;
        await flush();
        for (;;) {
            const next = [...this.timers]
                .filter(([, timer]) => timer.at <= target)
                .sort(([, a], [, b]) => a.at - b.at)[0];
            if (!next) break;
            const [handle, timer] = next;
            this.timers.delete(handle);
            this.current = Math.max(this.current, timer.at);
            timer.callback();
            await flush();
        }
        this.current = target;
    }
}

/** 待っている Promise の続きをすべて実行する */
export function flush(): Promise<void> {
    return new Promise((resolve) => setImmediate(resolve));
}
