import { describe, expect, it } from 'vitest';
import { detectLang, fromPhrasebook } from '../src/core/translate';
import { PHRASES } from '../src/data/content';
import { handleTranslate, overLimit } from '../server/translate';

describe('language detection', () => {
  it('reads the script', () => {
    expect(detectLang('사랑해 ♥')).toBe('ko');
    expect(detectLang('こっち見て')).toBe('ja');
    expect(detectLang('愛してる')).toBe('ja');
    expect(detectLang('LOOK HERE')).toBe('en');
    expect(detectLang('♥ ♥')).toBeNull();
  });
});

describe('phrasebook (offline)', () => {
  it('switches between all three languages', () => {
    expect(fromPhrasebook('사랑해', 'en')).toBe('I LOVE YOU');
    expect(fromPhrasebook('I LOVE YOU', 'ja')).toBe('愛してる');
    expect(fromPhrasebook('こっち見て', 'ko')).toBe('여기 봐줘');
  });
  it('ignores case and spacing, and keeps hearts around the phrase', () => {
    expect(fromPhrasebook('  i love   you ', 'ko')).toBe('사랑해');
    expect(fromPhrasebook('사랑해 ♥', 'en')).toBe('I LOVE YOU ♥');
    expect(fromPhrasebook('♥ 최고야! ♥', 'ja')).toBe('♥ 最高! ♥');
  });
  it('returns null for anything else', () => {
    expect(fromPhrasebook('JUNGKOOK LOOK HERE', 'ko')).toBeNull();
    expect(fromPhrasebook('♥♥', 'ko')).toBeNull();
  });
  it('has every phrase in every language, and no duplicates', () => {
    for (const p of PHRASES) for (const v of Object.values(p)) expect(v.trim()).not.toBe('');
    const all = PHRASES.flatMap((p) => Object.values(p).map((v) => v.toUpperCase()));
    expect(new Set(all).size).toBe(all.length);
  });
});

/** A stand-in for the Anthropic client: no network, no cost. */
const fakeClient = (reply: object, stop = 'end_turn') => {
  const calls: any[] = [];
  const client = {
    beta: {
      messages: {
        parse: async (params: any) => {
          calls.push(params);
          return { stop_reason: stop, parsed_output: stop === 'refusal' ? null : reply };
        },
      },
    },
  } as any;
  return { client, calls };
};
const post = (body: unknown, ip = '1.1.1.' + Math.random()) =>
  new Request('http://x/api/translate', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify(body),
  });

describe('translate endpoint', () => {
  it('returns all three languages', async () => {
    const { client, calls } = fakeClient({ en: 'JUNGKOOK LOOK HERE', ko: '정국 여기 봐줘', ja: 'ジョングク こっち見て' });
    const res = await handleTranslate(post({ text: 'JUNGKOOK LOOK HERE' }), {}, client);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ en: 'JUNGKOOK LOOK HERE', ko: '정국 여기 봐줘', ja: 'ジョングク こっち見て' });
    expect(calls[0].model).toBe('claude-opus-5-5');
    expect(calls[0].messages[0].content).toBe('JUNGKOOK LOOK HERE');
    expect(calls[0].fallbacks).toBe('default');
  });
  it('uses TRANSLATE_MODEL when set', async () => {
    const { client, calls } = fakeClient({ en: 'A', ko: 'B', ja: 'C' });
    await handleTranslate(post({ text: 'hi' }), { TRANSLATE_MODEL: 'claude-haiku-5-5' }, client);
    expect(calls[0].model).toBe('claude-haiku-5-5');
  });
  it('rejects bad input before calling Claude', async () => {
    const { client, calls } = fakeClient({});
    expect((await handleTranslate(post({ text: '' }), {}, client)).status).toBe(400);
    expect((await handleTranslate(post({ text: 'x'.repeat(121) }), {}, client)).status).toBe(400);
    expect((await handleTranslate(new Request('http://x', { method: 'GET' }), {}, client)).status).toBe(405);
    expect(calls.length).toBe(0);
  });
  it('says so when no API key is configured', async () => {
    expect((await handleTranslate(post({ text: 'hi' }), {})).status).toBe(503);
  });
  it('handles a refusal', async () => {
    const { client } = fakeClient({}, 'refusal');
    expect((await handleTranslate(post({ text: 'hi' }), {}, client)).status).toBe(422);
  });
  it('blocks other websites when ALLOWED_ORIGIN is set', async () => {
    const { client } = fakeClient({ en: 'A', ko: 'B', ja: 'C' });
    const req = new Request('http://x/api/translate', {
      method: 'POST', headers: { origin: 'https://evil.example' }, body: JSON.stringify({ text: 'hi' }),
    });
    expect((await handleTranslate(req, { ALLOWED_ORIGIN: 'https://idoled.app' }, client)).status).toBe(403);
  });
  it('rate-limits one client', () => {
    const t = Date.now();
    const results = Array.from({ length: 20 }, () => overLimit('9.9.9.9', t));
    expect(results.filter((x) => !x).length).toBe(15);
  });
});
