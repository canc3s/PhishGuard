# Contributing to PhishGuard / 参与贡献

Thank you for your interest in contributing to **PhishGuard**!

## Getting Started

1. Fork the repository and create a feature branch (`git checkout -b feat/your-feature`).
2. Copy `.env.example` to `.env` and fill in local development secrets.
3. For frontend work:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
4. For backend or full-stack work:
   ```bash
   docker-compose up -d --build
   ```

## Coding Guidelines

- **Frontend**: React 18 + Ant Design 5. Follow the theme tokens in `frontend/src/theme/themeConfig.js` and add bilingual labels via `useI18n()`.
- **Backend**: Keep admin logic in `backend/` and victim-facing tracking/proxy logic strictly isolated in `phish-server/`.
- **Security**: Never hardcode credentials, tokens, internal domains, or corporate endpoints.
- **Commit Messages**: Use conventional commits (`feat:`, `fix:`, `docs:`, `refactor:`, `chore:`).

## Submitting a Pull Request

- Ensure `cd frontend && npm run build` succeeds with zero errors.
- Verify no secrets or internal URLs are included in your diff.
- Describe the motivation, changes, and verification steps in the PR description.
