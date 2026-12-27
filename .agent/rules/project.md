---
trigger: always_on
---

# Project Overview

**vll25bot** is a Discord bot for the VLL25 community.

| Item       | Value                            |
| ---------- | -------------------------------- |
| Language   | TypeScript (strict mode)         |
| Runtime    | Bun                              |
| Framework  | Discord.js                       |
| DB         | bun:sqlite (direct, no ORM)      |
| Priorities | Maintainability, Type Safety     |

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
├── lib/                 # Shared utilities (logger, date parser, date format)
└── index.ts             # Entry point: env → DB → features → client → login
```
