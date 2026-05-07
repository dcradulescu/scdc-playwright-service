# Deployment Guide

## Create GitHub Repo

Create a new repo:

```text
scdc-playwright-service
```

Upload the contents of this folder to the repo root. Do not upload the parent Recruiting App.

The repo root must contain:

```text
package.json
tsconfig.json
src/
Dockerfile
railway.json
README.md
.env.example
DEPLOYMENT.md
```

## Railway

1. Create New Project.
2. Deploy from GitHub.
3. Select `scdc-playwright-service`.
4. No root directory is needed.
5. Add environment variable:

```text
SCDC_PLAYWRIGHT_SERVICE_TOKEN=your-strong-random-token
```

6. Deploy.
7. Generate public domain.
8. Test `/health`.
9. Run authenticated `/search-scdc` test.

## Troubleshooting

If Railway logs mention any of these, you deployed the wrong repo:

```text
vite
react
@vitejs/plugin-react
cloudflare
worker
```

The standalone service should only build Node, Express, TypeScript, and Playwright.

## Security

- Keep the token secret.
- Do not commit `.env`.
- `/health` exposes no secrets.
- `/search-scdc` requires bearer token.
