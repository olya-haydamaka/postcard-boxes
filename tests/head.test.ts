import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LANGS } from '../apps/web/src/i18n/index.ts';
import { uk } from '../apps/web/src/i18n/uk.ts';

/** What search results and link previews show (as in postcard-fronts): read from the page itself, no script runs. */
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url));
const html = read('apps/web/index.html').toString('utf8');
const head = html.slice(0, html.indexOf('</head>'));

const meta = (attr: 'name' | 'property', key: string): string[] => [...head.matchAll(new RegExp(`<meta\\s+${attr}="${key}"\\s+content="([^"]*)"`, 'g'))].map((m) => m[1]!);
const one = (attr: 'name' | 'property', key: string): string => {
  const all = meta(attr, key);
  expect(all, key).toHaveLength(1);
  return all[0]!;
};

/** Language → Open Graph locale code, as haydamaka.com writes them. */
const OG_LOCALE: Record<string, string> = { uk: 'uk_UA', en: 'en_US' };

describe('index.html head: search results and link previews', () => {
  it('is in Ukrainian, the default language, and titled like the page', () => {
    expect(html).toMatch(/<html lang="uk">/);
    expect(head).toContain(`<title>${uk.title} · ${uk.subtitle}</title>`);
    expect(one('property', 'og:title')).toBe(uk.title);
    const description = one('name', 'description');
    expect(description).toMatch(/[\u{400}-\u{4ff}]/u);
    expect(one('property', 'og:description')).toBe(description);
  });

  it('canonical, og:url and og:image sit on the domain the Worker serves', () => {
    const host = /"pattern":\s*"([^"]+)"/.exec(read('wrangler.jsonc').toString('utf8'))?.[1];
    expect(host).toBeTruthy();
    const origin = `https://${host}/`;
    expect(head).toContain(`<link rel="canonical" href="${origin}" />`);
    expect(one('property', 'og:url')).toBe(origin);
    expect(one('property', 'og:image')).toBe(`${origin}og.png`);
    expect(one('name', 'twitter:card')).toBe('summary_large_image');
  });

  it('the preview image exists at the size the head states', () => {
    const png = read('apps/web/public/og.png');
    expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');
    // IHDR: width and height are the first two big-endian words after the 16-byte signature and chunk header
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([Number(one('property', 'og:image:width')), Number(one('property', 'og:image:height'))]);
    expect(one('property', 'og:image:alt')).not.toBe('');
  });

  it('names every language of the app as an Open Graph locale, Ukrainian first', () => {
    expect(one('property', 'og:locale')).toBe('uk_UA');
    const codes = Object.keys(LANGS);
    expect(codes.every((c) => c in OG_LOCALE), 'a new language needs its og:locale').toBe(true);
    expect(meta('property', 'og:locale:alternate')).toEqual(codes.filter((c) => c !== 'uk').map((c) => OG_LOCALE[c]));
  });

  it("names the organisation's site as postcard-fronts does", () => {
    expect(one('property', 'og:site_name')).toBe('Оля Гайдамака');
  });
});
