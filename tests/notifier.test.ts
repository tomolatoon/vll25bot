import { describe, expect, mock, test } from "bun:test";
import type { Reminder } from "@db/types";
import { type Client, RESTJSONErrorCodes } from "discord.js";
import { DiscordNotifier } from "../src/features/remind/services/notifier";
import { apiError } from "./helpers/fake-discord";
import { reminderOf } from "./helpers/reminder";

const REPLY = { replyMessageId: "reply", replyChannelId: "reply-channel" };

/** 送信か編集の内容を JSON にして返す */
type Payload = {
    embeds: { toJSON(): unknown }[];
    components: { toJSON(): unknown }[];
};

function setup(
    options: {
        sendError?: unknown;
        editError?: unknown;
        channel?: unknown;
    } = {},
) {
    const send = mock(async (_payload: unknown) => {
        if (options.sendError) throw options.sendError;
        return {};
    });
    const edit = mock(async (_payload: Payload) => {
        if (options.editError) throw options.editError;
        return {};
    });
    const channel =
        "channel" in options
            ? options.channel
            : {
                  name: "channel",
                  isSendable: () => true,
                  isTextBased: () => true,
                  send,
                  messages: { fetch: async () => ({ edit }) },
              };
    const notifier = new DiscordNotifier();
    notifier.connect({
        channels: { fetch: async () => channel },
    } as unknown as Client);
    return { notifier, send, edit };
}

/** 書き換えた登録メッセージの内容を文字列で返す */
function editedText(edit: ReturnType<typeof setup>["edit"]): string {
    const payload = edit.mock.calls[0]?.[0];
    return JSON.stringify([
        payload?.embeds.map((e) => e.toJSON()),
        payload?.components.map((c) => c.toJSON()),
    ]);
}

describe("リマインダーの送信", () => {
    test("登録時に確認したメンションと、重複を防ぐ nonce を付けて送る", async () => {
        const { notifier, send } = setup();
        const result = await notifier.send(
            reminderOf({
                id: "12345678-90ab-cdef-1234-567890abcdef",
                message: "@everyone 集合",
            }),
        );
        expect(result).toEqual({ kind: "sent" });
        expect(send).toHaveBeenCalledWith({
            content: "@everyone 集合",
            allowedMentions: { parse: ["users", "roles", "everyone"] },
            nonce: "1234567890abcdef123456789",
            enforceNonce: true,
        });
    });

    test.each([
        RESTJSONErrorCodes.UnknownChannel,
        RESTJSONErrorCodes.MissingAccess,
        RESTJSONErrorCodes.MissingPermissions,
        RESTJSONErrorCodes.InvalidFormBodyOrContentType,
    ])("API のエラー %d は再送しない失敗にする", async (code) => {
        const { notifier } = setup({ sendError: apiError(code) });
        expect((await notifier.send(reminderOf())).kind).toBe("permanent");
    });

    test("それ以外の API のエラーと通信エラーは再送する", async () => {
        for (const sendError of [apiError(0), new Error("ECONNRESET")]) {
            const { notifier } = setup({ sendError });
            expect((await notifier.send(reminderOf())).kind).toBe("retryable");
        }
    });

    test("送信先がないか、送信できない種類なら再送しない失敗にする", async () => {
        for (const channel of [null, { isSendable: () => false }]) {
            const { notifier } = setup({ channel });
            expect((await notifier.send(reminderOf())).kind).toBe("permanent");
        }
    });

    test("接続する前の送信は再送する", async () => {
        const result = await new DiscordNotifier().send(reminderOf());
        expect(result.kind).toBe("retryable");
    });
});

describe("登録メッセージの表示の更新", () => {
    const failed: Reminder = reminderOf({
        ...REPLY,
        status: "failed",
        lastError: "送信先のチャンネルが見つかりません。",
    });

    test("失敗したら、理由と編集と解除のボタンを表示する", async () => {
        const { notifier, edit } = setup();
        await notifier.showFailed(failed);
        const text = editedText(edit);
        expect(text).toContain("送信先のチャンネルが見つかりません。");
        expect(text).toContain("remind_edit:r1");
        expect(text).toContain("remind_cancel:r1");
    });

    test("送信したら、ボタンを外す", async () => {
        const { notifier, edit } = setup();
        await notifier.showSent(reminderOf(REPLY));
        expect(edit.mock.calls[0]?.[0].components).toEqual([]);
        expect(editedText(edit)).toContain("リマインダーを送信しました");
    });

    test("編集したら登録済みの表示に、解除したら解除済みの表示にする", async () => {
        const registered = setup();
        await registered.notifier.showRegistered(reminderOf(REPLY));
        expect(editedText(registered.edit)).toContain(
            "リマインダーを登録しました",
        );

        const cancelled = setup();
        await cancelled.notifier.showCancelled(reminderOf(REPLY));
        expect(editedText(cancelled.edit)).toContain(
            "このリマインダーは解除されました",
        );
    });

    test("登録メッセージの場所がなければ何もしない", async () => {
        const { notifier, edit } = setup();
        await notifier.showRegistered(reminderOf());
        expect(edit).not.toHaveBeenCalled();
    });

    test("更新に失敗しても例外を投げない", async () => {
        const { notifier, edit } = setup({
            editError: apiError(RESTJSONErrorCodes.UnknownMessage),
        });
        await notifier.showCancelled(reminderOf(REPLY));
        expect(edit).toHaveBeenCalledTimes(1);
    });
});
