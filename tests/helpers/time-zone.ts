/** テストを始めたときのタイムゾーン。TZ が未設定のときは、OS の設定を使う */
const ORIGINAL_TIME_ZONE =
    process.env.TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone;

/** サーバーのタイムゾーンを変える。使ったあとは必ず restoreTimeZone で戻す */
export function setTimeZone(timeZone: string): void {
    process.env.TZ = timeZone;
}

/** サーバーのタイムゾーンを、テストを始めたときのものに戻す */
export function restoreTimeZone(): void {
    // undefined を代入すると文字列になり、削除しても元に戻らないため、名前を指定する
    process.env.TZ = ORIGINAL_TIME_ZONE;
}
