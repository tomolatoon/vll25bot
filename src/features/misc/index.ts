/**
 * misc 機能の組み立て
 */
import type { Feature } from "@core/types";
import fetch from "./commands/fetch";
import kanwa from "./commands/kanwa";
import omikuji from "./commands/omikuji";
import ping from "./commands/ping";
import { registerForwardCleanupHandler } from "./handlers/forward-cleanup";

/** misc 機能を組み立てる */
export function createMiscFeature(): Feature {
    return {
        name: "misc",
        commands: [fetch, kanwa, omikuji, ping],
        handlers: [],
        start(client) {
            registerForwardCleanupHandler(client);
        },
    };
}
