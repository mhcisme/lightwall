/**
 * Group colour starters. `official: true` only where the group's agency has
 * published the colours (TWICE, SEVENTEEN). The rest are common fan choices
 * approximated by eye: check and correct them before relying on them.
 */
export interface Theme {
  group: string;
  fandom: string;
  fg: string;
  bg: string;
  official: boolean;
}

export const THEMES: Theme[] = [
  { group: 'BTS', fandom: 'ARMY', fg: '#b57edc', bg: '#0f0618', official: false },
  { group: 'BLACKPINK', fandom: 'BLINK', fg: '#f7a7c0', bg: '#000000', official: false },
  { group: 'TWICE', fandom: 'ONCE', fg: '#ff5fa2', bg: '#2a160c', official: true },
  { group: 'SEVENTEEN', fandom: 'CARAT', fg: '#f7cac9', bg: '#1c2640', official: true },
  { group: 'Stray Kids', fandom: 'STAY', fg: '#ff2a2a', bg: '#000000', official: false },
  { group: 'ATEEZ', fandom: 'ATINY', fg: '#ff8a1f', bg: '#000000', official: false },
  { group: 'TXT', fandom: 'MOA', fg: '#7fd3ff', bg: '#04121f', official: false },
  { group: 'ENHYPEN', fandom: 'ENGENE', fg: '#ff9a3c', bg: '#0b0b0b', official: false },
  { group: 'NCT', fandom: 'NCTzen', fg: '#dfd3b6', bg: '#0d1a12', official: false },
  { group: 'aespa', fandom: 'MY', fg: '#c9b6ff', bg: '#05030f', official: false },
  { group: 'IVE', fandom: 'DIVE', fg: '#ff3355', bg: '#0b0306', official: false },
  { group: 'LE SSERAFIM', fandom: 'FEARNOT', fg: '#e9e4ff', bg: '#101018', official: false },
];

/** Things fans hold up. Korean first: it's what idols read fastest. */
export const PHRASES: { text: string; meaning: string }[] = [
  { text: '사랑해', meaning: 'I love you' },
  { text: '보고 싶었어', meaning: 'I missed you' },
  { text: '여기 봐줘', meaning: 'Look here' },
  { text: '손하트 해줘', meaning: 'Finger heart please' },
  { text: '윙크 해줘', meaning: 'Wink please' },
  { text: '이름 불러줘', meaning: 'Say my name' },
  { text: '꽃길만 걷자', meaning: 'Only flower roads ahead' },
  { text: '우리 오래 보자', meaning: "Let's stay together long" },
  { text: '수고했어', meaning: 'You worked so hard' },
  { text: '최고야', meaning: "You're the best" },
  { text: '고마워', meaning: 'Thank you' },
  { text: '영원히 함께', meaning: 'Together forever' },
  { text: 'LOOK HERE ♥', meaning: '' },
  { text: 'FINGER HEART PLS', meaning: '' },
  { text: 'SARANGHAE', meaning: '' },
  { text: '♥ ♥ ♥', meaning: '' },
];

export const TEXT_SWATCHES = ['#ffffff', '#ff3d8b', '#ffd400', '#39ff88', '#3dd6ff', '#b07cff', '#ff6a3d'];
export const BG_SWATCHES = ['#000000', '#12002a', '#001a33', '#2a0010', '#ffffff', '#ff3d8b', '#ffd400'];
