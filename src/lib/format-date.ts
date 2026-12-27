/** 日時を表示するときのタイムゾーン */
const DISPLAY_TIME_ZONE = "Asia/Tokyo";

/**
 * 日時を日本時間の文字列にする
 * @param options 省略すると「2026/1/16 0:05:00」の形にする
 * @postcondition サーバーのタイムゾーンには依存しない
 */
export function formatDateTime(
    at: Date | number,
    options: Intl.DateTimeFormatOptions = {},
): string {
    return new Date(at).toLocaleString("ja-JP", {
        ...options,
        timeZone: DISPLAY_TIME_ZONE,
    });
}
