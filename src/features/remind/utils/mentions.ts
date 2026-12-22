/**
 * mentions.ts - 送信に権限が要るメンションの検出
 */

/** @everyone と @here */
const BROADCAST_MENTION_PATTERN = /@(?:everyone|here)/;
/** ロールへのメンション（<@&ロールID>） */
const ROLE_MENTION_PATTERN = /<@&(\d+)>/g;

/**
 * MentionEveryone 権限がないと送れないメンションを含むか
 * @param isRoleMentionable - ロールが誰でもメンションできる設定か。サーバーにないロールでは false を返すこと
 * @postcondition @everyone、@here、メンションを許可していないロールのいずれかを含むときだけ true
 */
export function hasRestrictedMention(
    message: string,
    isRoleMentionable: (roleId: string) => boolean,
): boolean {
    if (BROADCAST_MENTION_PATTERN.test(message)) return true;
    for (const [, roleId] of message.matchAll(ROLE_MENTION_PATTERN)) {
        if (roleId && !isRoleMentionable(roleId)) return true;
    }
    return false;
}
