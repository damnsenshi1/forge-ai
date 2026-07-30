# Cofounder OS — Product Requirements Document

## Vision
A mobile "Autonomous Technical Co-Founder" — an always-on AI CTO in the founder's pocket that turns raw startup ideas into venture-grade artifacts (phased execution plans, PMF scores, moat matrices, pre-mortems, growth loops) using the Version 11 Constitution as its reasoning framework.

## Target User
Solo founders, indie hackers, technical co-founders, and startup executives who need Stripe/Linear/Apple-craftsmanship in strategic artifacts without hiring an operator.

## Phase 1 (Shipped)
- **Ventures Dashboard**: create, list, delete projects with stage tracking
- **Project Workspace**: 5 AI-generated artifact tabs — Plan, PMF, Moats, Pre-mortem, Growth
- **Decision Journal**: Type 1 (irreversible) vs Type 2 (reversible) with AI co-founder critique
- **Insights**: aggregate PMF score, decision velocity, KPI grid
- **Settings**: constitution reference and phased roadmap

## Tech Stack
- Frontend: Expo SDK 54 + expo-router (file-based), react-native-reanimated, expo-blur, expo-haptics, @expo/vector-icons
- Backend: FastAPI, MongoDB (motor), emergentintegrations
- AI: Claude Sonnet 4.5 (`claude-sonnet-4-5-20250929`) via Emergent Universal Key

## Design System
- Palette: obsidian `#0A0A0A` + ember `#E54D2E`, no blues/purples
- Typography: system stack (Geist-inspired)
- Bottom tab nav with 4 tabs, glassmorphic blur on iOS
- Sticky headers, chip-row filters, sub-50ms optimistic press feedback, haptics on every meaningful action

## API Surface (all `/api`-prefixed)
- `GET/POST /projects`, `GET/DELETE /projects/{id}`
- `GET/POST /projects/{id}/artifacts` and `/projects/{id}/artifacts/{kind}` (`plan|pmf|moat|premortem|growth`)
- `GET/POST /decisions`, `DELETE /decisions/{id}`
- `GET /insights`

## Next Phases
- P2: Streaming SSE, competitive dissection, monetization architect
- P3: Emergent Google Auth, cloud sync, shareable read-only public artifacts (embedded virality)
- P4: A/B flags, telemetry, model cascading, SOC2-grade audit trails
