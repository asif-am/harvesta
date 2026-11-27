# Harvesta

Agronomic advisory platform for Indian farmers. Farm and crop records, hyperlocal weather with a
spray-decision window, soil health card interpretation and fertilizer dosing, mandi prices, a crop
health scanner, and a multilingual assistant whose answers are grounded in ICAR packages of
practices and cite the document they came from.

## Stack

| Part | Location | Stack |
| --- | --- | --- |
| Farmer app | `apps/farmer-web` | React 19, Vite, TypeScript, Capacitor (Android) |
| API gateway | `services/api` | Express 5, PostgreSQL, Zod |
| Retrieval | `services/rag` | Vector store over the ICAR corpus, cosine similarity |
| Voice | `services/voice` | Indic STT/TTS gateway |
| Shared code | `packages/shared`, `packages/i18n`, `packages/validation` | Types, translations, schemas |

## Getting started

```bash
npm install
cp .env.example .env          # database URL, auth secret, Clerk keys, model and weather keys
docker compose -f infra/docker/docker-compose.yml up -d postgres
```

Run the services in separate terminals:

```bash
npm run dev:api     # 4000
npm run dev:rag     # 4102
npm run dev:voice   # 4109
npm run dev:web     # 5173
```

The assistant uses a local model through Ollama at `LOCAL_MODEL_URL` by default. Set a cloud key
(`GEMINI_API_KEY` / `GROQ_API_KEY`) to use hosted inference instead. With neither reachable the app
still answers from retrieval and says so rather than inventing advice.

## Checks

```bash
npm run typecheck   # all workspaces
npm run build       # packages, services, web bundle
npm test            # integration suite in tests/
npm run qa
```

## Android

```bash
npm run build:web
cd apps/farmer-web && npx cap sync android
```

`.github/workflows/build-apk.yml` builds the debug APK.

## Documentation

- `docs/ARCHITECTURE.md` — request flow and service boundaries
- `docs/INTEGRATION-MATRIX.md` — contracts between services and their failure behaviour
- `docs/PRODUCTION_CHECKLIST.md` — what is still open before a real release
- `DESIGN.md` — design system
- `docs/FarmAI_Complete_System_Specification.pdf` — full system specification

## Licence

Course project — not for redistribution.
