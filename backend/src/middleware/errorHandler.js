import net from 'node:net';

export function validateClipUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    const err = new Error('Invalid URL format');
    err.status = 400;
    throw err;
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    const err = new Error('Only http:// and https:// URLs are allowed');
    err.status = 400;
    throw err;
  }

  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    const err = new Error('Private or localhost URLs are blocked');
    err.status = 403;
    throw err;
  }

  if (net.isIP(host)) {
    const isPrivate =
      host.startsWith('10.') ||
      host.startsWith('127.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host === '::1';
    if (isPrivate) {
      const err = new Error('Private IP ranges are blocked');
      err.status = 403;
      throw err;
    }
  }

  return parsed;
}

export function errorHandler(err, _req, res, _next) {
  const status = err.status || 500;
  if (status >= 500) {
    console.error('[server-error]', err);
  }
  res.status(status).json({
    ok: false,
    error: err.message || 'Internal Server Error',
  });
}
