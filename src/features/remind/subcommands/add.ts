import { parseFutureDateTime } from "@lib/parser/date-parser";
import {
    ChannelType,
    type ChatInputCommandInteraction,
    MessageFlags,
    SlashCommandSubcommandBuilder,
    type TextChannel,
} from "discord.js";
import { buildReminderButtons } from "../components/actions";
import { buildReminderEmbed } from "../components/embeds";
import {
    describeDateTimeFailure,
    describeFailure,
} from "../components/failures";
import { REMINDER_MESSAGE_MAX_LENGTH } from "../constants";
import type { RemindDeps, Subcommand } from "../types";
import { actorOf } from "../utils/actor";
import { validateDestination } from "../utils/destination";

const data = new SlashCommandSubcommandBuilder()
    .setName("add")
    .setDescription("リマインダーを追加します")
    .addStringOption((option) =>
        option
            .setName("message")
            .setDescription("送信するメッセージ")
            .setMaxLength(REMINDER_MESSAGE_MAX_LENGTH)
            .setRequired(true),
    )
    .addStringOption((option) =>
        option
            .setName("datetime")
            .setDescription(
                "送信日時 (例: 2026/01/15 9:00, 明日 9:00, 1分後 など)",
            )
            .setRequired(true),
    )
    .addChannelOption((option) =>
        option
            .setName("channel")
            .setDescription("送信先チャンネル（省略で現在のチャンネル）")
            .addChannelTypes(ChannelType.GuildText)
            .setRequired(false),
    );

export function createAddSubcommand(deps: RemindDeps): Subcommand {
    const { reminderService } = deps;
    return {
        data,
        async execute(interaction: ChatInputCommandInteraction) {
            const message = interaction.options.getString("message", true);
            const datetimeStr = interaction.options.getString("datetime", true);
            const targetChannel =
                (interaction.options.getChannel(
                    "channel",
                ) as TextChannel | null) ||
                (interaction.channel as TextChannel);

            const parsed = parseFutureDateTime(datetimeStr, new Date());
            if (!parsed.ok) {
                await interaction.reply({
                    content: `❌ ${describeDateTimeFailure(parsed.reason)}`,
                    flags: MessageFlags.Ephemeral,
                });
                return;
            }

            if (!interaction.inCachedGuild()) {
                await interaction.reply({
                    content: "❌ このコマンドはサーバー内でのみ使用できます。",
                    flags: MessageFlags.Ephemeral,
                });
                return;
            }

            const destination = await validateDestination({
                guild: interaction.guild,
                member: interaction.member,
                channelId: targetChannel.id,
                message,
            });
            if (!destination.success) {
                await interaction.reply({
                    content: `❌ ${destination.error}`,
                    flags: MessageFlags.Ephemeral,
                });
                return;
            }

            await interaction.deferReply();

            const result = reminderService.create({
                actor: actorOf(interaction),
                channelId: targetChannel.id,
                message,
                remindAt: parsed.date.getTime(),
            });
            if (!result.ok) {
                await interaction.editReply({
                    content: `❌ ${describeFailure(result.reason)}`,
                });
                return;
            }
            const reminder = result.value;

            const row = buildReminderButtons(reminder.id);

            const replyMessage = await interaction.editReply({
                embeds: [buildReminderEmbed(reminder)],
                components: [row],
            });

            await reminderService.attachReply(
                reminder,
                replyMessage.id,
                replyMessage.channelId,
            );
        },
    };
}
