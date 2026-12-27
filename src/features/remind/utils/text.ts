/**
 * text.ts - 表示用の文字列の切り詰め
 */

/** UTF-16 の上位サロゲート（絵文字などの前半）の範囲 */
const HIGH_SURROGATE_PATTERN = /[\uD800-\uDBFF]$/;

/**
 * 文字列を指定した長さ以内に切り詰める
 * @precondition maxLength は0以上の整数である
 * @postcondition 結果の length は maxLength 以下で、サロゲートペアを途中で分けない
 */
export function truncateText(text: string, maxLength: number): string {
    if (text.length <= maxLength) return text;
    const head = text.substring(0, maxLength);
    // 末尾が上位サロゲートだけになると、Discord が不正な文字列として断るため取り除く
    return HIGH_SURROGATE_PATTERN.test(head) ? head.slice(0, -1) : head;
}
