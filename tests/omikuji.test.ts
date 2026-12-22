import { afterEach, expect, mock, setSystemTime, test } from "bun:test";
import type { ChatInputCommandInteraction, EmbedBuilder } from "discord.js";
import omikuji from "../src/features/misc/commands/omikuji";
import { restoreTimeZone, setTimeZone } from "./helpers/time-zone";

afterEach(() => {
    setSystemTime();
    restoreTimeZone();
});

test("サーバーが UTC でも、日本の日付を表示する", async () => {
    setTimeZone("UTC");
    setSystemTime(new Date("2026-01-16T03:00:00+09:00"));
    const reply = mock(async (_payload: { embeds: EmbedBuilder[] }) => {});
    await omikuji.execute({ reply } as unknown as ChatInputCommandInteraction);
    const [embed] = reply.mock.calls[0]?.[0].embeds ?? [];
    expect(embed?.toJSON().footer?.text).toBe("2026年1月16日");
});
