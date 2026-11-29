# Frontend architecture

## Stack

React 18, Vite 5, JavaScript (JSX), Tailwind CSS 3, React Router 6, Axios, Recharts, Lucide React, Socket.IO Client, Vitest and React Testing Library.

## Structure

```
src/
├── components/
│   ├── common/       Button, Modal, Badge, fields, pagination, feedback states
│   ├── dashboard/    StatCard and Recharts charts
│   ├── files/        FileTable, UploadZone, FileDetailsModal
│   ├── security/     (severity UI lives in common/Badge)
│   └── layout/       AppShell, Sidebar, Topbar
├── context/          AuthContext, UIContext (toasts + confirms), NotificationContext
├── hooks/            useResource (loading/error/reload)
├── pages/            auth screens, workspace pages, admin pages, share page
├── services/         api.js (Axios + CSRF + refresh), authService, fileService, platformService
├── utils/            formatting, severity/role styles
└── test/             setup and component tests
```

## Visual design

Lockbyte uses a light, warm interface by default: an off-white canvas, white surfaces, soft borders and a calm teal accent. Semantic colors are defined as CSS variables in `tailwind.config.js` and `index.css`, so the palette can be rethemed in one place. The typeface is Plus Jakarta Sans with JetBrains Mono for identifiers.

## Security posture

- Tokens are never written to localStorage. All auth material lives in HttpOnly cookies managed by the browser.
- The SPA bootstraps by calling `/api/auth/csrf`, then `/api/auth/me`; Axios attaches the CSRF token from `api.js` to every mutation.
- On a 401 from a protected request the interceptor calls `/api/auth/refresh` once (shared promise), then replays the original request. Login/refresh/register are excluded to avoid loops.
- Role checks in the UI (`isAdmin`, `isManager`) only hide controls. All page data and actions are still authorized by the API.
- File downloads use browser navigation to API URLs with credentials; decrypted bytes are never placed in application state.

## UI conventions

Consistent card/table/modal primitives, skeletons for loading, explicit empty/error states, confirmation dialogs for destructive actions, pagination on all lists, truncation for long filenames, and responsive sidebar/topbar behaviour.
