/**
 * date-parser.ts - 日時の文字列の解析
 *
 * 文字列を解析して「どの日の何時か」か「現在から何ミリ秒後か」を求め、そのあとで実際の日時を決める。
 * 日付は常に日本時間で扱い、サーバーのタイムゾーンには依存しない。
 *
 * 文法の定義は src/lib/parser/EBNF.txt を参照。
 */
import {
    type Parser,
    cat,
    char,
    eof,
    integer,
    map,
    opt,
    or,
    rep,
    str,
} from "./combinator";

// ─── 日付の計算 ───

/** 日本時間の年月日。month は1から始まる */
interface CalendarDate {
    year: number;
    month: number;
    day: number;
}

interface ClockTime {
    hour: number;
    minute: number;
    second: number;
}

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;
/** 日本時間と UTC の差。夏時間はない */
const JST_OFFSET_MS = 9 * HOUR_MS;
const MONTHS_PER_YEAR = 12;
const DAYS_PER_WEEK = 7;
const MAX_HOUR = 23;
const MAX_MINUTE = 59;
const MAX_SECOND = 59;
/** 指定できる最後の年 */
const MAX_YEAR = 9999;
/** 2月29日が次に来るまでの最長の年数（1896年と1904年の間のように、8年空くことがある） */
const MAX_YEARS_TO_LEAP_DAY = 8;
/** 31日が次に来るまでの最長の月数 */
const MAX_MONTHS_TO_DAY = 2;

const MIDNIGHT: ClockTime = { hour: 0, minute: 0, second: 0 };

// 以下の計算では、日本時間の年月日を UTC の年月日とみなして Date に渡す

function calendarDateOf(date: Date): CalendarDate {
    return {
        year: date.getUTCFullYear(),
        month: date.getUTCMonth() + 1,
        day: date.getUTCDate(),
    };
}

function daysInMonth(year: number, month: number): number {
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** 月曜日を0とする曜日の番号 */
function weekdayOf({ year, month, day }: CalendarDate): number {
    const sundayBased = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    return (sundayBased + DAYS_PER_WEEK - 1) % DAYS_PER_WEEK;
}

/** 日付を n だけ進める。結果が範囲の外になることがあるので、使う前に isReal で確かめる */
type Shift = (from: CalendarDate, n: number) => CalendarDate;

const addDays: Shift = ({ year, month, day }, n) =>
    calendarDateOf(new Date(Date.UTC(year, month - 1, day + n)));

const addWeeks: Shift = (from, n) => addDays(from, n * DAYS_PER_WEEK);

/** 該当する日がない月では、その月の末日にする */
const addMonths: Shift = (from, n) => {
    const months = from.year * MONTHS_PER_YEAR + (from.month - 1) + n;
    const year = Math.floor(months / MONTHS_PER_YEAR);
    const month = (months % MONTHS_PER_YEAR) + 1;
    return { year, month, day: Math.min(from.day, daysInMonth(year, month)) };
};

const addYears: Shift = (from, n) => addMonths(from, n * MONTHS_PER_YEAR);

function isReal({ year, month, day }: CalendarDate): boolean {
    return (
        year <= MAX_YEAR &&
        month >= 1 &&
        month <= MONTHS_PER_YEAR &&
        day >= 1 &&
        day <= daysInMonth(year, month)
    );
}

function isValidTime({ hour, minute, second }: ClockTime): boolean {
    return hour <= MAX_HOUR && minute <= MAX_MINUTE && second <= MAX_SECOND;
}

function toDate(date: CalendarDate, time: ClockTime): Date {
    return new Date(
        Date.UTC(
            date.year,
            date.month - 1,
            date.day,
            time.hour,
            time.minute,
            time.second,
        ) - JST_OFFSET_MS,
    );
}

// ─── 解析の結果 ───

/** 今日から、候補の日付を早い順に求める */
type DateCandidates = (today: CalendarDate) => CalendarDate[];

type Expression =
    | { kind: "elapsed"; ms: number }
    | { kind: "clock"; candidates: DateCandidates; time: ClockTime };

const shiftBy =
    (shift: Shift, n: number): DateCandidates =>
    (today) => [shift(today, n)];

/** 0 から max までの整数 */
const upTo = (max: number): number[] =>
    Array.from({ length: max + 1 }, (_, i) => i);

// ─── 基本のパーサ ───

/** 表の語のどれかに一致し、対応する値を返す。先に書いた語を優先する */
const words = <T>(table: Record<string, T>): Parser<T> =>
    or(
        Object.entries(table).map(([word, value]) =>
            map(str(word), () => value),
        ),
    );

const space = or([char(" "), char("　"), char("\t")]);
const spaces = rep(space, 1);
const optSpaces = rep(space);
const dateSeparator = or([char("/"), char("-")]);

// ─── 時刻 ───

/** <ClockTime> */
const clockTime: Parser<ClockTime> = or([
    map(
        cat([integer, char(":"), integer, char(":"), integer]),
        ([hour, , minute, , second]) => ({ hour, minute, second }),
    ),
    map(cat([integer, char(":"), integer]), ([hour, , minute]) => ({
        hour,
        minute,
        second: 0,
    })),
    map(
        cat([integer, char("時"), integer, char("分")]),
        ([hour, , minute]) => ({ hour, minute, second: 0 }),
    ),
    map(cat([integer, char("時")]), ([hour]) => ({
        hour,
        minute: 0,
        second: 0,
    })),
]);

// ─── 経過時間 ───

/** <TimeOffset> */
const elapsedTime: Parser<Expression> = or([
    map(
        cat([
            integer,
            words({ 時間: HOUR_MS, 分: MINUTE_MS, 秒: SECOND_MS }),
            opt(char("間")),
            char("後"),
        ]),
        ([n, unit]) => ({ kind: "elapsed", ms: n * unit }),
    ),
    map(
        cat([
            integer,
            optSpaces,
            words({ hour: HOUR_MS, minute: MINUTE_MS, second: SECOND_MS }),
            opt(char("s")),
            optSpaces,
            str("later"),
        ]),
        ([n, , unit]) => ({ kind: "elapsed", ms: n * unit }),
    ),
]);

// ─── 今日から数える日付 ───

/** "3日後"、"3 days later" */
const numericOffset: Parser<DateCandidates> = or([
    map(
        cat([
            integer,
            words({
                ヶ月: addMonths,
                か月: addMonths,
                カ月: addMonths,
                年: addYears,
                週: addWeeks,
                日: addDays,
            }),
            opt(char("間")),
            char("後"),
        ]),
        ([n, shift]) => shiftBy(shift, n),
    ),
    map(
        cat([
            integer,
            optSpaces,
            words({
                year: addYears,
                month: addMonths,
                week: addWeeks,
                day: addDays,
            }),
            opt(char("s")),
            optSpaces,
            str("later"),
        ]),
        ([n, , shift]) => shiftBy(shift, n),
    ),
]);

/** <JpDateKeyword>、<EnDateKeyword> */
const dateKeyword: Parser<DateCandidates> = words({
    再来年: shiftBy(addYears, 2),
    来年: shiftBy(addYears, 1),
    今年: shiftBy(addYears, 0),
    再来月: shiftBy(addMonths, 2),
    来月: shiftBy(addMonths, 1),
    今月: shiftBy(addMonths, 0),
    再来週: shiftBy(addWeeks, 2),
    来週: shiftBy(addWeeks, 1),
    今週: shiftBy(addWeeks, 0),
    明々後日: shiftBy(addDays, 3),
    明後日: shiftBy(addDays, 2),
    明日: shiftBy(addDays, 1),
    今日: shiftBy(addDays, 0),
    "year after next": shiftBy(addYears, 2),
    "next year": shiftBy(addYears, 1),
    "this year": shiftBy(addYears, 0),
    "month after next": shiftBy(addMonths, 2),
    "next month": shiftBy(addMonths, 1),
    "this month": shiftBy(addMonths, 0),
    "week after next": shiftBy(addWeeks, 2),
    "next week": shiftBy(addWeeks, 1),
    "this week": shiftBy(addWeeks, 0),
    "day after tomorrow": shiftBy(addDays, 2),
    tomorrow: shiftBy(addDays, 1),
    today: shiftBy(addDays, 0),
});

/** <JpWeekday>。値は月曜日を0とする番号 */
const jpWeekday: Parser<number> = map(
    cat([
        words({ 月: 0, 火: 1, 水: 2, 木: 3, 金: 4, 土: 5, 日: 6 }),
        opt(or([str("曜日"), str("曜")])),
    ]),
    ([weekday]) => weekday,
);

/** <EnWeekday>。長い語が先に一致するように、省略形はあとに置く */
const enWeekday: Parser<number> = words({
    Monday: 0,
    Tuesday: 1,
    Wednesday: 2,
    Thursday: 3,
    Friday: 4,
    Saturday: 5,
    Sunday: 6,
    Mon: 0,
    Tue: 1,
    Wed: 2,
    Thu: 3,
    Fri: 4,
    Sat: 5,
    Sun: 6,
});

/** "来週月曜"。週は月曜日から始まる */
const weekdayOfWeek: Parser<DateCandidates> = map(
    cat([words({ 再来週: 2, 来週: 1, 今週: 0 }), jpWeekday]),
    ([weeks, weekday]) =>
        (today) => {
            const monday = addDays(today, -weekdayOf(today));
            return [addDays(addWeeks(monday, weeks), weekday)];
        },
);

/** "月曜"、"Monday"。今日と同じ曜日なら7日後にする */
const nextWeekday: Parser<DateCandidates> = map(
    or([jpWeekday, enWeekday]),
    (weekday) => (today) => {
        const days =
            (weekday - weekdayOf(today) + DAYS_PER_WEEK) % DAYS_PER_WEEK;
        return [addDays(today, days || DAYS_PER_WEEK)];
    },
);

/** <DateOffset> */
const relativeDate: Parser<DateCandidates> = or([
    numericOffset,
    // "来週" だけに一致しないよう、dateKeyword より先に試す
    weekdayOfWeek,
    dateKeyword,
    nextWeekday,
]);

// ─── 日付そのものの指定 ───

/** <FullDate> */
const fullDate: Parser<DateCandidates> = map(
    or([
        map(
            cat([
                integer,
                char("年"),
                integer,
                char("月"),
                integer,
                char("日"),
            ]),
            ([year, , month, , day]) => ({ year, month, day }),
        ),
        map(
            cat([integer, dateSeparator, integer, dateSeparator, integer]),
            ([year, , month, , day]) => ({ year, month, day }),
        ),
    ]),
    (date) => () => [date],
);

/** <MonthDay>。過ぎていれば、その日のある次の年にする */
const monthDay: Parser<DateCandidates> = map(
    or([
        map(
            cat([integer, char("月"), integer, char("日")]),
            ([month, , day]) => ({ month, day }),
        ),
        map(cat([integer, dateSeparator, integer]), ([month, , day]) => ({
            month,
            day,
        })),
    ]),
    (monthAndDay) => (today) =>
        upTo(MAX_YEARS_TO_LEAP_DAY).map((n) => ({
            year: today.year + n,
            ...monthAndDay,
        })),
);

/** <DayOnly>。過ぎていれば、その日のある次の月にする */
const dayOnly: Parser<DateCandidates> = map(
    cat([integer, opt(char("日"))]),
    ([day]) =>
        (today) =>
            upTo(MAX_MONTHS_TO_DAY).map((n) => ({
                ...addMonths(today, n),
                day,
            })),
);

/** <AbsoluteDate> */
const absoluteDate = or([fullDate, monthDay, dayOnly]);

// ─── 日時 ───

const todayOrTomorrow: DateCandidates = (today) => [today, addDays(today, 1)];

/** 末尾まで一致したときだけ成功する */
const whole = <T>(parser: Parser<T>): Parser<T> =>
    map(cat([parser, eof]), ([data]) => data);

/** <DateTime> */
const dateTime: Parser<Expression> = or<Expression>([
    whole(elapsedTime),
    whole(
        map(
            cat([relativeDate, opt(cat([spaces, clockTime]))]),
            ([candidates, time]) => ({
                kind: "clock",
                candidates,
                time: time.status === "some" ? time.value[1] : MIDNIGHT,
            }),
        ),
    ),
    whole(
        map(cat([absoluteDate, spaces, clockTime]), ([candidates, , time]) => ({
            kind: "clock",
            candidates,
            time,
        })),
    ),
    whole(
        map(clockTime, (time) => ({
            kind: "clock",
            candidates: todayOrTomorrow,
            time,
        })),
    ),
]);

/**
 * 日時を受け付けない理由
 * - syntax: 形式が違う
 * - out_of_range: 存在しない日時か、指定できる範囲の外
 * - past: 過去の日時
 */
export type DateTimeFailure = "syntax" | "out_of_range" | "past";

export type DateTimeResult =
    | { ok: true; date: Date }
    | { ok: false; reason: DateTimeFailure };

const LAST_DATE = toDate(
    { year: MAX_YEAR, month: MONTHS_PER_YEAR, day: 31 },
    { hour: MAX_HOUR, minute: MAX_MINUTE, second: MAX_SECOND },
);

/** 候補の中から、存在する日時を早い順に求める */
function resolve(expression: Expression, now: Date): Date[] {
    if (expression.kind === "elapsed") {
        const at = now.getTime() + expression.ms;
        return at <= LAST_DATE.getTime() ? [new Date(at)] : [];
    }
    const { candidates, time } = expression;
    if (!isValidTime(time)) return [];
    const today = calendarDateOf(new Date(now.getTime() + JST_OFFSET_MS));
    return candidates(today)
        .filter(isReal)
        .map((date) => toDate(date, time));
}

/**
 * 日時の文字列を日本時間として解釈し、now よりあとの日時を求める
 *
 * 年、月、日付を省略したときは、now よりあとで最も早い日時にする。
 * @postcondition ok なら date は now よりあとである。サーバーのタイムゾーンには依存しない
 */
export function parseFutureDateTime(input: string, now: Date): DateTimeResult {
    const parsed = dateTime([...input.trim()]);
    if (parsed.result === "fail") return { ok: false, reason: "syntax" };

    const dates = resolve(parsed.data, now);
    if (dates.length === 0) return { ok: false, reason: "out_of_range" };

    const date = dates.find((candidate) => candidate > now);
    return date ? { ok: true, date } : { ok: false, reason: "past" };
}
