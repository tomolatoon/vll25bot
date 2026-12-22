import { parseCustomId } from "@core/custom-id";
import type {
    ButtonHandler,
    Command,
    Feature,
    ModalHandler,
    SelectMenuHandler,
} from "@core/types";
import { Collection } from "discord.js";

/** customId から選んだハンドラーと、分解済みの引数 */
type Resolved<T> = { handler: T; args: string[] };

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
     * customId の接頭辞が完全に一致するハンドラーを選ぶ
     * @postcondition 該当するハンドラーがなければ null
     */
    private resolveHandler<T>(
        collection: Collection<string, T>,
        customId: string,
    ): Resolved<T> | null {
        const { prefix, args } = parseCustomId(customId);
        const handler = collection.get(prefix);
        return handler ? { handler, args } : null;
    }

    public resolveButtonHandler(
        customId: string,
    ): Resolved<ButtonHandler> | null {
        return this.resolveHandler(this.buttonHandlers, customId);
    }

    public resolveModalHandler(
        customId: string,
    ): Resolved<ModalHandler> | null {
        return this.resolveHandler(this.modalHandlers, customId);
    }

    public resolveSelectMenuHandler(
        customId: string,
    ): Resolved<SelectMenuHandler> | null {
        return this.resolveHandler(this.selectMenuHandlers, customId);
    }
}
