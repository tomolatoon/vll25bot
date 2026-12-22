# vll25bot — Project Guide for Claude Code

## Project Overview

**vll25bot** is a Discord bot for the VLL25 community.

| Item       | Value                        |
| ---------- | ---------------------------- |
| Language   | TypeScript (strict mode)     |
| Runtime    | Bun                          |
| Framework  | Discord.js                   |
| DB         | bun:sqlite (direct, no ORM)  |
| Priorities | Maintainability, Type Safety |

## Directory Structure

The project follows a **Vertical Slice Architecture** — code is organized by feature, not by technical layer.

```
src/
├── config/              # Environment variables (Zod validated)
├── core/                # Framework core (Client, Registry, Shutdown, Types)
├── db/                  # Data access layer (Client, Repositories, Errors)
├── features/            # Feature domains
│   └── [feature]/
│       ├── commands/    #   Slash command definitions
│       ├── subcommands/ #   Subcommands of a command (e.g. /remind add)
│       ├── handlers/    #   Interaction handlers (buttons, modals, selects)
│       ├── services/    #   Domain logic / business rules
│       ├── components/  #   UI builders (embeds, action rows, modals)
│       ├── utils/       #   Feature-specific helpers
│       ├── constants.ts #   ALL constants for this feature
│       └── index.ts     #   Feature factory (commands, handlers, start/stop)
├── lib/                 # Shared utilities (logger, date parser)
└── index.ts             # Entry point: env → DB → features → client → login
```

---

## Layer Dependency Rules

Import direction MUST follow these rules:

| Layer | ✅ Can import from | 🚫 CANNOT import from |
| ----- | ------------------ | ---------------------- |
| `src/features/*` | `core`, `db`, `config`, `lib` | Other sibling features |
| `src/core` | `config`, `lib` | `features` |
| `src/db` | (keep pure) | `features`, `core` |

### Repository Pattern

- All DB operations MUST go through **Repository** classes in `src/db/repositories/`.
- NEVER use raw `db` client or SQL in commands/services.
- Error handling: "not found" → return `null`; unexpected errors → throw.

### Feature Directory Conventions

| File/Dir | Purpose | Required? |
| --- | --- | --- |
| `commands/` | Slash command definitions | Yes |
| `handlers/` | Button, modal, select menu handlers | If needed |
| `services/` | Domain logic, business rules | If needed |
| `components/` | UI builders (embeds, action rows, modals) | If needed |
| `utils/` | Feature-specific helper functions | If needed |
| `constants.ts` | **All** constants for this feature | Yes |
| `types.ts` | Feature-specific type definitions (**only** when the feature defines its own types; do NOT create it solely to re-export from `@db/types`) | If needed |
| `subcommands/` | Subcommands assembled by a command in `commands/` | If needed |
| `index.ts` | Feature factory returning a `Feature` | Yes |

### Feature Registration

Each feature exposes a factory in `src/features/[feature]/index.ts` that returns a `Feature` (`name`, `commands`, `handlers`, optional `start(client)` / `stop()`).
`src/features/index.ts` (`createFeatures`) lists every feature explicitly — there is no directory scanning.

- Dependencies (DB, services) are passed in through the factory. Do NOT create module-level singletons that open the DB.
- Commands and handlers that need a service are factories (`createXxxHandler(deps)`); `/remind` subcommands live in `subcommands/`.
- Duplicate command names or duplicate `idPrefix` values (per handler type) throw at registration.
- Event listeners and timers are started in `start(client)` and released in `stop()`.

---

## Coding Rules

### Naming Conventions

| Target | Style | Example |
| --- | --- | --- |
| Classes | `PascalCase` | `ReminderRepository` |
| Files (class) | `kebab-case` matching class | `reminder-repository.ts` |
| Files (other) | `kebab-case` | `date-utils.ts` |
| Variables / Functions | `camelCase` | `findUserById` |
| Constants | `UPPER_SNAKE_CASE` | `CHECK_INTERVAL_MS` |

### Template Literals

Use actual line breaks instead of `\n`:

```typescript
// ❌ Bad
const msg = `Line 1\nLine 2`;

// ✅ Good
const msg = `Line 1
Line 2`;
```

### Error Handling

| Scenario | Approach |
| --- | --- |
| Unexpected errors | Throw **Exceptions** |
| "Not found" in repositories | Return `T \| null` |
| Expected failures in services | Return `Result<T>` with a reason (do NOT throw) |
| Commands / handlers | Do NOT wrap in `try-catch`. `src/core/client.ts` logs the exception and notifies the user |

### Contract Programming

For APIs (functions, methods, classes), document **preconditions** and **postconditions** using JSDoc or comments.

### Magic Numbers — PROHIBITED

All numeric/string literals with non-obvious meaning MUST be named constants.

✅ Allowed: `/ 1000` (timestamp), `parseInt(..., 10)` (radix), `0 / 1 / -1` (boundary values)

❌ Must be constants: timer intervals, string length limits, buffer values, array index fallbacks.

### Constants Management

| Scope | Location |
| --- | --- |
| Feature-specific | `src/features/[feature]/constants.ts` |
| Shared across features | `src/lib/constants.ts` |
| File-local only | Top of file |

Rules: one source of truth per constant. Export eagerly within a feature.

### Handler ID Conventions

Discord custom IDs follow the format: `prefix:arg1:arg2:...`

1. **`:` is a separator, NOT part of the prefix** — store constants WITHOUT `:`.
2. All `idPrefix` values MUST be defined constants, not string literals.
3. Build every customId with `buildCustomId()`. It throws when the result exceeds 100 characters or a value contains `:`.
4. A handler is selected only when `idPrefix` matches exactly. There is no prefix fallback.

```typescript
// ❌ Bad
export const BUTTON_ID = "remind_edit:" as const;

// ✅ Good
export const BUTTON_ID_REMIND_EDIT = "remind_edit" as const;
.setCustomId(buildCustomId(BUTTON_ID_REMIND_EDIT, reminderId)) // from @core/custom-id
```

Naming: `BUTTON_ID_[FEATURE]_[ACTION]`, `MODAL_ID_[FEATURE]_[ACTION]`, `LIST_ID_PREFIX` (the list view: one prefix, the action is an argument)

### customId Parsing Pattern

Handlers receive the already split arguments as `args`. NEVER split `interaction.customId` yourself. Always use destructuring + undefined guard:

```typescript
// ❌ Bad — splits again; [1] may be undefined
const reminderId = interaction.customId.split(":")[1];

// ✅ Good
async execute(interaction, args) {
    const [reminderId] = args;
    if (!reminderId) return;
}
```

### Handler Validation Pattern

Handlers operating on user-owned resources MUST use the service's shared check (`getEditable()`) — never re-implement manually:

```typescript
// ❌ Bad — duplicates logic, misses the `sending` check
const found = reminderService.get(actorOf(interaction), id);
if (found.ok && found.value.createdBy !== interaction.user.id) { ... }

// ✅ Good — centralised, consistent, no extra DB round-trip
const found = reminderService.getEditable(actorOf(interaction), id);
if (!found.ok) {
    await interaction.reply({ content: `❌ ${describeFailure(found.reason)}`, flags: MessageFlags.Ephemeral });
    return;
}
const reminder = found.value;
```

### Service vs Handler Responsibility

Service methods (`edit()`, `cancel()`, etc.) own their side-effects — including updating the original reply message. Handlers **MUST NOT duplicate** this:

```typescript
// ❌ Bad — duplicates what service already does
await reminderService.cancel(actor, id);
await (await ch.messages.fetch(reminder.replyMessageId)).edit(...);

// ✅ Good — service handles replyMessage; handler handles interaction message
await interaction.deferUpdate();
const result = await reminderService.cancel(actorOf(interaction), id);
if (!result.ok) {
    await interaction.followUp({ content: `❌ ${describeFailure(result.reason)}`, flags: MessageFlags.Ephemeral });
    return;
}
await interaction.editReply({ embeds: [...], components: [...] });
```

### Type Import Policy

Import types directly from the defining layer. Do NOT create pass-through re-export files:

```typescript
// ❌ Bad
import type { Reminder } from "../types"; // features/remind/types.ts just re-exports @db/types

// ✅ Good
import type { Reminder } from "@db/types";
```

### Language Policy — Japanese Only

All human-readable text MUST be in **Japanese**: comments, JSDoc, log messages, error messages.

```typescript
// ❌ Bad
logger.error("Failed to create reminder:", error);

// ✅ Good
logger.error("❌ リマインダーの作成に失敗:", error);
```

Exceptions (English OK): type names, variable names, function names, EBNF grammar, library API references.

---

## Development Workflow

### After Every Code Change

**Automatically run the `/finish` workflow** after every code change. Do NOT wait for the user to ask.

### Adding a New Feature

Run `/new-feature` workflow when adding a new feature.

### Commit Messages

Use [Conventional Commits](https://www.conventionalcommits.org/) format:

| Prefix | Usage |
| --- | --- |
| `feat:` | New feature |
| `fix:` | Bug fix and fixes with behavior changes |
| `lint:` | Lint fix |
| `refac:` | Restructuring (no behavior change) |
| `rec:` | Restructuring (with behavior change) |
| `docs:` | Documentation only |
| `chore:` | Small changes |

### Documentation Maintenance

- **`docs/`**: Update when features or project structure change.
- **`.agent/rules/`**: Update when architectural decisions or coding conventions change.
- **`CLAUDE.md`**: Keep in sync with `.agent/rules/` — this is the Claude Code equivalent of the always_on rules.
- **`.claude/commands/`**: Keep in sync with `.agent/workflows/` — Claude Code slash commands.

> **Bidirectional sync rule**: When you modify `CLAUDE.md` or `.claude/commands/`, also update the corresponding `.agent/rules/` or `.agent/workflows/` files — and vice versa.
