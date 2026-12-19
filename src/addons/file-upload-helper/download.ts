import { GM_xmlhttpRequest } from 'vite-plugin-monkey/dist/client';
import type { GmResponseEvent } from 'vite-plugin-monkey/dist/client';

import { readBlob } from './bluesky';

// GM_xmlhttpRequest reaches only hosts granted by @connect, so this list
// matches connect in manifest.json and vite.config.ts.
const ALLOWED_HOSTS = [
  'twimg.com',
  'pximg.net',
  'furaffinity.net',
  'facdn.net',
  'wixmp.com',
  'derpicdn.net',
  'metapix.net',
  'discordapp.com',
  'discordapp.net',
  'imgur.com',
  'sofurryfiles.com',
  'weasyl.com',
  'bsky.app',
  'bsky.social',
  'host.bsky.network',
  '8443bac20f1f475b04c034a0d98c7ed9.r2.cloudflarestorage.com',
  'plc.directory',
  'e621.net',
  'e926.net',
];

export function downloadHost(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

export function isDownloadable(url: string): boolean {
  if (readBlob(url)) return true;
  const host = downloadHost(url);
  if (!host) return false;
  return ALLOWED_HOSTS.some(
    (base) => host === base || host.endsWith(`.${base}`),
  );
}

const FILE_PATH = /\.(png|apng|jpe?g|gif|webp|webm|mp4)$/i;
// pbs.twimg.com names the file type in a format query parameter instead of an
// extension.
const FILE_FORMAT = /^(png|jpe?g|gif|webp)$/i;

export function looksLikeFile(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (FILE_PATH.test(parsed.pathname)) return true;
    if (readBlob(url)) return true;
    const format = parsed.searchParams.get('format');
    return format != null && FILE_FORMAT.test(format);
  } catch {
    return false;
  }
}

function contentType(blob: Blob, headers: string): string {
  if (blob.type) return blob.type;
  return (
    headers.match(/content-type:\s*([^\s;]+)/i)?.[1] ??
    'application/octet-stream'
  );
}

function urlBase(url: string): string {
  let base = 'upload';
  try {
    const parsed = new URL(url);
    const last = parsed.pathname.split('/').filter(Boolean).pop();
    if (last) base = decodeURIComponent(last);
    const format = parsed.searchParams.get('format');
    if (format && !base.includes('.')) base = `${base}.${format}`;
  } catch {
    // The default name stands, since e621 reads the extension from the bytes.
  }
  return base;
}

function withExtension(base: string, type: string): string {
  if (base.includes('.')) return base;
  const ext = type.split('/')[1]?.split('+')[0];
  return ext ? `${base}.${ext}` : base;
}

async function failure(res: GmResponseEvent<'blob'>): Promise<Error> {
  const fallback = `HTTP ${res.status}`;
  try {
    const body: unknown = JSON.parse(await res.response.text());
    const { message, error } = body as { message?: unknown; error?: unknown };
    const reason = typeof message === 'string' ? message : error;
    return new Error(typeof reason === 'string' ? reason : fallback);
  } catch {
    return new Error(fallback);
  }
}

const IDLE_TIMEOUT = 30000;

export function downloadFile(url: string, base?: string): Promise<File> {
  return new Promise((resolve, reject) => {
    let idle: number | undefined;
    let request: { abort(): void } | undefined;
    const arm = () => {
      window.clearTimeout(idle);
      idle = window.setTimeout(() => {
        request?.abort();
        reject(new Error('timed out'));
      }, IDLE_TIMEOUT);
    };
    const settle = () => window.clearTimeout(idle);
    request = GM_xmlhttpRequest<'blob'>({
      method: 'GET',
      url,
      responseType: 'blob',
      onprogress: arm,
      onload: (res) => {
        settle();
        if (res.status < 200 || res.status >= 300) {
          void failure(res).then(reject);
          return;
        }
        const blob = res.response;
        const type = contentType(blob, res.responseHeaders);
        const name = base ?? urlBase(res.finalUrl || url);
        resolve(new File([blob], withExtension(name, type), { type }));
      },
      onerror: () => {
        settle();
        reject(new Error('network error'));
      },
    });
    arm();
  });
}
