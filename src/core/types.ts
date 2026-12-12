export type FontId = 'sans' | 'rounded' | 'serif' | 'mono';
export type Effect = 'none' | 'blink' | 'pulse' | 'rainbow' | 'flash';

export interface BannerStyle {
  fg: string;
  bg: string;
  font: FontId;
  /** Text height as a fraction of the screen height (0.3–0.95). */
  size: number;
  motion: 'scroll' | 'static';
  dir: 'left' | 'right';
  /** 1–10; see speedHps(). */
  speed: number;
  /** 0–1 neon glow strength. */
  glow: number;
  /** Draw as an LED dot-matrix sign. */
  led: boolean;
  /** LED rows from top to bottom (12–40). */
  ledRows: number;
  effect: Effect;
  /** How the phone is held. */
  orient: 'landscape' | 'portrait';
}

export interface Banner {
  id: string;
  text: string;
  style: BannerStyle;
  /** Saved signs only: when this sign last changed (ms since 1970), for syncing between devices. */
  updatedAt?: number;
}

/**
 * wall:  one message scrolls across every phone as if they were one screen
 * spell: each phone shows one letter
 * wave:  colour ripples down the line, or everyone flashes on the beat
 */
export type GroupMode = 'wall' | 'spell' | 'wave';

export interface GroupConfig {
  mode: GroupMode;
  text: string;
  /** Number of phones in the row. */
  n: number;
  style: BannerStyle;
  /** Wall: space between phones, in phone widths (0 = touching). */
  gap: number;
  /** Spell: show a heart for spaces. */
  heart: boolean;
  /** Spell: light the letters up one by one, then all together. */
  reveal: boolean;
  wave: 'ripple' | 'beat';
  bpm: number;
}
