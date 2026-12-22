---
trigger: always_on
---

# Code Structure & Dependency Rules

## Layer Dependencies

Import direction MUST follow these rules strictly:

| Layer | ✅ Can import from | 🚫 CANNOT import from |
| ----- | ------------------ | ---------------------- |
| `src/features/*` | `core`, `db`, `config`, `lib` | Other sibling features (use `features/common` if shared) |
| `src/core` | `config`, `lib` | `features` |
| `src/db` | (keep pure) | `features`, `core` |

## Repository Pattern

- All DB operations MUST go through **Repository** classes in `src/db/repositories/`.
- NEVER use raw `db` client or SQL in commands/services.
- For error handling conventions, see [coding-rules.md](coding-rules.md).

## Feature Registration

Each feature exposes a factory in `src/features/[feature]/index.ts` that returns a `Feature` (`name`, `commands`, `handlers`, optional `start(client)` / `stop()`).
`src/features/index.ts` (`createFeatures`) lists every feature explicitly — there is no directory scanning.

- Dependencies (DB, services) are passed in through the factory. Do NOT create module-level singletons that open the DB.
- Commands and handlers that need a service are factories (`createXxxHandler(deps)`); `/remind` subcommands live in `subcommands/`.
- Duplicate command names or duplicate `idPrefix` values (per handler type) throw at registration.
- Event listeners and timers are started in `start(client)` and released in `stop()`.

## Feature Directory Conventions

Each feature directory under `src/features/[name]/` follows this pattern:

| File/Dir | Purpose | Required? |
| --- | --- | --- |
| `commands/` | Slash command definitions | Yes |
| `handlers/` | Button, modal, select menu handlers | If needed |
| `services/` | Domain logic, business rules | If needed |
| `components/` | UI builders (embeds, action rows, modals) | If needed |
| `utils/` | Feature-specific helper functions | If needed |
| `constants.ts` | **All** constants for this feature (see [coding-rules.md](coding-rules.md)) | Yes |
| `types.ts` | Feature-specific type definitions (**only** when the feature defines its own types; do NOT create it solely to re-export types from `@db/types` or another layer — import from the source directly) | If needed |
| `subcommands/` | Subcommands assembled by a command in `commands/` | If needed |
| `index.ts` | Feature factory returning a `Feature` | Yes |

## Feature Factory Pattern

```typescript
// src/features/[name]/index.ts
import type { Feature } from "@core/types";
import type { FeatureDeps } from "@features/index";

export function createMyFeature(deps: FeatureDeps): Feature {
    const service = new MyService(new MyRepository(deps.db));
    return {
        name: "my-feature",
        commands: [createMyCommand({ service })],
        handlers: [createMyButtonHandler({ service })],
        start(client) {
            registerMyListener(client); // e.g. messageReactionAdd
        },
        stop() {
            service.stop();
        },
    };
}
```

Then add `createMyFeature(deps)` to the list in `src/features/index.ts`.
