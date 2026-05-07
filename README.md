# SCDC Playwright Service

Standalone Node.js/Express/Playwright service for South Carolina Department of Corrections public inmate search automation.

This service performs only the browser-search/screenshot/parse portion. The main Recruiting App should continue to handle PDF generation, Dropbox upload, database persistence, API delivery, and UI display.

## Safety Rules

- Do not bypass CAPTCHA, login walls, access controls, rate limits, or security checks.
- If an access gate, CAPTCHA, timeout, or unknown page state appears, return `manual_review_required=true`.
- This service uses the public SCDC search page only: `https://public.doc.state.sc.us/scdc-public/`.

## Local Install

```bash
npm install
npx playwright install --with-deps chromium
```

## Environment

Create `.env`:

```bash
PORT=3000
SCDC_PLAYWRIGHT_SERVICE_TOKEN=test-token
```

## Run

```bash
npm run dev
```

or:

```bash
npm run build
npm start
```

## Health Check

```bash
curl http://localhost:3000/health
```

## Search Test

```bash
curl -X POST http://localhost:3000/search-scdc \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer test-token" \
  -d '{"candidate_id":413,"first_name":"Daniel","last_name":"Radulescu","state":"SC"}'
```

## Railway Deployment

1. Create a new GitHub repo named `scdc-playwright-service`.
2. Upload only the files in this standalone service folder.
3. Create a new Railway project from that repo.
4. Set environment variable:

```bash
SCDC_PLAYWRIGHT_SERVICE_TOKEN=replace_with_strong_random_token
```

5. Deploy.
6. Generate a Railway domain.
7. Test:

```bash
curl https://YOUR-RAILWAY-DOMAIN/health
```

8. Test authenticated search:

```bash
curl -X POST https://YOUR-RAILWAY-DOMAIN/search-scdc \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -d '{"candidate_id":413,"first_name":"Daniel","last_name":"Radulescu","state":"SC"}'
```

## Expected Cost

For light usage on Railway, expect approximately $5-$10/month depending on configured usage limits.

## Future Main App Integration

Future environment variables in the main Recruiting App:

```bash
SCDC_PLAYWRIGHT_SERVICE_URL=https://YOUR-RAILWAY-DOMAIN
SCDC_PLAYWRIGHT_SERVICE_TOKEN=your-token
```

Future behavior:

- If service URL/token are configured, call this service for SCDC automation.
- If the service succeeds, use returned screenshots and parsed JSON.
- If the service fails, fallback to the current SCDC manual-review evidence report.
- Continue existing PDF/Dropbox/database/API/UI flow.
