# Lightwall

Turn your phone into a glowing fan sign for concerts: alone, or synced with friends into one giant sign.

## Features

- **Sign**: scrolling or still text, speed, direction, size, four fonts, neon glow, LED dot-matrix look, and effects (blink, pulse, rainbow, flash). Hold the phone sideways or upright. Korean, emoji and ♥ all work.
- **Fan phrases**: one-tap Korean phrases idols read on signs (사랑해, 여기 봐줘, 손하트 해줘…), shown with their meaning.
- **Group colours**: starter themes for 12 groups. Only TWICE and SEVENTEEN use published official colours; the rest are approximations. Check them in `src/data/fandom.ts`.
- **Saved signs**: save one per song, then swipe between them while the sign is up.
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
npm test           # sync math, link encoding, flash-rate limits
npm run build      # static files in dist/
```

## Put it online (needed for group links)

`dist/` is a plain static site, so any static host works for free: Netlify (drag and drop `dist/`), Cloudflare Pages, GitHub Pages or Vercel. It must be served over **HTTPS**: phones only allow wake lock, offline mode and install on secure sites.

Group links point at whatever address the app was opened from. To pin a fixed address, which a native build must have, build with:

```bash
VITE_PUBLIC_URL=https://your-site.example/ npm run build
```

## Making it a native iOS/Android app later

The code is laid out to be wrapped with [Capacitor](https://capacitorjs.com):

- Everything device-specific lives in `src/platform.ts` (wake lock, fullscreen, orientation, copy/share, clock). Swap those for Capacitor plugins such as `@capacitor-community/keep-awake`, `@capacitor/screen-orientation`, `@capacitor/share` and a screen-brightness plugin. The rest of the app doesn't change.
- Storage goes through `src/core/store.ts`.
- `base: './'` in `vite.config.ts` makes the build load correctly inside the native web view.

```bash
npm i @capacitor/core @capacitor/cli @capacitor/ios @capacitor/android
npx cap init Lightwall com.example.lightwall --web-dir dist
npm run build && npx cap add ios && npx cap add android
```

What native adds over the web version: setting brightness to maximum automatically, a reliable screen-on lock (iPhone home-screen web apps had wake-lock bugs before iOS 18.4), true fullscreen on iPhone, and App Store / Play Store presence.

## Known limits of the web version

- **iPhone**: Safari can't put a web page in fullscreen. Add the app to the Home Screen and open it from there to get no browser bars.
- **iPhone**: the page can't lock rotation, so Lightwall rotates the drawing itself when the phone is held sideways with rotation lock on. If the text comes out upside down, tap **Flip**.
- Web pages can't set screen brightness. Remind people to turn it up.
- Group sync is only as good as the phones' clocks: usually within about 0.1 s, which is fine for Spell and Wave, and slightly visible in a fast Wall scroll.
