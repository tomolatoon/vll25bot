import { describe, expect, test } from "bun:test";
import { buildCustomId, parseCustomId } from "@core/custom-id";

describe("customId", () => {
    test("組み立てた customId を分解すると、元の値に戻る", () => {
        const customId = buildCustomId("remind_edit_modal", "r1", 3);
        expect(customId).toBe("remind_edit_modal:r1:3");
        expect(parseCustomId(customId)).toEqual({
            prefix: "remind_edit_modal",
            args: ["r1", "3"],
        });
        expect(parseCustomId("ping")).toEqual({ prefix: "ping", args: [] });
    });

    test("100文字までは組み立て、超えたら例外を投げる", () => {
        expect(buildCustomId("p", "x".repeat(98))).toHaveLength(100);
        expect(() => buildCustomId("p", "x".repeat(99))).toThrow("100文字");
    });

    test("区切り文字を含む値は、分解できなくなるので断る", () => {
        expect(() => buildCustomId("p", "a:b")).toThrow("「a:b」");
    });
});
