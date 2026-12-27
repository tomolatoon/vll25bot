import { describe, expect, test } from "bun:test";
import { CustomClient } from "@core/client";

describe("メンションの設定", () => {
    test("Bot の既定ではユーザーへのメンションだけを許可する", () => {
        const client = new CustomClient();
        expect(client.options.allowedMentions).toEqual({ parse: ["users"] });
        client.destroy();
    });
});
