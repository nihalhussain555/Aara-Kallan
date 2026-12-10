# Aara Kallan (ആരാ കള്ളൻ?)

**Tagline:** *Catch the thief if you can!*

Aara Kallan is a real-time multiplayer and AI-powered browser adaptation of the classic Malayalam **Kallan Police** (Raja, Mantri, Police, Kallan) parlor game, built with React, Vite, Tailwind CSS, Node.js, Express, and Socket.IO.

---

## Features

- **Two Game Modes (Shared Core Engine):**
  - **Play with Friends:** Create private rooms with unique 6-character codes, copy/share invite links, customize rounds (1, 3, 5, 10, or Custom 1–50), phase timers and rank points, mark ready in a real-time waiting lobby (2–10 real players), and play together live. The host needs **at least two real players** before Start unlocks — AI seats complete a court but never substitute for the second human (`MIN_HUMAN_PLAYERS`). A lobby short of the four seats the ladder needs is then topped up with AI when the host starts (2 humans → 2 AI, 3 → 1, 4+ → none), each filler unique in name, avatar and id, and those seats are dismissed again on return to the lobby.
  - **Play with AI:** Solo play against 3 to 9 computer-controlled Kerala-inspired personalities (4, 6, 8, or 10 players) across **Easy**, **Medium**, and **Hard** difficulty levels with customizable rounds (1–50) and zero external AI APIs. Bots obey exactly the same server validation as humans — they wait for the backend's answer, follow the same exchange and hand-off rules, and are scored through the same ledger.
- **The Royal Ladder (server-authoritative role hunt):**
  - Roles ride **physical chits**. Every role is dealt on a card with its own id, seat position and holder, and `rolesByPlayerId`, `cardByPlayerId` and the Raja/Rani/Mantri/Police/Kallan ids are all *derived* from that deck — handing a card to somebody else **is** the role change, so an exchange cannot drift away from what the screen animates.
  - The hunt climbs **Raja → Rani → (host's custom ranks) → Mantri → Police → Kallan**, and only ranks that were actually dealt are on it: a four-seat court runs Raja → Rani → Police → Kallan, and the fifth seat is filled by a sealed **Praja** decoy.
  - **A correct search pays the hunter and keeps them on the clock.** The engine validates the seat server-side, exchanges exactly two chits — the hunted rank lands on the chooser's seat, their old hunter chit on the seat they searched — and awards the value of the rank the chooser *was holding*. So with the shipped defaults the player who finds the Rani banks the Raja's 1000, whoever then finds the Mantri banks the Rani's 800, the Police finder banks 600 and the Kallan finder banks 400. The rule is read off `discovery.sequence`, so a host's custom ranks between the Rani and the Mantri price themselves the same way — nothing in the payout path is hardcoded to the four classic roles. The same chooser moves down to the next rung on a fresh clock.
  - **A wrong search exchanges those two chits and passes the turn.** Nobody scores and nothing is deducted: the seat that was searched receives the hunter chit, becomes the new chooser, and hunts the very same target role. No third card is ever touched, and only the two players' ownership moves — applied atomically before the new board is broadcast to every client. The seat that was searched is now public (it holds a known rank), while the chooser keeps the chit that was just turned over and drops back into the sealed court, so each miss burns exactly one candidate and the ladder cannot deadlock.
  - The **Police** rung is the showdown, is settled entirely server-side against `rolesByPlayerId`, and happens once. Naming the Kallan shows **"Police Caught Kallan!"**, pays that Police their own rank's configured price and closes the round at once. Naming anyone else shows **"Kallan Escaped!"**, pays the Police nothing, exchanges no chit, hands over no turn and grants no second guess. The **Kallan scores nothing in either case** — `sanitizeSettings` forces `rolePoints.KALLAN = 0`, so no host table can price the thief. Every award is keyed once per rung, so a repeated pick, a late second request and the closing watchdog can never stack a payment. The rule is identity-blind: bots score through the same ledger, and the results screen names who caught whom, or reports that the thief slipped away.
- **Configurable Rank Points:** the host prices every ladder rank in the lobby (`ScoringPanel`, 0–5000), custom roles carry their own authored value, the Kallan is fixed at zero, and every award is written once to a per-round **idempotent score ledger** (`discover`, keyed `discover:<rung>:<role>:<player>`) that is the only source the scoreboard reads — so a retried request, a double watchdog or a bot acting on a stale timer can never pay a rank twice. Points are only ever *added*: a wrong search and the exchange it triggers pay nobody and deduct nothing, and `computeStandings` carries each player's `discoveryPoints` alongside the `prizePoints` bucket that no round can currently fill.
- **Traditional Roles & Flow:**
  - **Raja (രാജാവ്)**, **Rani (റാണി)**, **Mantri (മന്ത്രി)**, **Police (പോലീസ്)**, **Kallan (കള്ളൻ)**, and **Praja (പ്രജ)** for 5–10 player matches.
  - Server-authoritative secret dealing, a per-player state projection that never leaks a hidden role, the Raja reveal, the Police patrol warrant on the final rung, dramatic card flip reveals, and a full search & swap trail on the results screen.
- **Scratch-to-Reveal Chits:** Every player is dealt one sealed role card at the start of a round and grinds away a silver-and-gold canvas coating with a finger or mouse to read it.
  - Real HTML Canvas erasure (no static image), soft brush trails, device-pixel-ratio aware, and the page cannot scroll under the card while scratching.
  - The role is never in the DOM before the threshold is reached, and only the *opened* flag is broadcast — the secret itself stays server-side. A `role_reveal` event validates the player and their assigned role.
  - The deal phase holds until every chit is open (with one bounded grace for an AFK player), so nobody enters the Durbar knowing only half the table. Reveal percentage, per-player state across refresh, and AI auto-reveal are all handled.
  - A **Chit Scratch** countdown (8–30s) is in the phase timer settings, and the mute control in the header silences the scratch rasp.
  - The open threshold is **exactly 50 % of the foil's surface area** — the chit flips itself open the instant coverage crosses it, so the player never has to clear the rest. It is a single constant: `SCRATCH_REVEAL_AT` in `frontend/src/utils/constants.js`.
- **Resilience & Anti-Cheat:**
  - Guest play with zero mandatory login.
  - Per-tab `sessionStorage` reconnection tokens (`reconnect` Socket.IO event) for seamless refresh/disconnect recovery.
  - Host migration if host disconnects mid-game, plus strict server turn and duplicate-action validation.
- **Real-Time Voice Chat:**
  - Opt-in room voice on the game screen: every human player can talk at the same time and hear every other human, in any phase and in both game modes. AI opponents are never part of the call.
  - Peer-to-peer WebRTC audio mesh (up to 10 players), signalled through the existing Socket.IO room connection. Voice audio never touches the server and is never recorded or stored.
  - Mic and speaker mute, incoming volume (remembered per browser), live speaking rings on avatars, and Connected/Connecting/Disconnected status, with readable messages for blocked or missing microphones.

- **Installable PWA:** Add Aara Kallan to a phone or desktop home screen, launch it in a standalone
  window with no browser chrome, and open the app shell offline (rules, cached pages, saved profile)
  with honest messaging for the parts that need a connection. New versions are offered through an
  in-app **Update Now** that never fires mid-match. See [Progressive Web App (PWA)](#progressive-web-app-pwa).

---

## Project Structure

```text
Aara Kallan/
├── package.json                 # Root scripts (dev, build, start, test, install:all)
├── render.yaml                  # Render Blueprint for the backend web service
├── README.md
├── backend/
│   ├── package.json
│   ├── .env.example             # PORT, HOST, CLIENT_URL, optional MONGODB_URI / JWT_SECRET
│   ├── src/
│   │   ├── index.js             # Express + Socket.IO server, /health, graceful shutdown
│   │   ├── config/
│   │   │   └── env.js           # Environment loading & validation
│   │   ├── game/
│   │   │   ├── constants.js     # Roles, ladder, rank-point presets, phase timers, locks
│   │   │   ├── gameEngine.js    # Authoritative deck, ladder, exchanges, ledger & projection
│   │   │   ├── aiEngine.js      # Easy / Medium / Hard bot strategies
│   │   │   └── roomManager.js   # Room lifecycle, codes, reconnection grace periods
│   │   └── socket/
│   │       └── socketHandler.js # Real-time Socket.IO event handlers & timers
│   └── test/
│       ├── gameEngine.test.js
│       ├── aiEngine.test.js
│       └── socketIntegration.test.js
└── frontend/
    ├── package.json
    ├── vercel.json              # SPA rewrite (SW/manifest/icon paths excluded) + cache headers
    ├── .env.example             # VITE_API_URL, VITE_SOCKET_URL
    ├── index.html               # iOS/standalone meta + inline boot splash
    ├── vite.config.js           # Vite dev/preview proxy + vite-plugin-pwa (manifest & Workbox)
    ├── public/
    │   ├── favicon.svg
    │   └── icons/               # PWA app icons: 192, 512, maskable-512, apple-touch
    └── src/
        ├── App.jsx              # Routing, Socket.IO sync & auto-reconnect, offline awareness
        ├── index.css            # Royal mystery theme, Kasavu borders, 3D card flip
        ├── utils/
        │   ├── constants.js
        │   ├── profile.js       # localStorage player name + avatar (survives offline re-open)
        │   ├── pwa.js           # standalone / install / offline-message helpers
        │   ├── socket.js
        │   └── sound.js         # Web Audio API sound effects + mute toggle
        ├── hooks/
        │   ├── useInstallPrompt.js
        │   ├── useNetworkStatus.js
        │   └── useVoiceChat.js
        ├── components/
        │   ├── AvatarBadge.jsx
        │   ├── ConfirmDialog.jsx
        │   ├── HowToPlayModal.jsx
        │   ├── Navbar.jsx
        │   ├── PhaseTimerSelector.jsx
        │   ├── PwaUpdateNotice.jsx  # SW registration + update / offline-ready banner
        │   ├── RoleCard.jsx
        │   ├── RoundSelector.jsx
        │   ├── ScoreboardPanel.jsx
        │   ├── ScoringPanel.jsx  # host rank-price table (the Kallan is fixed at zero)
        │   ├── ScratchCard.jsx  # canvas foil + pointer-event scratching
        │   ├── ToastNotification.jsx
        │   └── VoicePanel.jsx
        └── pages/
            ├── HomePage.jsx
            ├── FriendsPage.jsx
            ├── PlayAIPage.jsx
            ├── LobbyPage.jsx
            ├── GamePage.jsx
            ├── OfflinePage.jsx
            └── ResultsPage.jsx
```

---

## Installation & Local Development

### Prerequisites

- **Node.js** v20+ (`engines` in every `package.json`; tested with Node v25.2.1 & npm 11.6.2)

### 1. Install Dependencies

```bash
npm run install:all
```

### 2. Configure Environment Variables

Copy the example environment files and customize them for your environment:

```bash
# Backend
cp backend/.env.example backend/.env

# Frontend
cp frontend/.env.example frontend/.env
```

- **Backend (`backend/.env`):** `PORT`, `HOST`, `CLIENT_URL`, `NODE_ENV` (`MONGODB_URI` and `JWT_SECRET` are optional — no database or authentication is wired up yet).
- **Frontend (`frontend/.env`):** `VITE_API_URL`, `VITE_SOCKET_URL`.

### 3. Run in Development Mode

Starts both the Express/Socket.IO backend (`http://localhost:3001`) and the Vite React frontend (`http://localhost:5173`):

```bash
npm run dev
```

Open **http://localhost:5173** in multiple browser tabs or devices on your network to test live multiplayer!

### 4. Run Automated Tests

```bash
npm test          # root: runs the backend suite (node --test)
cd backend && npm test
```

`backend/test/socketIntegration.test.js` drives the whole match over real Socket.IO connections and
covers the contract the UI depends on: unique chits and an exchange of exactly the two searched cards
on a miss, several wrong picks in a row, the searched player taking the turn and hunting the same
rank, a correct pick paying the hunter and advancing them down the ladder, the Police naming the
Kallan to close a round, a Police miss paying nobody and granting no second pick, the
two-real-player gate (a solo friends room is refused, then
two humans start and exactly two uniquely-named AI seats join), two humans topped up with AI, a bot
taking a validated turn,
every client animating an identical board with sealed roles never leaking, and a refresh during a
trade restoring the server state without repeating the exchange or the payment.

**Socket events.** The client emits `create_room`, `join_room`, `leave_room`, `reconnect`,
`player_ready`, `start_game`, `update_settings`, `custom_role_save`, `custom_role_remove`,
`role_reveal`, `raja_ack`, `discovery_pick`, `submit_alibi`, `next_round`, `play_again`,
`return_to_lobby` and the `voice_*` signalling events. The server answers with `room_state`,
`time_sync`, `game_started`, `role_assignment`, `role_revealed`, `chooser_changed`,
`selection_submitted`, `selection_result`, `card_swapped`, `role_discovered`, `score_updated`,
`ai_turn_started`, `reveal_roles`, `round_started` and `game_completed` — and every one of them is
followed by an authoritative `room_state` snapshot per player, which is what a reconnecting or
late-joining tab uses to rebuild the exact same board. Nothing in those payloads contains a role the
viewer is not allowed to know: `discovery_pick` is the only place a pick is judged, and correctness
is never decided by the browser.

### 5. Production Build & Start

```bash
npm run build
npm start
```

With `NODE_ENV=development` the Express server also serves the built `frontend/dist` bundle on the
same port, which is handy for a one-port production preview. Set `SERVE_CLIENT_DIST=1` to force that
mode on, or `SERVE_CLIENT_DIST=0` to switch it off; it is always off when `NODE_ENV=production`,
because the deployed frontend lives on Vercel, not on the backend host.

---

## Progressive Web App (PWA)

Aara Kallan is installable and partially playable offline. The game itself is untouched — the PWA
layer only adds an app shell, an install path, and clear offline behaviour.

**What is wired up**

| Concern | Behaviour |
| --- | --- |
| Tooling | `vite-plugin-pwa` (Workbox `generateSW`, `registerType: 'prompt'`, `injectRegister: 'manual'`). `components/PwaUpdateNotice.jsx` owns registration through `useRegisterSW` from `virtual:pwa-register/react`, and `App.jsx` mounts it on every route. |
| Manifest | `frontend/dist/manifest.webmanifest`, generated from `vite.config.js` — name `Aara Kallan — Catch the thief if you can!`, short name `Aara Kallan`, `display: standalone`, `start_url: /?source=pwa`, `scope: /`, theme/background `#050814`, plus "Play with Friends" and "Play with AI" shortcuts. |
| Icons | `frontend/public/icons/` — `icon-192x192.png`, `icon-512x512.png`, `maskable-512x512.png`, `apple-touch-icon.png` (gold crown on navy, matching the navbar logo and favicon). |
| Boot screen | Inline splash inside `#root` in `index.html`; React replaces it on mount, so installed launches show a branded screen instead of a blank page. iOS/standalone meta tags accompany it. |
| Caching | Precached shell (JS/CSS/HTML/SVG/PNG/WOFF2/manifest), Google Fonts CSS stale-while-revalidate, font files cache-first, images stale-while-revalidate, SPA navigations fall back to `index.html`. |
| Never cached | `/api/*`, `/socket.io/*`, `/health` — excluded from the navigation fallback, and no runtime route touches them. |
| Install UI | `hooks/useInstallPrompt.js` + an Install button in the navbar, the home-page card, and the mobile drawer. Dismissing re-asks after 7 days. |
| Offline UI | `hooks/useNetworkStatus.js` drives the navbar pill, a top banner, and the `/offline` page ("Still available" vs "Needs a connection"). Creating/joining rooms and starting an AI match refuse with an explicit message instead of hanging. |
| Local prefs | `utils/profile.js` keeps the player name and avatar in `localStorage` (`aara_kallan_profile_v1`) so re-opening the app remembers you. |
| Updates | A new version is detected on load and hourly; the banner offers **Update Now**. While `room.status === 'IN_GAME'` it says the update will apply after the match and the button stays disabled, because applying it reloads the page. |

**Development note:** the service worker is deliberately **disabled in `vite dev`**
(`devOptions.enabled: false`) because caching transformed modules serves stale code after every
edit. Test install / offline / update behaviour against a production build only:

```bash
cd frontend
npm run build      # emits dist/sw.js, dist/workbox-*.js, dist/manifest.webmanifest, dist/icons/
npm run preview    # http://localhost:4173, proxying /api and /socket.io to the backend on :3001
```

`http://localhost` counts as a secure context, so no certificate is needed locally.

**Production note:** a service worker requires HTTPS (already true on Vercel). `frontend/vercel.json`
keeps `sw.js`, `workbox-*.js`, `manifest.webmanifest`, `icons/` and `favicon.svg` out of the SPA
rewrite and gives `sw.js` a `max-age=0, must-revalidate` cache header so new deploys get noticed.

**Testing checklist**

1. **Install** — open the built app in Chrome (Android/desktop) and use the Install button or the
   browser's own install icon; on iOS use Share → *Add to Home Screen* (iOS never fires
   `beforeinstallprompt`). Verify the app opens standalone, without browser chrome.
2. **Launch & navigate** — from the installed app, check `/`, `/friends`, `/ai`, the rules modal and a
   room URL all route correctly, and the shortcuts appear on a long-press of the app icon.
3. **Offline** — load the app once while online (the shell must be precached first), then switch the
   network off (DevTools → Network → Offline, or airplane mode) and reload. The home page renders, the
   offline banner shows, `/offline` explains what still works, and room actions return the clear
   "needs an internet connection" message.
4. **Transitions** — bring the network back: the pill turns green, `/offline` flips to "You are back
   online", and room creation succeeds again.
5. **Update** — deploy a new build and keep the old tab open. The banner appears on the next load or
   within the hourly check. Start a match first to confirm the guard: the banner defers and
   **Update Now** stays disabled until the match ends.
6. **Regression** — play a full AI match and a two-player friends room; drop the network mid-room and
   restore it to confirm Socket.IO reconnection still recovers the seat.

**Known limits** — the offline shell needs one prior online visit before it is cached, the very first
navigation of a fresh install is not yet SW-controlled (the Google Fonts stylesheet is captured from
the second load on), and multiplayer, AI matchmaking and voice chat genuinely need a live connection.

## Deployment (Vercel frontend + Render backend)

The repository deploys as two independent services.

**Vercel — `frontend/`**

| Setting | Value |
| --- | --- |
| Root Directory | `frontend` |
| Install Command | `npm install` |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Environment Variables | `VITE_API_URL`, `VITE_SOCKET_URL` → `https://YOUR_RENDER_SERVICE_URL` |

`frontend/vercel.json` carries the same settings and the SPA rewrite so refreshing `/game/CODE`
(or `/lobby/CODE`, `/results/CODE`) returns `index.html` instead of 404.

**Render — Web Service, `backend/`**

| Setting | Value |
| --- | --- |
| Root Directory | `backend` |
| Build Command | `npm install` |
| Start Command | `npm start` |
| Health Check Path | `/health` |
| Environment Variables | `NODE_ENV=production`, `CLIENT_URL=https://YOUR_VERCEL_APP_URL`, `HOST=0.0.0.0`, optional `MONGODB_URI`, optional `JWT_SECRET` |

`render.yaml` at the repository root describes the same service for a Blueprint deploy.

**Order of work**

1. Push the repo to GitHub and create the Render Web Service from it (or apply `render.yaml`).
2. Leave `CLIENT_URL` at the Vercel URL you are about to use; Render deploys and `/health` returns 200.
3. Create the Vercel project with Root Directory `frontend`, add both `VITE_*` variables pointing at
   the Render URL, and deploy.
4. Back in Render, confirm `CLIENT_URL` lists the Vercel production origin (plus any preview origins
   you test with) and redeploy if you changed it — CORS origins are read at boot.
5. Smoke test: create a room on one device, join with its code from another, start a match, and check
   the countdown, the 5-second alerts, and reconnection after a page refresh.

Keep one instance for real-time play: rooms live in server memory, so a second instance would split
players into separate rooms.
