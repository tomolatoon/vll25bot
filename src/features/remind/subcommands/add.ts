import { logger } from "@lib/logger";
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
import { describeFailure } from "../components/failures";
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
            try {
                const message = interaction.options.getString("message", true);
                const datetimeStr = interaction.options.getString(
                    "datetime",
                    true,
                );
                const targetChannel =
                    (interaction.options.getChannel(
                        "channel",
                    ) as TextChannel | null) ||
                    (interaction.channel as TextChannel);

                const remindAt = parseFutureDateTime(datetimeStr);
                if (!remindAt) {
                    await interaction.reply({
                        content:
                            "❌ 日時の形式を正しく入力してください。\n例: 2026/01/15 9:00, 明日 9:00, 1分後 など",
                        flags: MessageFlags.Ephemeral,
                    });
                    return;
                }

                if (remindAt <= new Date()) {
                    await interaction.reply({
                        content: "❌ 未来の日時を指定してください。",
                        flags: MessageFlags.Ephemeral,
                    });
                    return;
                }

                if (!interaction.inCachedGuild()) {
                    await interaction.reply({
                        content:
                            "❌ このコマンドはサーバー内でのみ使用できます。",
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
                    remindAt: remindAt.getTime(),
                });
                if (!result.ok) {
                    await interaction.editReply({
                        content: `❌ ${describeFailure(result.reason)}`,
                    });
                    return;
                }
                const reminder = result.value;

                const row = buildReminderButtons(reminder.id);

                await interaction.editReply({
                    embeds: [buildReminderEmbed(reminder)],
                    components: [row],
                });

                const replyMessage = await interaction.fetchReply();

                await reminderService.attachReply(
                    reminder,
                    replyMessage.id,
                    replyMessage.channelId,
                );
            } catch (error) {
                logger.error("❌ /remind add 実行エラー:", error);
                const content = "❌ コマンドの実行中にエラーが発生しました。";
                if (interaction.deferred || interaction.replied) {
                    await interaction.editReply({ content });
                } else {
                    await interaction.reply({
                        content,
                        flags: MessageFlags.Ephemeral,
                    });
                }
            }
        },
    };
}
