import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import * as cheerio from 'cheerio';
import TurndownService from 'turndown';

const PLATFORM_RULES = [
  { match: 'mp.weixin.qq.com', name: 'WeChat', level: 'medium', referer: 'https://mp.weixin.qq.com/' },
  { match: 'zhihu.com', name: 'Zhihu', level: 'medium', referer: 'https://www.zhihu.com/' },
  { match: 'xiaohongshu.com', name: 'Xiaohongshu', level: 'low', referer: 'https://www.xiaohongshu.com/' },
  { match: 'sspai.com', name: 'Sspai', level: 'high', referer: 'https://sspai.com/' },
  { match: 'juejin.cn', name: 'Juejin', level: 'high', referer: 'https://juejin.cn/' },
  { match: 'bilibili.com/read', name: 'Bilibili', level: 'medium', referer: 'https://www.bilibili.com/' },
  { match: 'medium.com', name: 'Medium', level: 'medium', referer: 'https://medium.com/' },
  { match: 'substack.com', name: 'Substack', level: 'high', referer: 'https://substack.com/' },
  { match: 'github.com', name: 'GitHub', level: 'high', referer: 'https://github.com/' },
];

export function detectPlatform(url) {
  const lower = url.toLowerCase();
  const rule = PLATFORM_RULES.find((r) => lower.includes(r.match));
  return rule || { name: 'Web', level: 'high', referer: new URL(url).origin + '/' };
}

function guessExt(contentType, url) {
  if (contentType?.includes('png')) return '.png';
  if (contentType?.includes('webp')) return '.webp';
  if (contentType?.includes('gif')) return '.gif';
  const urlExt = path.extname(new URL(url).pathname).toLowerCase();
  if (['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(urlExt)) return urlExt;
  return '.jpg';
}

async function downloadImage(imgUrl, referer, imagesDir) {
  const res = await fetch(imgUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; InkwellKB/1.0)',
      Referer: referer,
    },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.startsWith('image/')) throw new Error('Not an image');
  const buf = Buffer.from(await res.arrayBuffer());
  const hash = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);
  const ext = guessExt(contentType, imgUrl);
  const fileName = `${hash}${ext}`;
  await fs.writeFile(path.join(imagesDir, fileName), buf);
  return `/media/${fileName}`;
}

export async function clipArticle(parsedUrl, imagesDir) {
  const urlStr = parsedUrl.toString();
  const platform = detectPlatform(urlStr);

  const response = await fetch(urlStr, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      Referer: platform.referer,
    },
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    const err = new Error(`Target site responded with HTTP ${response.status}`);
    err.status = 502;
    throw err;
  }

  const html = await response.text();
  const $ = cheerio.load(html);

  // Strip noisy boilerplate
  $('script, style, noscript, iframe, nav, footer, header, .ad, .advertisement').remove();

  const title =
    $('#activity-name').text().trim() ||
    $('meta[property="og:title"]').attr('content')?.trim() ||
    $('h1').first().text().trim() ||
    $('title').text().trim() ||
    parsedUrl.hostname;

  const author =
    $('#js_name').text().trim() ||
    $('meta[name="author"]').attr('content')?.trim() ||
    parsedUrl.hostname;

  const container =
    $('#js_content').length ? $('#js_content') :
    $('article').length ? $('article').first() :
    $('main').length ? $('main').first() :
    $('body');

  // Localize images (handles WeChat data-src lazy loading + Referer hotlink protection)
  const localImages = [];
  const imgEls = container.find('img').toArray().slice(0, 12);

  for (const el of imgEls) {
    const rawSrc = $(el).attr('data-src') || $(el).attr('data-original') || $(el).attr('src');
    if (!rawSrc || rawSrc.startsWith('data:')) continue;
    let absUrl;
    try {
      absUrl = new URL(rawSrc, urlStr).toString();
    } catch {
      continue;
    }
    try {
      const localPath = await downloadImage(absUrl, platform.referer, imagesDir);
      $(el).attr('src', localPath);
      $(el).removeAttr('data-src');
      localImages.push(localPath);
    } catch (e) {
      console.warn(`[clipper] image skipped (${absUrl}):`, e.message);
    }
  }

  const td = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced' });
  const content = td.turndown(container.html() || '').trim();
  const excerpt = content.replace(/!\[[^\]]*\]\([^)]+\)/g, '').replace(/[#>*_`\-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);

  const wordCount = content.replace(/\s+/g, '').length;
  const readTime = `${Math.max(1, Math.round(wordCount / 350))} min`;

  return {
    id: `a_${Date.now()}`,
    title,
    author,
    domain: parsedUrl.hostname.replace(/^www\./, ''),
    platform: platform.name,
    compatLevel: platform.level,
    url: urlStr,
    savedAt: new Date().toISOString().slice(0, 10),
    readTime,
    starred: false,
    unread: true,
    coverImage: localImages[0] || '',
    images: localImages,
    excerpt,
    content,
    tags: [platform.name],
    highlights: [],
    isLocalImages: localImages.length > 0,
  };
}
