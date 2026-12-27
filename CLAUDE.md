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
├── lib/                 # Shared utilities (logger, date parser, date format)
└── index.ts             # Entry point: env → DB → features → client → login
```

---

## Architecture and Coding Rules

The single source of truth for architecture and coding rules is `docs/development/rules.md`, imported below.
Follow it exactly. When a rule changes, edit that file — do NOT copy rules into this one.

@docs/development/rules.md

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

- **`README.md`**: Update when features or project structure change.
- **`docs/`**: Update when features or project structure change.
- **`docs/development/rules.md`**: Update when architectural decisions or coding conventions change. `CLAUDE.md`, `.agent/rules/` and `.github/copilot-instructions.md` only refer to it.
- **`CLAUDE.md`** and **`.agent/rules/`**: Contain only the project overview and the development workflow. Keep these in sync with each other.
- **`.claude/commands/`** and **`.agent/workflows/`**: Keep in sync with each other.
