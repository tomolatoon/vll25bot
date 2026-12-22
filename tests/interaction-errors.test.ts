import { expect, mock, test } from "bun:test";
import { CustomClient } from "@core/client";
import { type ButtonInteraction, MessageFlags } from "discord.js";

const PREFIX = "test_fail";

/** ボタンのハンドラーが応答を保留したあとに例外を投げたときの、利用者への応答を返す */
async function runFailingButton() {
    const client = new CustomClient([
        {
            name: "test",
            commands: [],
            handlers: [
                {
                    idPrefix: PREFIX,
                    type: "BUTTON",
                    async execute(interaction: ButtonInteraction) {
                        await interaction.deferUpdate();
                        throw new Error("通信エラー");
                    },
                },
            ],
        },
    ]);

    const interaction = {
        customId: `${PREFIX}:x`,
        deferred: false,
        replied: false,
        isChatInputCommand: () => false,
        isButton: () => true,
        isRepliable: () => true,
        deferUpdate: mock(async () => {
            interaction.deferred = true;
        }),
        reply: mock(async () => {}),
        editReply: mock(async () => {}),
        followUp: mock(async () => {}),
    };
    client.emit("interactionCreate", interaction as never);
    // リスナーは非同期に動くため、処理が終わるのを待つ
    await Bun.sleep(10);
    client.destroy();
    return interaction;
}

test("応答を保留したあとに失敗したら、本人だけにエラーを知らせる", async () => {
    const interaction = await runFailingButton();
    expect(interaction.editReply).not.toHaveBeenCalled();
    expect(interaction.followUp).toHaveBeenCalledWith({
        content: "エラーが発生しました。",
        flags: MessageFlags.Ephemeral,
    });
});
