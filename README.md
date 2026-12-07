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

---

## Project Structure

```text
Aara Kallan/
├── package.json                 # Root scripts (dev, build, start, test, install:all)
├── README.md
├── backend/
│   ├── package.json
│   ├── src/
│   │   ├── index.js             # Express + Socket.IO server & static prod hosting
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

- **Node.js** v18+ (tested with Node v25.2.1 & npm 11.6.2)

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

- **Backend (`backend/.env`):** `PORT`, `CLIENT_URL`, `MONGODB_URI`, `NODE_ENV` (and optional `JWT_SECRET` if authentication is enabled).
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

The production Express server on `PORT` (default `3001`) automatically serves the built `frontend/dist` bundle alongside Socket.IO.
