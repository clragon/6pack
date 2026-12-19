import { GM_xmlhttpRequest } from 'vite-plugin-monkey/dist/client';

export interface BlueskyBlob {
  did: string;
  cid: string;
  url: string;
}

interface DidDocument {
  service?: { id?: unknown; serviceEndpoint?: unknown }[];
}

const ENTRYWAY = 'https://bsky.social';
const BLOB_PATH = /^\/xrpc\/com\.atproto\.sync\.getblob\/?$/i;
const CDN_PATH =
  /^\/img\/feed_(?:thumbnail|fullsize)\/plain\/([^/@]+)\/([^/@]+)(?:@[a-z0-9]+)?$/;
const VIDEO_PATH =
  /^\/watch\/([^/]+)\/([^/]+)\/(?:playlist\.m3u8|\d+p\/video\.m3u8)$/;

export function blobUrl(server: string, did: string, cid: string): string {
  const url = new URL('/xrpc/com.atproto.sync.getBlob', server);
  url.searchParams.set('did', did);
  url.searchParams.set('cid', cid);
  return url.href;
}

function fromPath(match: RegExpMatchArray | null): BlueskyBlob | null {
  if (!match) return null;
  const did = decodeURIComponent(match[1]);
  const cid = decodeURIComponent(match[2]);
  return { did, cid, url: blobUrl(ENTRYWAY, did, cid) };
}

export function readBlob(link: string): BlueskyBlob | null {
  try {
    const url = new URL(link);
    if (BLOB_PATH.test(url.pathname)) {
      const did = url.searchParams.get('did');
      const cid = url.searchParams.get('cid');
      return did && cid ? { did, cid, url: link } : null;
    }
    if (url.hostname === 'cdn.bsky.app') {
      return fromPath(url.pathname.match(CDN_PATH));
    }
    if (url.hostname === 'video.bsky.app') {
      return fromPath(url.pathname.match(VIDEO_PATH));
    }
    return null;
  } catch {
    return null;
  }
}

export function isBlueskyServer(url: URL): boolean {
  return (
    url.hostname === 'bsky.social' || url.hostname.endsWith('.bsky.network')
  );
}

function isLocalAddress(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname.startsWith('[') ||
    /^[\d.]+$/.test(hostname)
  );
}

function serverOf(doc: DidDocument | null): URL | null {
  const pds = doc?.service?.find(
    (entry) =>
      typeof entry.id === 'string' && entry.id.endsWith('#atproto_pds'),
  );
  if (typeof pds?.serviceEndpoint !== 'string') return null;
  try {
    const url = new URL(pds.serviceEndpoint);
    if (url.protocol !== 'https:' || isLocalAddress(url.hostname)) return null;
    return url;
  } catch {
    return null;
  }
}

export function findServer(did: string): Promise<URL | null> {
  if (!did.startsWith('did:plc:')) return Promise.resolve(null);
  return new Promise((resolve) => {
    GM_xmlhttpRequest<'json'>({
      method: 'GET',
      url: `https://plc.directory/${did}`,
      responseType: 'json',
      timeout: 10000,
      onload: (res) =>
        resolve(
          res.status === 200 ? serverOf(res.response as DidDocument) : null,
        ),
      onerror: () => resolve(null),
      ontimeout: () => resolve(null),
    });
  });
}
