import type { Actor } from "../types";

/** インタラクションから、操作した人とサーバーを取り出す */
export function actorOf(interaction: {
    user: { id: string };
    guildId: string;
}): Actor {
    return { userId: interaction.user.id, guildId: interaction.guildId };
}
