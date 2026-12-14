const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
  middot: '·',
  laquo: '«',
  raquo: '»',
  times: '×',
  divide: '÷',
  copy: '©',
  reg: '®',
  trade: '™',
  deg: '°',
  plusmn: '±',
  yen: '¥',
  euro: '€',
  bull: '•',
  prime: '′',
  Prime: '″',
};

export function decodeEntities(input) {
  return String(input).replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (whole, body) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? Number.parseInt(body.slice(2), 16) : Number.parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return whole;
      try {
        return String.fromCodePoint(code);
      } catch {
        return whole;
      }
    }
    const named = NAMED_ENTITIES[body];
    return named === undefined ? whole : named;
  });
}

/**
 * Turn a Zhihu rich-content HTML fragment into readable plain text.
 * Keeps paragraph breaks and heading marks, counts embedded images/videos,
 * drops scripts, styles, and the usual Zhihu UI noise.
 */
export function htmlToText(html) {
  if (!html) return { text: '', images: 0, videos: 0 };
  let body = String(html);
  let images = 0;
  let videos = 0;

  body = body.replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, '');
  body = body.replace(/<figure[^>]*>[\s\S]*?<\/figure>/gi, (block) => {
    const imgs = block.match(/<img\b[^>]*>/gi) || [];
    images += imgs.length;
    if (/data-draft-type="(video|zvideo)"|video/i.test(block)) videos += 1;
    return imgs.length ? `\n[图片 ×${imgs.length}]\n` : '\n';
  });
  body = body.replace(/<img\b[^>]*>/gi, () => {
    images += 1;
    return '\n[图片]\n';
  });
  body = body.replace(/<iframe\b[\s\S]*?<\/iframe>/gi, '\n[嵌入内容]\n');

  body = body.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, level, inner) => `\n${'#'.repeat(Math.min(6, Number(level)))} ${inner}\n`);
  body = body.replace(/<(blockquote)\b[^>]*>/gi, '\n> ');
  body = body.replace(/<li\b[^>]*>/gi, '\n- ');
  body = body.replace(/<\/li>/gi, '');
  body = body.replace(/<(br|hr)\s*\/?>/gi, '\n');
  body = body.replace(/<\/(p|div|section|article|tr|h[1-6]|blockquote|ul|ol|table)>/gi, '\n');
  body = body.replace(/<td\b[^>]*>/gi, ' | ');
  body = body.replace(/<[^>]+>/g, '');

  body = decodeEntities(body);
  body = body.replace(/\r\n?/g, '\n');
  body = body.replace(/[ \t\u00a0]+/g, ' ');
  body = body.replace(/ *\n */g, '\n');
  body = body.replace(/\n{3,}/g, '\n\n');
  body = body.replace(/^[\s\-|]+$/gm, '');
  return { text: body.trim(), images, videos };
}

/** Plain-text excerpt for teasers: collapse everything to one short line. */
export function shortExcerpt(html, max = 120) {
  const { text } = htmlToText(html);
  const one = text.replace(/\s+/g, ' ').trim();
  return one.length > max ? `${one.slice(0, max)}…` : one;
}
