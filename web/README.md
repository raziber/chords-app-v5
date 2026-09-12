# Chords web

A static React PWA for the Chords AWS API. It has no application server: the browser calls API Gateway directly with a Google ID token. Install dependencies with `npm install`, copy `.env.example` to `.env.local`, then run `npm run dev` or `npm run build`.

The preview starts in clearly labelled **Demo mode** unless both public `VITE_` values are present. Demo search uses an original fictional song and library changes are stored only in that browser's localStorage; they never pretend to sync.

For live AWS use, set both values in `.env.local` and register the deployed web origin (for example `https://chords.example.com`) as an **Authorized JavaScript origin** on the Google OAuth web client. The API Gateway must also allow that origin through CORS. This static browser app can read songs already cached by the AWS catalog, but cannot acquire uncached Ultimate Guitar content because that collection requires the native hydrated-WebView collector.

`npm test` checks chord transposition and collision-safe chord positioning. Browser microphone permission is required for the chromatic tuner. The service worker caches the app shell; authenticated API responses are not cached.
