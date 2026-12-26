# Forge — Conversation-first AI Software Engineer (Mobile)

> Not: Bu belge ilk sürümün planıdır (Ağustos 2026). Güncel durum için README.md.

## Vision
A mobile-first AI software engineer that builds software through conversation. Users describe what they want in plain language ("Build a CRM", "Create a REST API", "Fix this bug", "Add authentication") — the AI understands, plans, and immediately generates a complete file tree. Every conversation is a project that can keep evolving.

## Target User
Founders, solo developers, hobbyists, and anyone who wants to build software without deep technical setup. Similar to Cursor / Bolt / Lovable / Replit AI, but as a pocket-native mobile experience.

## Phase 1 (Shipped)
- **2-tab minimal UI** (Sohbetler + Ayarlar), dark obsidian + ember accent.
- **Project = conversation**. Auto-titled from the first user message (60 chars).
- **AI code generation** via Claude Sonnet 4.5 with strict `===FILE: path===` block protocol.
- **Async job pattern**: POST returns instantly with `job_id`, frontend polls every 2s → no Cloudflare 60s ingress cap.
- **File viewer**: monospace code with numbered gutters, Copy-to-clipboard, language chip.
- **Suggestion chips** on empty state: CRM, REST API, portfolio, Flutter, e-commerce, auth.
- **Turkish default UI** with reactive TR/EN pill switcher in Settings.
- Full multi-turn context — AI sees the whole conversation history each turn.

## Stack
- **Frontend**: Expo SDK 54, expo-router, expo-blur, expo-haptics, expo-clipboard, `react-native-safe-area-context`
- **Backend**: FastAPI, Motor (MongoDB), `emergentintegrations` calling `claude-sonnet-4-5-20250929` via Emergent Universal Key (server-side)
- **In-memory job store** (MVP; will migrate to Mongo-persisted or Redis for pod-restart safety in Phase 2)

## Data model
- `Project(id, title, created_at, updated_at, message_count, file_count)`
- `Message(id, project_id, role: user|assistant, content, file_ids[], created_at)`
- `FileEntry(id, project_id, message_id, path, language, content, created_at)` — latest-by-path wins

## API surface (`/api`-prefixed)
| Method | Path | Purpose |
|--------|------|---------|
| GET  | `/` | health / model name |
| POST/GET/DELETE | `/projects[/{id}]` | project CRUD |
| GET  | `/projects/{id}/messages` | conversation transcript |
| POST | `/projects/{id}/messages` | start LLM job → `{job_id, user_message}` |
| GET  | `/jobs/{id}` | poll job → `{status, result?, error?}` |
| GET  | `/projects/{id}/files` | deduped file tree (latest per path) |
| GET  | `/files/{id}` | single file with full content |

## AI Protocol (strict)
```
<short Turkish intro>

===FILE: path/to/file.ext===
```language
<full file contents>
```

<short "next steps" text>
```
Backend parser extracts every file block into DB rows. Prose (non-file) becomes the assistant chat bubble; orphan ``` fences are stripped.

## Design System
- Palette: obsidian `#0A0A0A` + ember `#E54D2E`; no purple/violet.
- Typography: system stack (Geist-inspired); Turkish-safe `.toLocaleUpperCase('tr-TR')` for eyebrows.
- 4pt/8pt spacing grid; sub-50ms optimistic bubble drops; haptic feedback on every meaningful action.
- KeyboardAvoidingView on the chat screen; input bar hugs the bottom safe-area.

## Phase 2 (next)
- Streaming SSE (partial output as it generates) to remove polling latency.
- Directory tree view for projects with many files.
- Per-file version history (already stored — just needs UI).
- Export project as a `.zip`.
- Model selector (Sonnet 4.5 / Haiku 4.5 / GPT-5.2) — plug-and-play in the LLM layer.

## Phase 3
- Code execution sandbox (Python + Node containers).
- Deploy button (Vercel / Fly / Emergent publish).
- Emergent Google Auth + cloud sync (currently DB is unauthenticated).

## Phase 4
- Multi-agent collaboration (planner + coder + tester).
- Voice + image inputs.
- Plugin system for custom tools.
