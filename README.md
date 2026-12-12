# idoLED

Turn your phone into a glowing fan sign for concerts: alone, or synced with friends into one giant sign.

## Features

- **Sign**: scrolling or still text, speed, direction, size, four fonts, LED dot-matrix look, an optional neon glow (off by default, adjustable strength), and effects (blink, pulse, rainbow, flash). Hold the phone sideways or upright. Korean, emoji and ♥ all work.
- **Fan phrases**: one-tap Korean phrases idols read on signs (사랑해, 여기 봐줘, 손하트 해줘…), shown with their meaning.
- **Translate**: switch the message between English, 한국어 and 日本語 with one tap. Built-in fan phrases have checked translations that work offline. Anything else you type is translated by Claude (see below) and remembered on the phone, so switching back and forth is free and works offline afterwards.
- **Saved signs**: save one per song, then swipe between them while the sign is up.
- **Account (optional)**: sign in with an emailed code to back up saved signs and get them on any phone. Everything else works without an account, and offline.
- **Group signs** (synced), shared by QR code:
  - *Spell*: one letter per phone, with an optional one-by-one reveal.
  - *Wall*: one message scrolls across every phone as if they were a single screen.
  - *Wave*: colour ripples down the row, or everyone flashes on the beat.
- Keeps the screen awake, goes fullscreen where the browser allows it, works offline after the first visit, and has no ads.

## How group sync works (and why there's no server)

Venues have terrible signal, so the sync design never needs the network during the show:

1. The whole group setup is encoded in the link (`#g=…`). Nothing is stored anywhere, and the part after `#` is never sent to the web host.
2. Each person picks their spot. #1 stands on the far right as the group faces the stage, so the stage sees spot #1 on its left.
3. Every phone computes what to draw from its own clock. Phones keep time within a fraction of a second of each other. If one phone is visibly out of step, tap the screen and use the **Timing − / +** buttons.
4. Wall letters are laid out in fixed-width cells instead of measured font widths. iPhones and Androids use different fonts, and measured widths would make the message break apart at the edges between phones.

Flashing effects stay under 3 flashes per second, following photosensitivity guidance. The tests check this.

## Develop

```bash
npm install
npm run dev        # http://localhost:5173, also reachable from your phone on the same Wi-Fi
npm test           # sync math, link encoding, flash-rate limits, account sync
npm run build      # static files in dist/
```

## Translation setup

Typed messages are translated by Claude through a small server function, `api/translate.ts` (shared logic in `server/translate.ts`). The API key stays on the server and never reaches phones.

- **Locally:** put `ANTHROPIC_API_KEY=...` in `.env.local` (git ignores it), then run `npm run dev`. Without a key, the built-in phrases still work; typed text shows "Translation isn't set up on this server".
- **On Vercel:** add `ANTHROPIC_API_KEY` under Project → Settings → Environment Variables. Optionally set `ALLOWED_ORIGIN` to your site's address (e.g. `https://idoled.vercel.app`), so other websites can't use your translator from a browser.
- **Model:** defaults to `claude-opus-5-5`. Set `TRANSLATE_MODEL` (e.g. `claude-haiku-5-5`) to switch without changing code.
- **Cost:** with Opus 5.5, roughly half a cent to one cent per *new* translation. Phrasebook phrases and repeats cost nothing.
- **Limits:** each server instance allows 15 translations per minute per person and 600 per hour in total. That's best effort, because serverless instances don't share memory. **Set a monthly spend limit on the key in the Claude Console**: that's the real protection against a surprise bill.

## Accounts setup (Supabase)

Accounts are optional and private: each person sees only their own signs. The phone's copy is the one that counts while you use the app; the account is a backup that syncs in the background (`src/account/`). Signed-out visitors never download the sign-in code.

1. **Database:** in the Supabase dashboard, open SQL Editor → New query, paste `supabase/migrations/0001_accounts.sql`, and run it. It creates the tables, locks every row to its owner, and adds in-app account deletion.
2. **Email codes:** under Authentication → Emails (templates), add `{{ .Token }}` to the **Magic Link** and **Confirm signup** templates, e.g. `<p>Your idoLED code: <b>{{ .Token }}</b></p>`. The app signs in with the code, not the link.
3. **Sending email:** Supabase's built-in sender only delivers to your project's team members, a few per hour: fine for testing. Before launch, connect a real sender (e.g. Resend) under Authentication → Emails → SMTP settings.
4. **Apple / Google:** their buttons appear by themselves once the providers are switched on under Authentication → Sign In / Providers. Add your site's address under Authentication → URL Configuration → Redirect URLs.

The project's URL and publishable key are in `src/account/config.ts`. Both are public by design (they ship in every copy of the app); row-level security is what protects the data. To build without accounts, set `VITE_SUPABASE_URL=` (empty).

## Put it online (needed for group links)

`dist/` is a plain static site, so any static host works for free: Netlify (drag and drop `dist/`), Cloudflare Pages, GitHub Pages or Vercel. It must be served over **HTTPS**: phones only allow wake lock, offline mode and install on secure sites.

Group links point at whatever address the app was opened from. To pin a fixed address, which a native build must have, build with:

```bash
VITE_PUBLIC_URL=https://your-site.example/ npm run build
```

## Making it a native iOS/Android app later

The code is laid out to be wrapped with [Capacitor](https://capacitorjs.com):

- Everything device-specific lives in `src/platform.ts` (wake lock, fullscreen, orientation, copy/share, clock). Swap those for Capacitor plugins such as `@capacitor-community/keep-awake`, `@capacitor/screen-orientation`, `@capacitor/share` and a screen-brightness plugin. The rest of the app doesn't change.
- Storage goes through `src/core/storage.ts`, which is async so Capacitor Preferences can replace localStorage (iOS can clear a web view's localStorage when space runs low).
- `base: './'` in `vite.config.ts` makes the build load correctly inside the native web view.

```bash
npm i @capacitor/core @capacitor/cli @capacitor/ios @capacitor/android
npx cap init idoLED com.example.idoled --web-dir dist
npm run build && npx cap add ios && npx cap add android
```

What native adds over the web version: setting brightness to maximum automatically, a reliable screen-on lock (iPhone home-screen web apps had wake-lock bugs before iOS 18.4), true fullscreen on iPhone, and App Store / Play Store presence.

## Known limits of the web version

- **iPhone**: Safari can't put a web page in fullscreen. Add the app to the Home Screen and open it from there to get no browser bars.
- **iPhone**: the page can't lock rotation, so idoLED rotates the drawing itself when the phone is held sideways with rotation lock on. If the text comes out upside down, tap **Flip**.
- Web pages can't set screen brightness. Remind people to turn it up.
- Group sync is only as good as the phones' clocks: usually within about 0.1 s, which is fine for Spell and Wave, and slightly visible in a fast Wall scroll.
