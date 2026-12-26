# My money

A private money tracker for phone and computer: balance, transactions, debts, budgets, fixed expenses and reports, in English and Arabic.

React, TypeScript, Vite, Tailwind CSS, Firebase (email and Google login, Firestore, Hosting), installable as a PWA.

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
2. Authentication: get started, then enable **Email/Password** and **Google** as sign-in methods.
3. Firestore Database: create a database in **production mode**. It must be **Standard edition, Native mode**, with the ID `(default)`. A database in Datastore mode does not work with this app. Choose a location near you; it cannot be changed later.
4. Project settings, Your apps: add a **Web** app and copy the `firebaseConfig` values.
5. Paste them into `src/firebase.config.ts`, and put the project ID in `.firebaserc`.

These values are not passwords. Never share a service account key.

## 3. Publish

```
npx firebase-tools@latest login
npm run deploy
```

This publishes the app and the privacy rules in `firestore.rules`.

## 4. Install on your phone

Open `https://test-e77e7.firebaseapp.com`.

- Android: Chrome menu, **Add to Home screen**, Install.
- iPhone: Safari Share button, **Add to Home Screen**.

Use the `firebaseapp.com` link, because Google login works most reliably there.

To open the app with your fingerprint or face, sign in, then open Settings and turn on **Fingerprint or face lock**. Do this on each device.

If you recorded anything in step 1, use Settings, **Download backup** there and **Restore from file** in the published app.

## 5. Turn on AI analysis (optional)

Everything else works without this step.

1. Firebase console, **AI Services**, **AI Logic**: get started and choose **Gemini Developer API**, which works on the no-cost plan. Do not copy its Gemini key into this project.
2. Firebase console, **App Check**: register the web app with **reCAPTCHA Enterprise**. Allow only your `firebaseapp.com` and `web.app` domains, not localhost. Firebase requires App Check for AI.
3. Put the reCAPTCHA site key in `appCheckSiteKey` in `src/firebase.config.ts`, then publish again.
4. To test on localhost, copy the debug token that the browser console prints and add it in App Check, **Manage debug tokens**. Keep that token private.

If Google retires the model, change `aiModel` in the same file.

The app sends only totals, after you agree on the screen: monthly income and spending by type, budgets, total balance, total debts and your goal. On the free plan, Google may use what is sent to improve its products and people may review it.

## Plans

Everyone gets all features free for 61 days. After that the account is read only until it has a plan: records can be opened, searched and downloaded, not added or changed. `firestore.rules` enforces this, and `npm run test:rules` checks it (needs Java 25).

Prices are in `src/money.ts`: 20 EGP a month or 170 EGP a year; 1 USD or 10 USD for every other currency. Online payment is not connected yet. To give an account paid time by hand, run in Google Cloud Shell:

`bash scripts/plan.sh EMAIL month` (or `year`, or `forever`)

## Guest

**Continue as guest** uses the app with no account. Records stay in that browser, with no sync, fingerprint lock or AI. After creating an account, the app offers to move them into it.

## Two-step login

Run `bash scripts/two-step.sh` once in Google Cloud Shell. Each person then turns it on in the app: Settings, **Two-step login**. The email must be confirmed first. Codes come from an authenticator app, so there is no SMS cost.

Lost phone: add the saved key to a new authenticator app. Without the key, run `bash scripts/two-step.sh reset EMAIL`.

## Pipeline

Every push to `main` runs `.github/workflows/deploy.yml`:

1. **Build and test**
2. **Containerize**: builds an nginx image, checks that it serves the app, and saves it as `ghcr.io/negm12/my-mony`
3. **Deploy to Firebase**: publishes the tested files and `firestore.rules`

Pull requests run the first two steps and publish nothing. One-time setup: run `scripts/setup-deploy.sh` in Google Cloud Shell.

Firebase Hosting serves files, not containers, so the image is a second copy that can run anywhere. To run it yourself after `npm run build`: `docker build -t my-money .`, then `docker run -p 8080:8080 my-money`.

## Screens and addresses

| Address | Screen |
| --- | --- |
| `/login`, `/signup`, `/forgot`, `/verify` | Sign in, create account, reset password, second step |
| `/welcome` | Starting balance |
| `/` | Home |
| `/transactions` | Filters: `year`, `month`, `type` (debit, credit, debts), `cat`, `place` (cash, bank, wallet), `debt`, `q` |
| `/transactions/new`, `/transactions/:id` | Add or edit |
| `/reports` | `period` (day, month, year), `date` |
| `/debts`, `/debts/new`, `/debts/:id/pay` | Debts |
| `/expenses`, `/expenses/types/:id`, `/expenses/fixed/:id` | Budgets and fixed expenses (`new` adds one) |
| `/own`, `/own/:id`, `/plan`, `/plan/goal`, `/check`, `/settings`, `/settings/two-step` | Belongings, plan, goal, balance check, settings |

Guards in `src/App.tsx`: signed-out people go to `/login` and return to the address they wanted; signed-in people skip the sign-in pages; the starting balance comes first; an unknown record goes to its list. A form with unsaved typing asks before leaving (`src/forms.tsx`). Address values are read and checked in `src/url.ts`.

## Good to know

- `npm test` checks the money calculations.
- Amounts are stored as whole piastres, so totals are exact.
- Anyone with the link can sign in, but each person sees only their own records.
- The fingerprint lock hides the app on that device. Your account password or Google login is what protects the records online.
- `src/logic.ts` has the calculations, `src/views.tsx` the screens, `src/forms.tsx` the forms, `src/i18n.ts` every text.
