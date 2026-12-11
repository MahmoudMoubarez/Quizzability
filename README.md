# Quizzability

A sustainability quiz platform built with React, TypeScript, Go and PostgreSQL. Learners explore the 17 Sustainable Development Goals, save unfinished quizzes and review their answers after submission.

## Features

- A starter quiz, 17 topic quizzes and a final challenge
- Server-side scoring, saved drafts, progress tracking and cohort leaderboards
- A quiz builder and learner management for authorized administrators
- Optional contextual help with curated readings

The application generates practice questions on first launch. Register a new account to explore the learner experience.

## Local development

1. Install Node.js and the Go version specified in [go.mod](implementation/backend/go.mod).
2. In implementation/backend, copy .env.example to .env and set DATABASE_URL for a dedicated development PostgreSQL database.
3. Run **go run ./cmd/server** from that directory. Startup applies migrations and initializes practice content.
4. From implementation, run **npm ci** and **npm run dev**. Open the Vite URL and register a learner account.

Administrator access requires a trusted database operator to verify the account and assign the admin role. Self-registration creates an isolated workspace.

## Security and privacy

Use HTTPS and proxy /api on the same origin. Render sets RENDER=true, so the server listens on 0.0.0.0 using PORT and ignores BIND_HOST. Set the Render health check path to /api/health. Elsewhere the server defaults to loopback and accepts a BIND_HOST override. CORS_ALLOWED_ORIGINS accepts an explicit comma-separated list of trusted origins. Browser writes require the X-Quiz-Request header with value 1.

Help requires HELP_ASSISTANT_ENABLED and a specific HELP_PILOT_COMPANY_ID. External processing additionally requires ALLOW_EXTERNAL_HELP=true and a Gemini key. Enable it only after approving data handling. Requests may include message text, language, screen, navigation context, scoring rules and article summaries. Account records and submitted answers stay out of the model payload.

Keep credentials, database exports and learner information outside Git. Report security problems privately to the repository owner.

## Checks

Run **npm run build** and **npm run lint** in implementation. Run **go test ./...** and **go vet ./...** in implementation/backend.
