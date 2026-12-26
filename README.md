# My money

A private money tracker for phone and computer: balance, transactions, debts, budgets, fixed expenses and reports, in English and Arabic.

React, TypeScript, Vite, Tailwind CSS, Firebase (Google login, Firestore, Hosting), installable as a PWA.

## 1. Try it on your computer

Install Node.js 22.12 or newer from https://nodejs.org, open a terminal in this folder and run:

```
npm install
npm run dev
```

Open the link it prints. Until step 2 is done, records are saved only in that browser.

## 2. Create the Firebase project

In https://console.firebase.google.com:

1. Create a project. Google Analytics is not needed.
2. Authentication: get started, then enable **Google** as a sign-in method.
3. Firestore Database: create a database in **production mode**. Choose a location near you; it cannot be changed later.
4. Project settings, Your apps: add a **Web** app and copy the `firebaseConfig` values.
5. Paste them into `src/firebase.config.ts`.

These values are not passwords. Never share a service account key.

## 3. Publish

```
npx firebase-tools@latest login
npm run deploy -- --project YOUR_PROJECT_ID
```

This publishes the app and the privacy rules in `firestore.rules`.

## 4. Install on your phone

Open `https://YOUR_PROJECT_ID.firebaseapp.com`.

- Android: Chrome menu, **Add to Home screen**, Install.
- iPhone: Safari Share button, **Add to Home Screen**.

Use the `firebaseapp.com` link, because Google login works most reliably there.

If you recorded anything in step 1, use Settings, **Download backup** there and **Restore from file** in the published app.

## Good to know

- `npm test` checks the money calculations.
- Amounts are stored as whole piastres, so totals are exact.
- Anyone with the link can sign in, but each person sees only their own records.
- `src/logic.ts` has the calculations, `src/views.tsx` the screens, `src/forms.tsx` the forms, `src/i18n.ts` every text.
