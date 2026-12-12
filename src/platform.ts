/**
 * Everything that differs between "web page" and "native app" lives here.
 * When the app is wrapped with Capacitor, swap these for native plugins
 * (keep-awake, screen-orientation, brightness, share) and nothing else
 * in the app has to change.
 */

let wakeLock: WakeLockSentinel | null = null;
let wantAwake = false;

type FsEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
type FsDoc = Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
type Orient = ScreenOrientation & { lock?: (o: string) => Promise<void> };

export const platform = {
  isIOS:
    /iP(hone|ad|od)/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),

  isInstalled:
    matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true,

  /** Keep the screen from dimming or locking while a sign is up. */
  async keepAwake(on: boolean): Promise<boolean> {
    wantAwake = on;
    if (!on) {
      await wakeLock?.release().catch(() => {});
      wakeLock = null;
      return true;
    }
    try {
      wakeLock = (await navigator.wakeLock?.request('screen')) ?? null;
    } catch {
      wakeLock = null;
    }
    return !!wakeLock;
  },

  async fullscreen(el: HTMLElement) {
    const e = el as FsEl;
    try {
      if (e.requestFullscreen) await e.requestFullscreen({ navigationUI: 'hide' });
      else await e.webkitRequestFullscreen?.();
    } catch {
      /* iPhone Safari has no fullscreen for pages: Add to Home Screen instead */
    }
  },

  async exitFullscreen() {
    const d = document as FsDoc;
    try {
      if (d.fullscreenElement) await d.exitFullscreen();
      else if (d.webkitFullscreenElement) d.webkitExitFullscreen?.();
    } catch {
      /* ignore */
    }
  },

  /** Works on Android while fullscreen; iPhone ignores it (we rotate the drawing instead). */
  async lockOrientation(o: 'landscape' | 'portrait') {
    try {
      await (screen.orientation as Orient | undefined)?.lock?.(o);
    } catch {
      /* not supported here */
    }
  },

  unlockOrientation() {
    try {
      screen.orientation?.unlock?.();
    } catch {
      /* ignore */
    }
  },

  async copy(text: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  },

  async share(url: string, text: string): Promise<'shared' | 'copied' | 'failed'> {
    if (navigator.share) {
      try {
        await navigator.share({ url, text, title: 'Lightwall group sign' });
        return 'shared';
      } catch (e) {
        if ((e as DOMException)?.name === 'AbortError') return 'failed';
      }
    }
    return (await platform.copy(url)) ? 'copied' : 'failed';
  },
};

document.addEventListener('visibilitychange', () => {
  // The browser drops the wake lock whenever the page is hidden.
  if (wantAwake && document.visibilityState === 'visible') platform.keepAwake(true);
});

/**
 * Shared time for group signs: the phone's own clock, which phones keep
 * within a fraction of a second of each other. `nudgeMs` lets someone
 * correct a phone that is visibly ahead of or behind the others.
 */
export class Clock {
  nudgeMs = 0;
  private base = Date.now() - performance.now();
  private checked = 0;

  now(): number {
    const p = performance.now();
    if (p - this.checked > 3000) {
      // Follow the system clock if it gets corrected, but keep motion smooth otherwise.
      this.checked = p;
      const b = Date.now() - p;
      if (Math.abs(b - this.base) > 40) this.base = b;
    }
    return this.base + p + this.nudgeMs;
  }
}
