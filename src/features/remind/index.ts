/**
 * remind 機能の組み立て
 */
import { join } from "node:path";
import type { Feature } from "@core/types";
import { ReminderRepository } from "@db/repositories/reminder-repository";
import type { FeatureDeps } from "@features/index";
import { createRemindCommand } from "./commands/remind";
import { LEGACY_JSON_FILE_NAME } from "./constants";
import { createCancelHandler } from "./handlers/action-cancel";
import { copyIdHandler } from "./handlers/action-copy-id";
import { createEditHandler } from "./handlers/action-edit";
import { createReloadHandler } from "./handlers/action-reload";
import { createListCancelHandler } from "./handlers/list-cancel";
import { createListEditHandler } from "./handlers/list-edit";
import { createListNavHandler } from "./handlers/list-nav";
import { createListPageHandler } from "./handlers/list-page";
import { createListSelectHandler } from "./handlers/list-select";
import { createListShowHandler } from "./handlers/list-show";
import { createEditModalHandler } from "./handlers/modal-edit";
import { createPageJumpModalHandler } from "./handlers/modal-page";
import { importLegacyJson } from "./services/migration";
import { DiscordNotifier } from "./services/notifier";
import { ReminderService } from "./services/reminder-service";
import { ReminderScheduler } from "./services/scheduler";
import type { RemindDeps } from "./types";

/**
 * remind 機能を組み立てる
 * @precondition deps.db はマイグレーション済みである
 * @postcondition DB への接続は deps.db だけを使う。start で旧形式の JSON を取り込み、送信の監視を始める。stop は送信中のものを待つ
 */
export function createRemindFeature(deps: FeatureDeps): Feature {
    const repository = new ReminderRepository(deps.db);
    const notifier = new DiscordNotifier();
    const scheduler = new ReminderScheduler(repository, notifier);
    const reminderService = new ReminderService(
        repository,
        notifier,
        scheduler,
    );
    const remindDeps: RemindDeps = { reminderService };
    const legacyJsonPath =
        deps.legacyJsonPath ?? join(process.cwd(), LEGACY_JSON_FILE_NAME);

    return {
        name: "remind",
        commands: [createRemindCommand(remindDeps)],
        handlers: [
            createCancelHandler(remindDeps),
            copyIdHandler,
            createEditHandler(remindDeps),
            createReloadHandler(remindDeps),
            createListCancelHandler(remindDeps),
            createListEditHandler(remindDeps),
            createListNavHandler(remindDeps),
            createListPageHandler(remindDeps),
            createListSelectHandler(remindDeps),
            createListShowHandler(remindDeps),
            createEditModalHandler(remindDeps),
            createPageJumpModalHandler(remindDeps),
        ],
        start(client) {
            importLegacyJson(repository, legacyJsonPath, Date.now());
            notifier.connect(client);
            scheduler.start();
        },
        stop() {
            return scheduler.stop();
        },
    };
}
