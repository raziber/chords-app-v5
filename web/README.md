# Chords web

A static React PWA for the Chords AWS API. It has no application server: the browser calls API Gateway directly with a Google ID token. Install dependencies with `npm install`, copy `.env.example` to `.env.local`, then run `npm run dev` or `npm run build`.

If the two public `VITE_` values are absent, the app starts in clearly labelled **Demo mode**. Demo search uses an original fictional song and library changes are stored only in that browser's localStorage; they never pretend to sync. Add the API URL and Google Web client ID to use the live backend.

`npm test` checks chord transposition and collision-safe chord positioning. Browser microphone permission is required for the chromatic tuner. The service worker caches the app shell; authenticated API responses are not cached.
