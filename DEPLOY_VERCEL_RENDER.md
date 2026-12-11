# Deploy CyberKavach

This branch is set up for:

- `Vercel` for the Next.js frontend
- `Render` for the FastAPI backend
- `deepfake` disabled on deploy via `ENABLE_DEEPFAKE=0`

## Architecture

- Frontend:
  - Next.js app from repo root
  - deployed on Vercel
- Backend:
  - FastAPI app from `app/backend`
  - entrypoint: `app/backend/api/main.py`
  - deployed on Render

## 1. Deploy Backend On Render

### Option A: Use `render.yaml`

1. Push this branch to GitHub.
2. In Render, click `New +`.
3. Choose `Blueprint`.
4. Connect the GitHub repo.
5. Select this branch.
6. Render will detect [`render.yaml`](/d:/indianext/render.yaml).
7. Confirm the web service creation.

### Option B: Create Service Manually

Use these values:

- Runtime: `Python`
- Root Directory: `app/backend`
- Build Command: `pip install -r requirements.txt`
- Start Command: `uvicorn api.main:app --host 0.0.0.0 --port $PORT`

### Render Environment Variables

Set these in the Render backend service:

- `ENABLE_DEEPFAKE=0`

Optional backend vars, only if you use these features in production:

- `PRIVATE_KEY`
- `CYBERKAVACH_REGISTRY`
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GMAIL_REFRESH_TOKEN`
- `GOOGLE_REFRESH_TOKEN`
- `GMAIL_USER`

### Verify Backend

After Render finishes deploying, open:

- `/health`
- `/phishing/health`
- `/prompt-injection/health`
- `/url-detection/health`
- `/classify/health`
- `/analyze/`

Expected:

- deepfake should be degraded or unavailable by design
- phishing, prompt injection, URL detection, classify, and analyze should be active

## 2. Deploy Frontend On Vercel

1. In Vercel, click `Add New...` -> `Project`.
2. Import the same GitHub repo.
3. Select this branch.
4. Keep the project root as repo root.
5. Framework preset should be detected as `Next.js`.
6. Deploy once after adding environment variables below.

## 3. Vercel Environment Variables

Set these in the Vercel project settings.

### Required frontend vars

- `NEXT_PUBLIC_FIREBASE_API_KEY`
- `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
- `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
- `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`
- `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
- `NEXT_PUBLIC_FIREBASE_APP_ID`
- `GEMINI_API_KEY`

### Backend URL vars

Replace with your actual Render backend URL, for example:

- `https://cyberkavach-backend.onrender.com`

Set:

- `NEXT_PUBLIC_BACKEND_URL=https://your-render-backend.onrender.com`
- `BACKEND_URL=https://your-render-backend.onrender.com`
- `BACKEND_API_URL=https://your-render-backend.onrender.com`

These optional overrides can also be set, but are not strictly required if `BACKEND_API_URL` is already set:

- `PROMPT_INJECTION_API_URL=https://your-render-backend.onrender.com`
- `CLASSIFY_API_URL=https://your-render-backend.onrender.com`
- `PHISHING_API_URL=https://your-render-backend.onrender.com`
- `URL_DETECTION_API_URL=https://your-render-backend.onrender.com`

### Auth and Gmail vars

- `NEXTAUTH_URL=https://your-vercel-domain.vercel.app`
- `NEXTAUTH_SECRET=generate-a-long-random-secret`
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GMAIL_REFRESH_TOKEN` or `GOOGLE_REFRESH_TOKEN`
- `GMAIL_USER`

### Blockchain route var

Only needed if you use the Next.js blockchain submit route:

- `PRIVATE_KEY`

## 4. Redeploy Frontend

After env vars are saved:

1. Trigger a new Vercel deployment.
2. Open the deployed site.
3. Test the dashboards and auth flow.

## 5. Post-Deploy Smoke Test

Test these flows from the deployed frontend:

- login / signup classification flow
- prompt injection detector
- mails phishing detector
- URL phishing detector
- Telegram detection
- Gmail fetch
- Gemini-backed explanatory layer

## 6. Files Already Prepared In This Branch

These files are already deploy-friendly:

- [app/backend/api/main.py](/d:/indianext/app/backend/api/main.py)
- [app/backend/requirements.txt](/d:/indianext/app/backend/requirements.txt)
- [app/api/prompt-injection/route.ts](/d:/indianext/app/api/prompt-injection/route.ts)
- [app/api/classify/route.ts](/d:/indianext/app/api/classify/route.ts)
- [app/api/checkPrompt/route.ts](/d:/indianext/app/api/checkPrompt/route.ts)
- [app/login/page.tsx](/d:/indianext/app/login/page.tsx)
- [render.yaml](/d:/indianext/render.yaml)

## 7. Important Notes

- Render free instances can sleep after inactivity, so the first backend request may be slow.
- Do not copy local `.env.local` secrets directly into public repos.
- If any secret was committed or shared accidentally, rotate it before deployment.
- Deepfake is intentionally excluded from this deploy branch profile.
