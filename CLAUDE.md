## Checks
- `npm run check` runs the type check, lint and unit tests. It is quick and needs no servers.
- `npm run test:e2e` needs Java 21+ for the Firebase emulators. If it can't run, say so, because the unit tests only cover pure helpers.
- Run only the tests for the areas you changed, once. Don't run the full end-to-end suite unless asked. For risky changes such as Firestore rules, check as much as you need to.

## Things the code doesn't show
- `firestore.rules` is deployed by hand, separately from the app. When tightening a rule, ship the client code that copes with it first, or live rooms break.
- Room expiry relies on a daily Vercel cron (`vercel.json`), which needs `CRON_SECRET` set in Vercel. Don't add a Firestore TTL policy on `rooms`: it leaves subcollections behind, where the cron can't find them.
- `app/legal/page.tsx` makes specific promises about stored data. If you change what is stored, shown or deleted, check it still holds.
- This repo is public. Keep details of unfixed vulnerabilities out of commits and PRs, because attackers can read them too.

## Scope
Do what was asked. List other worthwhile work at the end and leave it alone.
