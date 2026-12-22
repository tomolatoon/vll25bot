/**
 * custom-id.ts - ボタン、セレクトメニュー、モーダルの customId の組み立てと分解
 *
 * 形は `接頭辞:引数1:引数2:...` とする。
 */

/** customId の最大文字数（Discord の上限） */
const CUSTOM_ID_MAX_LENGTH = 100;
const SEPARATOR = ":";

/**
 * customId を組み立てる
 * @postcondition parseCustomId で同じ接頭辞と引数に戻せる
 * @throws 100文字を超えるか、値に区切り文字が含まれるとき
 */
export function buildCustomId(
    prefix: string,
    ...args: (string | number)[]
): string {
    const parts = [prefix, ...args.map(String)];
    const invalid = parts.find((part) => part.includes(SEPARATOR));
    if (invalid !== undefined) {
        throw new Error(
            `customId の値「${invalid}」に「${SEPARATOR}」は使えません`,
        );
    }
    const customId = parts.join(SEPARATOR);
    if (customId.length > CUSTOM_ID_MAX_LENGTH) {
        throw new Error(
            `customId が${CUSTOM_ID_MAX_LENGTH}文字を超えています: ${customId}`,
        );
    }
    return customId;
}

/** customId を接頭辞と引数に分ける */
export function parseCustomId(customId: string): {
    prefix: string;
    args: string[];
} {
    const [prefix = "", ...args] = customId.split(SEPARATOR);
    return { prefix, args };
}
