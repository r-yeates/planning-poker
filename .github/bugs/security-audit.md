# Security audit: Planning Poker (Sprintro)

Date: 21 December 2026. Commit: `f518411` on `main`. The only uncommitted change was to `package-lock.json`, which was audited as it stands on disk.

This file describes unfixed flaws. If the GitHub repository is public, do not push it until the High findings are fixed.

## Summary

| Severity | Count | Findings |
| --- | --- | --- |
| Critical | 0 | One possible Critical depends on which rules are live. See manual check 1. |
| High | 2 | F-01, F-02 |
| Medium | 6 | F-03 to F-08 |
| Low | 6 | F-09 to F-14 |

Fix these first:

1. **F-01: Room passwords and locks do not protect what is in the room.** Anyone with a room code can read names, revealed votes and tickets directly from Firestore, without signing in.
2. **F-02: Anyone on the internet can write unlimited documents to `/analytics`.** The app no longer uses this collection. Deleting four lines from the rules fixes it.
3. **F-03: Anonymous voting is not anonymous.** Revealed votes are stored against user IDs, next to a list of the names for those IDs.

What is already sound: every room change goes through one server route that verifies the ID token, takes the uid from it, and checks membership or host status inside a transaction. Unrevealed votes and password hashes are not readable by other clients.

### How findings were verified

- **The rules tests have not been run.** The Firestore emulator needs Java, which is not installed on this machine, and installing it was not permitted in this session. The rules findings are CONFIRMED by tracing the code, not by a test.
- The tests are written and ready in `.github/bugs/firestore-rules.audit.test.mjs`. Only their syntax has been checked. With Java installed, run:

  ```bash
  npx firebase emulators:exec --only firestore --project demo-audit \
    "node --test .github/bugs/firestore-rules.audit.test.mjs"
  ```

  Tests tagged `[F-xx]` should fail until that finding is fixed. Tests tagged `[guard]` should pass now.
- The validation flaws in F-11 and the rate limiter behaviour in F-07 were reproduced by running the app's own `lib` code locally.
- A production build of a copy of the app was made with dummy settings, to inspect the client bundle and response headers on localhost.
- Nothing was sent to production.

## Stack, as found in the code

| Item | Finding |
| --- | --- |
| Next.js | 16.1.6 installed, App Router only, built with Turbopack. No middleware, proxy, server actions or rewrites. |
| React | 19.1.0 |
| Firebase client SDK | 11.10.0: Firestore and Authentication (anonymous sign-in) |
| Firebase Admin SDK | 13.8.0: Firestore and Auth |
| Not used | Realtime Database, Cloud Storage, Cloud Functions, App Check. There are no rules files for the first two. |
| Hosting | Vercel, according to the README, `.gitignore` and privacy policy. There is no hosting config in the repo to prove it. |

## Attack surface

### Server entry points

| Entry | Auth requirement |
| --- | --- |
| `POST /api/room` | Firebase ID token, checked with `verifyIdToken` |
| - `create`, `join` | Any signed-in user. `join` also checks ban, lock and password. |
| - `leave` | Any signed-in user; only affects the caller |
| - `vote`, `autoReveal`, `toggleRole` | Participant |
| - `reveal`, `newRound`, `revote`, `clearVote`, `kick`, `makeHost`, `settings`, `changeScale`, `timer` | Host |
| - `finalize`, `setTicket`, `setBacklog`, `removeBacklogItem`, `goToTicket` | Host, and the feature flag must be on (off by default) |
| `POST /api/set-room-password`, `POST /api/verify-room-password` | None. Both always return 410. |
| `/room/[roomCode]` | None. The page loads data in the browser, so Firestore rules are the only protection. |
| `/`, `/legal`, metadata and image routes | None; static content |

There are no webhooks, scheduled jobs or Cloud Functions.

### Admin SDK use

All of it is in `app/api/room/route.ts`, through `lib/firebase-admin.ts`. No client file imports it. In the test build, a dummy service account value, its variable name and `verifyIdToken` were all absent from the client files.

### Secrets and personal data

| Data | Where | Notes |
| --- | --- | --- |
| Service account key | `FIREBASE_SERVICE_ACCOUNT_JSON`, server only | Not in the repo or git history |
| Room password | Salted scrypt hash in `rooms/{code}/private/access`; plaintext in the visitor's `sessionStorage` until they join | Hash kept too long, see F-05 |
| Names, votes, tickets | `rooms/{code}` | See F-01, F-03 |
| Chat | `rooms/{code}/messages` | See F-05, F-06 |
| User ID and name | Visitor's `localStorage` | Expected |
| IP address | Server memory, for rate limiting | Never logged by the app |
| Server logs | Token error codes and unexpected errors | No tokens or passwords logged |

## Access matrix

"Actual" is what `firestore.rules` allows a client calling the SDK directly. Differences from the intended access are in bold. The server bypasses rules.

| Path | Role | Intended | Actual: read | Actual: create | Actual: update | Actual: delete |
| --- | --- | --- | --- | --- | --- | --- |
| `rooms/{code}` | Signed out | None | **get allowed**, list denied | Denied | Denied | Denied |
| | Signed in, not in room | At most: does it exist, does it need a password | **get allowed**, list denied | Denied | Denied | Denied |
| | Removed user | None | **get allowed**, list denied | Denied | Denied | Denied |
| | Participant | Read; own heartbeat | get allowed, list denied | Denied | Own `presence` only, **no frequency limit** | Denied |
| | Host | Same; changes go through the API | Same as participant | Denied | Same as participant | Denied |
| `rooms/{code}/private/*` | All clients | None | Denied | Denied | Denied | Denied |
| `rooms/{code}/votes/{uid}` | The voter | Read own | Own get allowed, list denied | Denied | Denied | Denied |
| | Everyone else, host included | None | Denied | Denied | Denied | Denied |
| `rooms/{code}/messages/*` | Signed out, not in room, removed | None | Denied | Denied | Denied | Denied |
| | Participant, host | Read; post as self | get and list allowed, **no limit** | Allowed as own uid, **with any name and time** | Denied | Denied |
| `analytics/*` | Everyone, **signed out included** | None; unused | Denied | **Allowed: any content, any amount** | Denied | Denied |
| Any other path | All clients | None | Denied | Denied | Denied | Denied |
| Cloud Storage, Realtime Database | All | Not used | No rules in repo | | | See manual check 5 |

## Findings

### F-01: Password-protected and locked rooms can be read by anyone with the code

**High. CONFIRMED** (traced). `firestore.rules:16`

```
match /rooms/{roomId} {
  allow get: if true;
```

The password, lock and ban are only checked by the `join` action (`app/api/room/route.ts:299-311`). Reading the room does not require joining. The app itself subscribes to the whole room before asking for a password (`app/room/[roomCode]/page.tsx:132`).

**Attack.** A contractor is removed from a locked, password-protected room. They still have the link. They call `getDoc(doc(db, 'rooms', code))` from a browser console and keep a live listener open for the rest of the session, invisible to the host.

**Impact.** Exposes participant names and user IDs, revealed votes, who has voted, and settings. With the ticket features on, it also exposes ticket titles, links, the backlog and history. Password hashes, unrevealed votes and chat are not exposed. The privacy policy says the password is there to "restrict access to rooms you protect" (`app/legal/page.tsx:101`).

Codes have about 1.07 billion combinations, so finding one particular room by guessing is impractical. Finding any live room gets easier as more rooms exist, because these reads bypass your API's rate limiter.

**Fix.**

1. Add a rate-limited `lookup` action to `/api/room` that returns only whether the room exists, needs a password, or is locked.
2. Use it in `getRoomByCode` (`lib/firebase.ts:100`) and on the room page. Subscribe to the room only after `join` succeeds.
3. Treat a permission error on that listener as "you were removed".
4. Deploy that code, then change the rule:

```
allow get: if request.auth != null
  && request.auth.uid in resource.data.participants;
```

Changing the rule first would break joining.

**Regression test.** The two `[F-01]` tests in the rules test file.

### F-02: Unauthenticated, unlimited writes to `/analytics`

**High. CONFIRMED** (traced). `firestore.rules:57-60`

```
match /analytics/{document} {
  allow create: if true;
```

No current code uses this collection; it is left over from a removed feature. The catch-all deny below it does not help, because any matching `allow` grants access.

**Attack.** Someone copies the public Firebase config from your site and runs a loop creating documents of up to 1 MiB each. They need no account, and your API and its rate limits are never involved.

**Impact.** On the free Spark plan, this can use up the daily write quota or storage allowance and take the app down for everyone. On the Blaze plan, you pay for every write and for storage until you delete the data. Nothing in the repo would alert you.

**Fix.** Delete lines 57-60. The catch-all then denies access. Afterwards, check the collection in the console and delete its contents.

**Regression test.** The `[F-02]` test in the rules test file.

### F-03: Anonymous voting reveals who voted for what

**Medium. CONFIRMED** (traced). `app/api/room/route.ts:165-172`

```ts
snap.forEach((d) => {
  if (room.participants[d.id]) votes[d.id] = { value: d.data().value };
});
tx.update(ref, { votesRevealed: true, votes, ... });
```

The reveal does not check `anonymousVoting`. Votes are saved by user ID in the same document that maps user IDs to names. Only the interface hides the names. The host can also turn the setting off after a reveal (`route.ts:597-615`), which shows the names to everyone.

The host settings panel admits this ("Hides names in the UI only"), but voters never see that text. The privacy policy tells them their votes are "never" visible in anonymous rooms (`app/legal/page.tsx:150`).

**Attack.** A manager opens browser developer tools after a reveal and matches `votes` to `participants`. Because of F-01, someone outside the room can do the same.

**Impact.** People vote believing they cannot be identified, and they can be.

**Fix.**

1. In anonymous rooms, publish only a shuffled list of values with no user IDs, and store history the same way in `recordRound`.
2. Show a voter their own vote from their private vote document, not from `room.votes` (`VoteStats.tsx:87`).
3. Refuse to turn off `anonymousVoting` while votes are cast or revealed.
4. `toggleRole` removes a revealed vote by user ID, so it needs adjusting too.

**Regression test.** In `e2e/api.spec.ts`: create an anonymous room, vote, reveal, read the room document, and assert that no participant's uid appears in the vote or history data. Then assert that turning the setting off returns 409.

### F-04: Anyone with the code can lock everyone out of a password-protected room

**Medium. CONFIRMED** (traced; the existing e2e test at `e2e/api.spec.ts:70` also asserts that the right password is refused). `app/api/room/route.ts:657-683`

```ts
if (failures >= PASSWORD_MAX_FAILURES) return 'locked';   // before the password is checked
```

The failure count is shared by the whole room, not kept per person.

**Attack.** Someone with the invite link sends ten wrong passwords just before a meeting, and again every ten minutes. This is within the per-user limit of 15 joins a minute.

**Impact.** Nobody new can join, even with the right password. People already in the room are unaffected.

**Fix.** Limit failures per IP address (for example, 10 in 10 minutes) and keep a much higher room-wide ceiling (for example, 200) to stop distributed guessing. Do not limit by user ID alone, because anonymous IDs are free to create. Since this allows more guesses, also set a minimum password length; there is none today.

**Regression test.** Send ten wrong passwords from one client, then assert that a second client on another IP can join with the right one.

### F-05: Chat, votes and password hashes outlive the room

**Medium. CONFIRMED** for the missing cleanup. **NEEDS CHECK** for whether expiry is switched on at all. `app/api/room/route.ts:27, 81, 336-355`

```ts
const ROOM_TTL_MS = 3 * 24 * 60 * 60 * 1000; // needs a Firestore TTL policy on `expiresAt`
```

A room is only fully deleted when its last participant clicks Leave. If people just close the tab, the room relies on a Firestore TTL policy. A TTL policy deletes the room document but not its subcollections, and nothing in the repo cleans those up. If the policy was never created, the rooms themselves also stay forever.

Leaving or being removed also keeps data: neither action deletes your entry in the revealed `votes`, your name in the round history, or your chat messages (`route.ts:339-344`, `548-554`).

**Scenario.** A team closes their laptops after planning. Three days later the room disappears, but its chat, names and password hash remain in your database. A later leak or a stolen service account key exposes every such session.

**Impact.** The privacy policy makes three promises the code does not keep (`app/legal/page.tsx:138-140`). Rules still stop other clients from reading the leftovers.

**Fix.**

1. Replace TTL with a scheduled job that finds rooms past `expiresAt` and calls `recursiveDelete` on each. If you use Vercel Cron, protect the route with a secret.
2. Run a one-off cleanup of orphaned subcollections.
3. In `leave` and `kick`, also delete `votes.{uid}` and that person's messages, or correct the policy.

**Check.** Google Cloud console > Firestore > Time-to-live: is there an active policy for `rooms` on `expiresAt`?

**Regression test.** Create an expired room with chat, votes and a password. Run the job and assert that all subcollections are empty.

### F-06: Chat messages can impersonate others, and one person can jam the chat

**Medium. CONFIRMED** (traced). `firestore.rules:44-52`, `app/components/room/RoomChat.tsx:47-52`

```
&& request.resource.data.name is string          // never compared with the sender's real name
&& request.resource.data.timestamp is number;    // any number
```

**Attack.** A participant calls `addDoc` directly:

- With `name` set to the host's name, the message appears to everyone as the host's.
- With `timestamp: 0`, the message sorts first. The app shows only the oldest 100 messages, so 100 of these hide the real conversation for good.

**Impact.** Convincing impersonation, and loss of chat in that room. The 100-message limit is also an ordinary bug: once a room has 100 messages, new ones never appear.

**Fix.** Query the newest messages with `limitToLast(100)`, and tighten the rule:

```
&& request.resource.data.name == get(roomPath(roomId)).data.participants[request.auth.uid].name
&& request.resource.data.timestamp > request.time.toMillis() - 60000
&& request.resource.data.timestamp < request.time.toMillis() + 60000
```

The time check rejects messages from devices whose clock is over a minute out. Using `serverTimestamp()` avoids that, but needs changes where the time is displayed.

**Regression test.** The two `[F-06]` tests in the rules test file.

### F-07: No App Check, and nothing limits direct Firestore use or room size

**Medium. CONFIRMED** (traced; limiter behaviour reproduced). `lib/firebase.ts:16-19`, `firestore.rules:23-27, 43-44`, `lib/rate-limit.ts:26`, `app/api/room/route.ts:320`

- **App Check:** never initialised, so any script can use your Firebase project.
- **Heartbeats:** a participant can update their presence as often as they like. Each update changes the room document, which is re-sent to every listener and billed as a read each time.
- **Chat:** no limit on how many messages a participant posts, and no required limit on reads.
- **Room size:** `join` has no maximum. Every participant is stored in one document, which Firestore caps at 1 MiB.
- **API rate limits:** kept in each server instance's memory. The per-user limit resets with each new anonymous account: 200 creates from 200 IDs all passed it. The per-IP limit did stop at 20, but it covers only `create` and `join`, and only within one instance.

**Attack.** A participant runs a heartbeat loop while holding many listeners open. Reads grow as updates multiplied by listeners. Because all votes and host actions write to the same document, the loop also competes with them.

**Impact.** Higher bills, an exhausted free quota, or an unusable room. Normal use is costly too: 30 people sending a heartbeat every 30 seconds causes about 108,000 reads an hour, against a free allowance of 50,000 a day.

**Fix.**

1. Add App Check to the client, verify its token in `/api/room`, then enforce it for Firestore and Authentication.
2. Throttle heartbeats in the update rule. The client already ignores a refused heartbeat:
   ```
   && request.time > resource.data.presence[request.auth.uid] + duration.value(20, 's')
   ```
3. Cap participants in `join` (for example, at 100).
4. Split the chat `read` rule and add `request.query.limit <= 100` to `list`.
5. Move the API limits to a shared store such as Redis.
6. Later, move presence out of the room document to cut normal read costs.

**Regression test.** The two `[F-07]` tests in the rules test file, plus an API test that the 101st join is refused.

### F-08: Next.js is out of date, with critical advisories

**Medium. CONFIRMED** that the installed version is affected. No reachable path to the serious ones was found. `package.json:19-20`, `package-lock.json`

`npm audit` reports 31 vulnerable production packages (3 critical, 12 high, 15 moderate, 1 low), or 55 including development tools. Next.js 16.1.6 is within the affected range of 42 advisories. The latest release is 16.5.3.

| Advisory group | Reachable here? |
| --- | --- |
| Next.js: code execution through AVIF or SVG image optimisation (critical: GHSA-2xp9-vwfh-vxw4, GHSA-2464-fhr4-w9xw); `sharp` 0.34.5 is affected | No path found. The optimiser is on, but there are no uploads or remote image sources, so an attacker has no way to supply an image. |
| Next.js: code execution through `use cache` (critical: GHSA-673q-mjm6-r5xr) | No. Not used. |
| Next.js: code execution on Windows servers (critical: GHSA-p293-qw3h-jr36) | No, if hosted on Vercel |
| Next.js: denial of service through server actions or functions (high) | No path found. The app has none. |
| Next.js: middleware bypass, rewrites, Pages Router, Cache Components | No. Not used. |
| Next.js: SSRF through WebSocket upgrades (high: GHSA-c4j6-fc7j-m34r) | Not on Vercel. **Yes if you self-host.** |
| Next.js: cache poisoning of server component responses (GHSA-wfc6-r584-vfw7, GHSA-vfv6-92ff-j949) | Only if a shared cache in front of the app ignores the `Vary` header |
| `websocket-driver` (critical) | No. Only used by Realtime Database, which is never imported. |
| `cross-spawn` (critical), `brace-expansion`, `postcss` and similar | No. Build-time tools handling your own files. |
| `@grpc/grpc-js` 1.9.15 and 1.14.3 (high) | Only by a malicious server. The Admin SDK connects only to Google. |
| `@fastify/busboy`, `form-data`, `fast-xml-parser`, `node-forge` | No path found. The app does not call the features that use them. |

`npm audit` lists no advisory directly against React 19.1.0 or the Firebase client SDK 11.10.0. `firebase-admin` is flagged only through its dependencies.

**Scenario.** You add image uploads, a remote image source or a server action, and a dormant critical flaw becomes exploitable.

**Fix.**

1. Update Next.js to 16.5.3. At minimum use a release after 16.4.4, the last version any of these advisories lists as affected.
2. Run `npm audit fix`, then plan the major upgrade to `firebase-admin` 14.
3. Run `npm uninstall lint`. This is an unrelated third-party AI code review tool that nothing imports, and it is listed as a production dependency.

**Regression test.** Run `npm audit --omit=dev --audit-level=high` in CI, and enable Dependabot.

### F-09: A removed participant can come straight back

**Low. CONFIRMED** (traced). `app/api/room/route.ts:300, 556`

```ts
if (access.banned?.includes(uid)) { throw new ApiError(403, ...) }
```

**Attack.** A removed person opens a private window, gets a new anonymous ID, and rejoins under any name. A password does not stop them if they already know it.

**Impact.** The removal message says "you can't rejoin it", but only locking the room prevents it.

**Fix.** Offer "Remove and lock room" when removing someone, and correct the message. Without accounts, a ban cannot be made reliable.

**Regression test.** Remove a guest using the new option, then assert that a new identity gets `room_locked`.

### F-10: Someone joining as the last person leaves can lose the room

**Low. CONFIRMED** (traced). `app/api/room/route.ts:337, 355`

```ts
if (remaining.length === 0) return true;                 // transaction ends without changing anything
...
if (roomEmpty) await db.recursiveDelete(ref);            // the room may have a new participant by now
```

**Scenario.** The last person leaves just as a colleague joins. The colleague's join succeeds, then their room is deleted. This needs unlucky timing and is hard to cause deliberately.

**Impact.** Occasional loss of a room.

**Fix.** Call `tx.delete(ref)` inside the transaction when nobody remains, then delete the subcollections afterwards. A competing join then retries and gets "Room not found".

**Regression test.** Run `leave` and `join` at the same time repeatedly. Assert that a successful join always leaves a room that exists.

### F-11: Some invalid input passes validation or causes a server error

**Low. CONFIRMED** (reproduced with the app's own code or the same expressions). `app/api/room/route.ts:111, 160`, `lib/tickets.ts:23`

```ts
if (typeof value === 'string' && value in ESTIMATION_SCALES)     // true for "constructor", "toString"
if (typeof id !== 'string' || !room.participants?.[id])          // also passes for "constructor"
const words = decodeURIComponent(slug)                           // throws on a malformed link
```

**Attack.** A host sends `changeScale` with `toString`. It is saved, every vote then fails with a 500 error, and the room page crashes for everyone in it. `makeHost` with `constructor` gives the host role to a participant who does not exist.

**Impact.** Limited to rooms the attacker already hosts. A malformed Linear link also fails a whole backlog import when that feature is on. Requests with invalid JSON return 500 instead of 400.

**Fix.** Use `Object.hasOwn(...)` in both checks, as the action lookup on line 689 already does. Catch the decoding error and fall back to the raw text. Return 400 for bodies that are not JSON objects.

**Regression test.** Assert 400 for `scaleType: 'toString'`, 404 for `targetId: 'constructor'`, and that `parseTicketLine('https://linear.app/a/issue/ABC-1/%zz')` does not throw.

### F-12: The full dependency list is sent to browsers

**Low. CONFIRMED** (found in the test build). `app/legal/page.tsx:7`

```ts
import packageJson from '../../package.json';   // in a client component
```

**Scenario.** An attacker reads the bundle to see which libraries and version ranges you use, and picks advisories to try.

**Impact.** Makes targeting easier. No secrets are exposed.

**Fix.** Pass only the version, for example through a `NEXT_PUBLIC_APP_VERSION` value set in `next.config.ts`.

**Regression test.** After a build, assert that `eslint-config-next` does not appear in `.next/static`.

### F-13: "Copy as table" does not neutralise spreadsheet formulas

**Low. CONFIRMED** (traced). Off by default. `app/components/room/SessionSummary.tsx:52`

```ts
row.map((c) => c.replace(/[\t\r\n]+/g, ' ')).join('\t')
```

The CSV download protects against this with `csvCell`; the copy button does not.

**Attack.** A ticket title written by an outsider, such as `=IMPORTXML(...)`, is pasted into the backlog. Someone copies the summary into a spreadsheet, and the formula runs.

**Impact.** Could send spreadsheet contents to an attacker. It needs the summary feature on and several manual steps.

**Fix.** Apply the same leading-character check in `copyTable`.

**Regression test.** Extend the session summary e2e test with a title starting with `=` and check the copied text.

### F-14: Old rooms may still hold plaintext passwords

**Low. NEEDS CHECK.** `lib/firebase.ts:91`, and git history before commit `0588a28` (25 April 2026)

Earlier versions saved the room password as plaintext in the room document. Those documents have no `expiresAt`, so no expiry policy removes them. Under F-01's rule, anyone who has the document ID can read them, though those IDs were long and random and cannot be listed.

**Scenario.** Someone still has an old room's document ID, or gains database access, and reads passwords people may use elsewhere.

**Check.** In the Firestore console, filter `rooms` for documents with a `password` field. Also look for rooms with no `expiresAt`.

**Fix.** Delete all such rooms.

**Regression test.** A one-off query confirming that no room has a `password` field.

## Flaws that combine

- **F-01 and F-03:** someone outside the room can see how each named person voted in an "anonymous" session.
- **F-01 and F-09:** a removed person keeps watching the room live, and can rejoin under another name.
- **F-06 and F-09:** a removed person returns and posts as the host.
- **F-02 and F-07:** with no App Check, no required sign-in and no alert, one script can use up your quota or run up storage costs unnoticed.
- **F-05 and F-14:** personal data builds up indefinitely, which makes any future database leak worse.

## Checked and dropped

- **Forged identity:** the uid always comes from the verified token. No action accepts one from the request body as the caller.
- **Guest to host:** no route found. The rules block it, and the API checks host status inside each transaction.
- **CSRF and session cookies:** not applicable. The app uses no cookies; the token is sent in a header.
- **XSS:** no injection point found. React escapes names, chat and tickets. Ticket links are limited to `http` and `https`. The one use of `dangerouslySetInnerHTML` contains fixed content and escapes `<`.
- **SSRF, open redirects, path injection:** the server makes no requests to user-supplied addresses, there are no redirects from user input, and room codes are strictly checked.
- **Shared caching of user data:** room pages are served with `no-store`, and only static pages are cached.
- **Token revocation:** not checked, but there are no accounts to revoke.
- **Source maps:** only Next.js's own polyfill map was produced.
- **CORS:** no headers are set, so browsers apply the same-origin default.
- **Content Security Policy:** none is set. With no injection point found, this is a missing second layer and not a finding.
- **Payments, roles or plans:** the app has none.

## Coverage

| Entry | Status |
| --- | --- |
| `firestore.rules`, every line | Reviewed. **Emulator tests not run** (no Java). |
| `/api/room`, all 20 actions | Reviewed in code. Not run end to end, because that needs the emulator. |
| `/api/set-room-password`, `/api/verify-room-password` | Reviewed; both returned 410 locally |
| `/room/[roomCode]`, page and layout | Reviewed |
| `/`, `/legal`, metadata and image routes | Reviewed |
| `rooms`, `private`, `votes`, `messages`, `analytics` | Reviewed |
| Every Admin SDK use | Reviewed, including the client bundle |
| `lib/*` | Reviewed |
| Components showing user data (chat, participants, tickets, backlog, summary, results) | Reviewed |
| Presentation-only components (theme, toast, confirm dialog, carousel, shortcuts, confetti, side rail and similar) | Partly reviewed: searched for unsafe patterns, not read line by line |
| Secrets in the repo and git history | Reviewed by searching all branches for common key formats; none found. An unusual format could be missed. |
| Dependencies | Reviewed with `npm audit`. 25 of the 42 Next.js advisories were read in full or in part; the others were judged by title. |
| `e2e/*` | Not audited; test code, used for reference |
| Deployed rules, Firebase settings, Google Cloud, Vercel | **Not reviewed.** Not visible from the repo; see below. |
| Realtime Database, Storage, Cloud Functions, webhooks | Not applicable; not in the code |

## Manual checks

**Firebase console**

1. **Firestore > Rules: do the live rules match `firestore.rules`?** Do this first. Nothing in the repo deploys them. Until 13 October 2026 the rules let anyone list and delete every room, and change almost anything in them. If those are still live, that is a Critical flaw.
2. Firestore > Data: look for an `analytics` collection (F-02) and rooms with a `password` field (F-14).
3. Authentication > Sign-in method: only Anonymous should be enabled.
4. Authentication > Settings: remove unknown authorised domains, and check the sign-up quota per IP address.
5. Storage and Realtime Database: if either was ever created, its rules should deny everything.
6. App Check: confirm its status for Firestore and Authentication (F-07).

**Google Cloud console**

7. Firestore > Time-to-live: check for a policy on `rooms.expiresAt` (F-05).
8. APIs & Services > Credentials: restrict the browser API key to your domains and to the Firebase APIs you use. Check that no other API, such as Maps or Gemini, accepts it.
9. IAM > Service accounts: the key used by Vercel should have only the Firestore and Auth access it needs, not Owner or Editor. Delete unused keys.
10. Billing: set a budget alert. Alerts do not stop spending.

**Vercel**

11. `FIREBASE_SERVICE_ACCOUNT_JSON` should be marked sensitive and not have a `NEXT_PUBLIC_` name. Check whether preview deployments use the production key.
12. `FIRESTORE_EMULATOR_HOST`, `FIREBASE_AUTH_EMULATOR_HOST` and `NEXT_PUBLIC_USE_FIREBASE_EMULATOR` must not be set. With the auth emulator variable set, the server accepts unsigned tokens.
13. If another proxy sits in front of Vercel, confirm that visitors cannot forge `x-forwarded-for`, which the per-IP limits rely on.

**GitHub**

14. Check whether the repository is public before pushing this report. Turn on secret scanning.
