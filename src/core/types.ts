import type {
    AnySelectMenuInteraction,
    ButtonInteraction,
    ChatInputCommandInteraction,
    Client,
    ModalSubmitInteraction,
    SlashCommandBuilder,
    SlashCommandOptionsOnlyBuilder,
    SlashCommandSubcommandsOnlyBuilder,
} from "discord.js";

/** スラッシュコマンドの共通インターフェース */
export interface Command {
    data:
        | SlashCommandBuilder
        | SlashCommandOptionsOnlyBuilder
        | SlashCommandSubcommandsOnlyBuilder;
    execute: (interaction: ChatInputCommandInteraction) => Promise<void>;
}

/**
 * ボタンハンドラーの共通インターフェース
 * customId が `{idPrefix}:{引数1}:{引数2}...` のものを扱う。args は分解済みの引数
 */
export interface ButtonHandler {
    idPrefix: string;
    type: "BUTTON";
    execute(
        interaction: ButtonInteraction,
        args: readonly string[],
    ): Promise<void>;
}

/**
 * セレクトメニューハンドラーの共通インターフェース
 * customId が `{idPrefix}:{引数1}:{引数2}...` のものを扱う。args は分解済みの引数
 */
export interface SelectMenuHandler {
    idPrefix: string;
    type: "SELECT";
    execute(
        interaction: AnySelectMenuInteraction,
        args: readonly string[],
    ): Promise<void>;
}

/**
 * モーダルハンドラーの共通インターフェース
 * customId が `{idPrefix}:{引数1}:{引数2}...` のものを扱う。args は分解済みの引数
 */
export interface ModalHandler {
    idPrefix: string;
    type: "MODAL";
    execute(
        interaction: ModalSubmitInteraction,
        args: readonly string[],
    ): Promise<void>;
}

/** ボタン、セレクトメニュー、モーダルのハンドラー */
export type InteractionHandler =
    | ButtonHandler
    | SelectMenuHandler
    | ModalHandler;

/**
 * 1つの機能が登録するコマンドとハンドラー
 *
 * start は clientReady のあとに呼ぶ。stop は終了処理で、start と逆の順に呼ぶ。
 */
export interface Feature {
    name: string;
    commands: Command[];
    handlers: InteractionHandler[];
    start?(client: Client<true>): void | Promise<void>;
    stop?(): void | Promise<void>;
}
