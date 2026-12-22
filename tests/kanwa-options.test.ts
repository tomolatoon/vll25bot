import { expect, test } from "bun:test";
import kanwa from "../src/features/misc/commands/kanwa";

type OptionJson = {
    name: string;
    min_value?: number;
    max_value?: number;
    max_length?: number;
};

test("/kanwa のオプションに範囲の制限がある", () => {
    const options = kanwa.data.toJSON().options as OptionJson[];
    const byName = Object.fromEntries(options.map((o) => [o.name, o]));
    expect(byName.space).toMatchObject({ min_value: 0, max_value: 100 });
    expect(byName.times).toMatchObject({ min_value: 1, max_value: 5 });
    expect(byName.reason).toMatchObject({ max_length: 500 });
});
