# Math Stride

Adaptive Grade 5 mental-math fluency & speed trainer built with React 19, Vite 6, Tailwind CSS 4, and optional Firebase (Firestore, Hosting, Cloud Functions v2).

## Quick Start (Local Mode — No Firebase Required)

```bash
npm install
npm run dev
```

Without a `.env.local` file, Math Stride runs fully locally in the browser using `localStorage` for stats, session history, and per-fact Leitner spaced-repetition memory.

## Optional: Connect Your Own Firebase Project

1. Copy the template config files:
   ```bash
   cp .env.example .env.local
   cp .firebaserc.example .firebaserc
   cp functions/.env.example functions/.env
   ```
2. Fill in your own Firebase Web App config, `VITE_STUDENT_NAME`, `VITE_STUDENT_ID`, and `VITE_PARENT_EMAILS` in `.env.local`, and your Firebase project ID in `.firebaserc`.
3. Fill in `PARENT_EMAILS`, `STUDENT_NAME`, `STUDENT_ID`, and `APP_URL` in `functions/.env`.
4. Store SMTP credentials in Firebase Secret Manager (never commit passwords):
   ```bash
   npx firebase-tools functions:secrets:set SMTP_USER
   npx firebase-tools functions:secrets:set SMTP_PASS
   ```
5. Deploy rules, functions, and hosting:
   ```bash
   npm run build
   npx firebase-tools deploy --only firestore:rules,functions,hosting
   ```

## Tests

```bash
npm run test
npx tsc --noEmit -p tsconfig.json
```
