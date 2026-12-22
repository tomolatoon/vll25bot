/**
 * remind 機能の型
 */
import type {
    ChatInputCommandInteraction,
    SlashCommandSubcommandBuilder,
} from "discord.js";
import type { ReminderService } from "./services/reminder-service";

/** remind のコマンドとハンドラーに渡す依存 */
export interface RemindDeps {
    reminderService: ReminderService;
}

/** /remind のサブコマンド */
export interface Subcommand {
    data: SlashCommandSubcommandBuilder;
    execute(interaction: ChatInputCommandInteraction): Promise<void>;
}
