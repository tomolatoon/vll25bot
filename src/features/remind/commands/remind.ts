import type { Command } from "@core/types";
import {
    type ChatInputCommandInteraction,
    SlashCommandBuilder,
} from "discord.js";
import { createAddSubcommand } from "../subcommands/add";
import { createCancelSubcommand } from "../subcommands/cancel";
import { createListSubcommand } from "../subcommands/list";
import { createModifySubcommand } from "../subcommands/modify";
import { createShowSubcommand } from "../subcommands/show";
import type { RemindDeps } from "../types";

/**
 * /remind コマンドを組み立てる
 * @postcondition サブコマンドの名前で振り分けるコマンドを返す
 */
export function createRemindCommand(deps: RemindDeps): Command {
    const subcommands = [
        createAddSubcommand(deps),
        createCancelSubcommand(deps),
        createListSubcommand(deps),
        createModifySubcommand(deps),
        createShowSubcommand(deps),
    ];

    const data = new SlashCommandBuilder()
        .setName("remind")
        .setDescription("リマインダーを管理します");
    for (const subcommand of subcommands) {
        data.addSubcommand(subcommand.data);
    }
    const byName = new Map(subcommands.map((s) => [s.data.name, s]));

    return {
        data,
        async execute(interaction: ChatInputCommandInteraction) {
            const subcommand = byName.get(interaction.options.getSubcommand());
            await subcommand?.execute(interaction);
        },
    };
}
