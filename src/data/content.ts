export type Lang = 'en' | 'ko' | 'ja';

/**
 * Fan phrases in all three languages, written the way fans actually write
 * them: casual Korean (반말), Japanese uchiwa style, ALL CAPS English.
 * These switch language instantly and offline. Korean is listed first in
 * the app because it's what idols read fastest.
 */
export const PHRASES: Record<Lang, string>[] = [
  { ko: '사랑해', en: 'I LOVE YOU', ja: '愛してる' },
  { ko: '보고 싶었어', en: 'I MISSED YOU', ja: '会いたかった' },
  { ko: '여기 봐줘', en: 'LOOK HERE', ja: 'こっち見て' },
  { ko: '손하트 해줘', en: 'FINGER HEART PLS', ja: '指ハートして' },
  { ko: '윙크 해줘', en: 'WINK PLS', ja: 'ウインクして' },
  { ko: '손 흔들어줘', en: 'WAVE AT ME', ja: '手を振って' },
  { ko: '이름 불러줘', en: 'SAY MY NAME', ja: '名前呼んで' },
  { ko: '꽃길만 걷자', en: 'ONLY FLOWER PATHS AHEAD', ja: '花道だけ歩こう' },
  { ko: '우리 오래 보자', en: "LET'S STAY TOGETHER LONG", ja: 'ずっと一緒にいようね' },
  { ko: '수고했어', en: 'YOU DID GREAT', ja: 'お疲れさま' },
  { ko: '최고야', en: "YOU'RE THE BEST", ja: '最高' },
  { ko: '고마워', en: 'THANK YOU', ja: 'ありがとう' },
  { ko: '영원히 함께', en: 'TOGETHER FOREVER', ja: 'ずっと一緒' },
];

export const TEXT_SWATCHES = ['#ffffff', '#ff3d8b', '#ffd400', '#39ff88', '#3dd6ff', '#b07cff', '#ff6a3d'];
export const BG_SWATCHES = ['#000000', '#12002a', '#001a33', '#2a0010', '#ffffff', '#ff3d8b', '#ffd400'];
