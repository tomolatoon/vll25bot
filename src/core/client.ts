import { Registry } from "@core/registry";
import type { Feature } from "@core/types";
import { logger } from "@lib/logger";
import {
    Client,
    GatewayIntentBits,
    type InteractionReplyOptions,
    MessageFlags,
    Partials,
} from "discord.js";

export class CustomClient extends Client {
    public readonly registry: Registry;

    /**
     * @postcondition features のコマンドとハンドラーを登録し、イベントを受け付ける状態になる
     * @throws コマンド名かハンドラーの接頭辞が重複しているとき
     */
    constructor(features: readonly Feature[] = []) {
        super({
            intents: [
                GatewayIntentBits.Guilds,
                GatewayIntentBits.GuildMessages,
                GatewayIntentBits.GuildMessageReactions,
                GatewayIntentBits.MessageContent,
            ],
            partials: [Partials.Message, Partials.Reaction, Partials.Channel],
            // 入力をそのまま返す応答で @everyone やロールに通知が飛ばないよう、既定ではユーザーだけを許可する
            allowedMentions: { parse: ["users"] },
        });

        this.registry = new Registry();
        for (const feature of features) {
            this.registry.registerFeature(feature);
        }
        this.registerEvents();
    }

    /**
     * ログインし、準備ができたら各機能の start を登録した順に呼ぶ
     * @postcondition すべての機能の start が終わってから解決する
     * @throws ログインか、いずれかの機能の start に失敗したとき
     */
    public async start(token: string): Promise<void> {
        const ready = new Promise<Client<true>>((resolve) => {
            this.once("clientReady", resolve);
        });
        await this.login(token);
        const client = await ready;
        for (const feature of this.registry.features) {
            await feature.start?.(client);
            logger.info(`📦 機能を開始しました: ${feature.name}`);
        }
    }

    /**
     * 各機能の stop を登録と逆の順に呼ぶ
     * @postcondition 失敗した機能があっても残りの stop を呼ぶ
     * @throws いずれかの stop に失敗したとき（すべて呼んだあとで最初の失敗を投げる）
     */
    public async stopFeatures(): Promise<void> {
        let firstError: unknown;
        for (const feature of [...this.registry.features].reverse()) {
            try {
                await feature.stop?.();
            } catch (error) {
                logger.error(`❌ 機能の停止に失敗: ${feature.name}`, error);
                firstError ??= error;
            }
        }
        if (firstError !== undefined) throw firstError;
    }

    private registerEvents() {
        this.on("clientReady", async () => {
            logger.info(`✅ ${this.user?.tag} がオンラインになりました！`);
            logger.info(`🤖 ${this.guilds.cache.size} サーバーに接続中`);
        });

        this.on("interactionCreate", async (interaction) => {
            try {
                if (interaction.isChatInputCommand()) {
                    const command = this.registry.commands.get(
                        interaction.commandName,
                    );

                    if (!command) {
                        logger.warn(
                            `⚠️ コマンドハンドラーが見つかりません: ${interaction.commandName}`,
                        );
                        return;
                    }

                    await command.execute(interaction);
                } else if (interaction.isButton()) {
                    const result = this.registry.resolveButtonHandler(
                        interaction.customId,
                    );
                    if (result) {
                        await result.handler.execute(interaction, result.args);
                    } else {
                        logger.warn(
                            `⚠️ ボタンハンドラーが見つかりません: ${interaction.customId}`,
                        );
                    }
                } else if (interaction.isModalSubmit()) {
                    const result = this.registry.resolveModalHandler(
                        interaction.customId,
                    );
                    if (result) {
                        await result.handler.execute(interaction, result.args);
                    } else {
                        logger.warn(
                            `⚠️ モーダルハンドラーが見つかりません: ${interaction.customId}`,
                        );
                    }
                } else if (interaction.isAnySelectMenu()) {
                    const result = this.registry.resolveSelectMenuHandler(
                        interaction.customId,
                    );
                    if (result) {
                        await result.handler.execute(interaction, result.args);
                    } else {
                        logger.warn(
                            `⚠️ セレクトメニューハンドラーが見つかりません: ${interaction.customId}`,
                        );
                    }
                }
            } catch (error) {
                logger.error("❌ インタラクション実行エラー:", error);

                if (
                    interaction.isRepliable() &&
                    !interaction.replied &&
                    !interaction.deferred
                ) {
                    const reply: InteractionReplyOptions = {
                        content: "エラーが発生しました。",
                        flags: MessageFlags.Ephemeral,
                    };
                    try {
                        await interaction.reply(reply);
                    } catch (replyError) {
                        logger.error(
                            "❌ エラーメッセージの送信にも失敗しました:",
                            replyError,
                        );
                    }
                } else if (interaction.isRepliable()) {
                    // 応答を保留済み・送信済みのときは元のメッセージを書き換えず、本人だけに知らせる
                    try {
                        await interaction.followUp({
                            content: "エラーが発生しました。",
                            flags: MessageFlags.Ephemeral,
                        });
                    } catch (replyError) {
                        logger.error(
                            "❌ エラーメッセージの送信にも失敗しました:",
                            replyError,
                        );
                    }
                }
            }
        });
    }
}
