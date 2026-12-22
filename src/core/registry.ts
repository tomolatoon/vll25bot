import type {
    ButtonHandler,
    Command,
    Feature,
    ModalHandler,
    SelectMenuHandler,
} from "@core/types";
import { Collection } from "discord.js";

export class Registry {
    public readonly commands = new Collection<string, Command>();
    public readonly buttonHandlers = new Collection<string, ButtonHandler>();
    public readonly selectMenuHandlers = new Collection<
        string,
        SelectMenuHandler
    >();
    public readonly modalHandlers = new Collection<string, ModalHandler>();
    public readonly features: Feature[] = [];

    /**
     * 機能のコマンドとハンドラーを登録する
     * @postcondition 機能の一覧の末尾に加わる
     * @throws コマンド名か、同じ種類のハンドラーの接頭辞がすでに登録されているとき（何も登録しない）
     */
    public registerFeature(feature: Feature): void {
        const seen = new Set<string>();
        const assertNew = (
            key: string,
            registered: boolean,
            label: string,
        ): void => {
            if (registered || seen.has(key)) {
                throw new Error(
                    `${label}「${key}」が重複しています（機能: ${feature.name}）`,
                );
            }
            seen.add(key);
        };
        for (const command of feature.commands) {
            const name = command.data.name;
            assertNew(`command:${name}`, this.commands.has(name), "コマンド名");
        }
        for (const handler of feature.handlers) {
            const collection = this.collectionOf(handler.type);
            assertNew(
                `${handler.type}:${handler.idPrefix}`,
                collection.has(handler.idPrefix),
                "ハンドラーの接頭辞",
            );
        }

        for (const command of feature.commands) {
            this.commands.set(command.data.name, command);
        }
        for (const handler of feature.handlers) {
            if (handler.type === "BUTTON") {
                this.buttonHandlers.set(handler.idPrefix, handler);
            } else if (handler.type === "SELECT") {
                this.selectMenuHandlers.set(handler.idPrefix, handler);
            } else {
                this.modalHandlers.set(handler.idPrefix, handler);
            }
        }
        this.features.push(feature);
    }

    private collectionOf(
        type: "BUTTON" | "SELECT" | "MODAL",
    ): Collection<string, unknown> {
        if (type === "BUTTON") return this.buttonHandlers;
        if (type === "SELECT") return this.selectMenuHandlers;
        return this.modalHandlers;
    }

    /**
     * ハンドラーを解決する汎用メソッド
     * @param collection - ハンドラーのコレクション
     * @param customId - カスタムID
     * @returns ハンドラーと引数、見つからない場合は null
     */
    private resolveHandler<T extends { idPrefix: string }>(
        collection: Collection<string, T>,
        customId: string,
    ): { handler: T; args: string } | null {
        // "prefix:args" または "prefix" の形式で単純なプレフィックス一致を行う
        const [prefix = "", ...rest] = customId.split(":");
        const args = rest.join(":");

        const handler = collection.get(prefix);
        if (handler) {
            return { handler, args };
        }

        // フォールバック: 前方一致（最長一致）
        let bestMatch: T | null = null;
        let bestLength = 0;

        for (const [key, h] of collection) {
            if (customId.startsWith(key)) {
                if (key.length > bestLength) {
                    bestMatch = h;
                    bestLength = key.length;
                }
            }
        }

        if (bestMatch) {
            return { handler: bestMatch, args: customId.slice(bestLength) };
        }

        return null;
    }

    public resolveButtonHandler(
        customId: string,
    ): { handler: ButtonHandler; args: string } | null {
        return this.resolveHandler(this.buttonHandlers, customId);
    }

    public resolveModalHandler(
        customId: string,
    ): { handler: ModalHandler; args: string } | null {
        return this.resolveHandler(this.modalHandlers, customId);
    }

    public resolveSelectMenuHandler(
        customId: string,
    ): { handler: SelectMenuHandler; args: string } | null {
        return this.resolveHandler(this.selectMenuHandlers, customId);
    }
}
