import { afterEach, expect, test } from "bun:test";
import { formatDateTime } from "@lib/format-date";
import { restoreTimeZone, setTimeZone } from "./helpers/time-zone";

afterEach(restoreTimeZone);

test.each(["UTC", "Asia/Tokyo", "America/New_York"])(
    "サーバーのタイムゾーンが %s でも日本時間で表示する",
    (timeZone) => {
        setTimeZone(timeZone);
        const at = new Date("2026-01-16T00:05:00+09:00");
        expect(formatDateTime(at)).toBe("2026/1/16 0:05:00");
        expect(formatDateTime(at.getTime())).toBe("2026/1/16 0:05:00");
    },
);
