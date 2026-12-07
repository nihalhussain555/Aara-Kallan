# Aara Kallan (ആരാ കള്ളൻ?)

**Tagline:** *Catch the thief if you can!*

Aara Kallan is a real-time multiplayer and AI-powered browser adaptation of the classic Malayalam **Kallan Police** (Raja, Mantri, Police, Kallan) parlor game, built with React, Vite, Tailwind CSS, Node.js, Express, and Socket.IO.

---

## Features

- **Two Game Modes (Shared Core Engine):**
  - **Play with Friends:** Create private rooms with unique 6-character codes, copy/share invite links, customize rounds (1, 3, 5, 10, or Custom 1–50), timers, and scoring, mark ready in a real-time waiting lobby (4–10 players), and play together live.
  - **Play with AI:** Solo play against 3 to 9 computer-controlled Kerala-inspired personalities (4, 6, 8, or 10 players) across **Easy**, **Medium**, and **Hard** difficulty levels with customizable rounds (1–50) and zero external AI APIs.
- **Traditional Kallan Police Roles & Flow:**
  - **Raja (രാജാവ്)**, **Mantri (മന്ത്രി)**, **Police (പോലീസ്)**, **Kallan (കള്ളൻ)**, and **Praja (പ്രജ)** for 5–10 player matches.
  - Server-authoritative secret role shuffling, per-player state projection (never leaks hidden roles before reveal), Raja reveal, secret Police patrol & court clues, Mantri accusation with countdown timer, dramatic card flip reveals, and configurable scoring.
- **Resilience & Anti-Cheat:**
  - Guest play with zero mandatory login.
  - Per-tab `sessionStorage` reconnection tokens (`reconnect` Socket.IO event) for seamless refresh/disconnect recovery.
  - Host migration if host disconnects mid-game, plus strict server turn and duplicate-action validation.
- **Real-Time Voice Chat:**
  - Opt-in room voice on the game screen: every human player can talk at the same time and hear every other human, in any phase and in both game modes. AI opponents are never part of the call.
  - Peer-to-peer WebRTC audio mesh (up to 10 players), signalled through the existing Socket.IO room connection. Voice audio never touches the server and is never recorded or stored.
  - Mic and speaker mute, incoming volume (remembered per browser), live speaking rings on avatars, and Connected/Connecting/Disconnected status, with readable messages for blocked or missing microphones.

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
│   │   │   ├── constants.js     # Roles, scoring presets, AI profiles
│   │   │   ├── gameEngine.js    # Authoritative game rules & state projection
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
    ├── vercel.json              # SPA rewrite + build/output settings for Vercel
    ├── .env.example             # VITE_API_URL, VITE_SOCKET_URL
    ├── index.html
    ├── vite.config.js           # Vite dev server + proxy for /socket.io and /api
    └── src/
        ├── App.jsx              # Routing, Socket.IO sync & auto-reconnect
        ├── index.css            # Royal mystery theme, Kasavu borders, 3D card flip
        ├── utils/
        │   ├── constants.js
        │   ├── socket.js
        │   └── sound.js         # Web Audio API sound effects + mute toggle
        ├── components/
        │   ├── AvatarBadge.jsx
        │   ├── HowToPlayModal.jsx
        │   ├── Navbar.jsx
        │   ├── RoleCard.jsx
        │   ├── ScoreboardPanel.jsx
        │   └── ToastNotification.jsx
        └── pages/
            ├── HomePage.jsx
            ├── FriendsPage.jsx
            ├── PlayAIPage.jsx
            ├── LobbyPage.jsx
            ├── GamePage.jsx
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
npm test
```

### 5. Production Build & Start

```bash
npm run build
npm start
```

With `NODE_ENV=development` the Express server also serves the built `frontend/dist` bundle on the
same port, which is handy for a one-port production preview. Set `SERVE_CLIENT_DIST=1` to force that
mode on, or `SERVE_CLIENT_DIST=0` to switch it off; it is always off when `NODE_ENV=production`,
because the deployed frontend lives on Vercel, not on the backend host.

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
