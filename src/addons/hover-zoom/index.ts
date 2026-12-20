import type { SixpackAddon } from '../../core/addons/types';
import type { SettingsApi } from '../../core/settings';
import { deepActiveElement, isEditableElement } from '../../core/palette/focus';
import HOVER_ZOOM_CSS from './styles.css?inline';

const THUMB = 'article.thumbnail[data-id]';
const POST_LINK = /^\/posts\/(\d+)$/;
const VIDEO_EXT = new Set(['webm', 'mp4']);
const MARGIN = 50;
const EDGE = 10;
const LINK_DELAY = 150;

const AUDIO = 'hover-zoom.audio';

interface Post {
  width: number;
  height: number;
  ext: string;
  size: number;
  favorited: boolean;
  sample: string;
  preview: string;
  original: string;
}

interface RawPost {
  width: unknown;
  height: unknown;
  ext: string;
  size: unknown;
  favorited: boolean;
  sample?: string | null;
  file?: string | null;
  preview?: string | null;
}

interface ThumbnailJson {
  width: number;
  height: number;
  file_ext: string;
  size: number;
  is_favorited: boolean;
  sample_url: string | null;
  file_url: string | null;
  preview_url: string | null;
  preview_webp: string | null;
}

interface Hover {
  el: HTMLElement;
  id: number;
  thumb: boolean;
}

function toPost(raw: RawPost): Post | null {
  const width = Number(raw.width);
  const height = Number(raw.height);
  const sample = raw.sample || raw.file;
  if (!width || !height || !sample || raw.ext === 'swf') return null;
  return {
    width,
    height,
    ext: raw.ext,
    size: Number(raw.size) || 0,
    favorited: raw.favorited,
    sample,
    preview: raw.preview || '',
    original: raw.file || sample,
  };
}

function thumbPreview(el: HTMLElement): string {
  if (el.classList.contains('avatar')) return '';
  const data = el.dataset;
  // e621 renders the thumbnail as a picture with a webp source, so currentSrc
  // names the cached file rather than data-preview-url.
  const shown = el.querySelector('img')?.currentSrc;
  return shown || data.previewWebp || data.previewUrl || '';
}

function readThumb(el: HTMLElement): Post | null {
  const data = el.dataset;
  return toPost({
    width: data.width,
    height: data.height,
    ext: data.fileExt ?? '',
    size: data.size,
    favorited: data.isFavorited === 'true',
    sample: data.sampleUrl,
    file: data.fileUrl,
    preview: thumbPreview(el),
  });
}

async function fetchPost(id: number): Promise<Post | null> {
  const res = await fetch(`/posts/${id}.json?mode=thumbnail`, {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });
  if (res.status === 403 || res.status === 404) return null;
  if (!res.ok) throw new Error(`post ${id} answered ${res.status}`);
  const body = (await res.json()) as ThumbnailJson;
  return toPost({
    width: body.width,
    height: body.height,
    ext: body.file_ext,
    size: body.size,
    favorited: body.is_favorited,
    sample: body.sample_url,
    file: body.file_url,
    preview: body.preview_webp || body.preview_url,
  });
}

function hoverAt(target: HTMLElement | null): Hover | null {
  const thumb = target?.closest<HTMLElement>(THUMB);
  if (thumb) return { el: thumb, id: Number(thumb.dataset.id), thumb: true };
  const link = target?.closest<HTMLAnchorElement>('a[href]');
  if (!link || link.origin !== location.origin) return null;
  const id = Number(link.pathname.match(POST_LINK)?.[1]);
  const self = Number(location.pathname.match(POST_LINK)?.[1]);
  if (!id || id === self) return null;
  return { el: link, id, thumb: false };
}

function descRow(hover: Hover): HTMLElement {
  const row = hover.el.querySelector('.thm-desc')?.cloneNode(true);
  if (row instanceof HTMLElement) return row;
  const built = document.createElement('div');
  built.className = 'thm-desc';
  const metrics = document.createElement('span');
  metrics.className = 'thm-desc-a';
  built.appendChild(metrics);
  return built;
}

function formatSize(bytes: number): string {
  if (!bytes) return '';
  const mb = bytes / 1024 / 1024;
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}

function fit(thumb: Post): { width: number; height: number } {
  const ratio = thumb.height / thumb.width;
  let width = Math.min(thumb.width, window.innerWidth / 2 - MARGIN);
  let height = width * ratio;
  const tallest = window.innerHeight * 0.75;
  if (height > tallest) {
    height = tallest;
    width = height / ratio;
  }
  return { width: Math.round(width), height: Math.round(height) };
}

function mount(settings: SettingsApi): () => void {
  const style = document.createElement('style');
  style.textContent = HOVER_ZOOM_CSS;
  document.head.appendChild(style);

  const panel = document.createElement('div');
  panel.className = 'sp-hz';
  const image = document.createElement('img');
  const video = document.createElement('video');
  video.autoplay = true;
  video.loop = true;
  video.playsInline = true;
  const desc = document.createElement('article');
  // e621 styles .thm-desc and the data-is-favorited star under
  // article.thumbnail.
  desc.className = 'thumbnail';
  panel.append(image, video, desc);
  document.body.appendChild(panel);

  const fetched = new Map<number, Promise<Post | null>>();
  let hovered: Hover | null = null;
  let shown: { hover: Hover; post: Post } | null = null;
  let shift = false;
  let x = 0;
  let y = 0;
  let panelWidth = 0;
  let panelHeight = 0;
  let frame = 0;

  const align = (): void => {
    const left =
      x < window.innerWidth / 2 ? x + MARGIN : x - panelWidth - MARGIN;
    const top = Math.min(
      Math.max(y - panelHeight / 2, EDGE),
      Math.max(window.innerHeight - panelHeight - EDGE, EDGE),
    );
    panel.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  };

  const schedule = (): void => {
    if (frame || !shown) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      align();
    });
  };

  const onMove = (event: MouseEvent): void => {
    x = event.clientX;
    y = event.clientY;
    schedule();
  };

  const hide = (): void => {
    if (!shown) return;
    const link = shown.hover.el.querySelector<HTMLElement>('a.thm-link');
    if (link?.dataset.spHzText) {
      link.dataset.hoverText = link.dataset.spHzText;
      delete link.dataset.spHzText;
    }
    shown = null;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    panel.dataset.open = 'false';
    image.removeAttribute('src');
    video.removeAttribute('src');
    video.removeAttribute('poster');
    video.load();
    desc.textContent = '';
  };

  const load = (id: number): Promise<Post | null> => {
    let post = fetched.get(id);
    if (!post) {
      post = fetchPost(id).catch(() => {
        fetched.delete(id);
        return null;
      });
      fetched.set(id, post);
    }
    return post;
  };

  const show = (): void => {
    if (shown || !hovered) return;
    const hover = hovered;
    if (hover.thumb) {
      const post = readThumb(hover.el);
      if (post) present(hover, post);
      return;
    }
    const wanted = (): boolean => shift && !shown && hovered === hover;
    window.setTimeout(() => {
      if (!wanted()) return;
      void load(hover.id).then((post) => {
        if (post && wanted()) present(hover, post);
      });
    }, LINK_DELAY);
  };

  const present = (hover: Hover, thumb: Post): void => {
    shown = { hover, post: thumb };

    const link = hover.el.querySelector<HTMLElement>('a.thm-link');
    if (link?.dataset.hoverText) {
      link.dataset.spHzText = link.dataset.hoverText;
      delete link.dataset.hoverText;
    }

    const { width, height } = fit(thumb);
    const playing = VIDEO_EXT.has(thumb.ext);
    const media = playing ? video : image;
    const idle = playing ? image : video;
    idle.style.display = 'none';
    media.style.display = '';
    media.style.width = `${width}px`;
    media.style.height = `${height}px`;

    if (playing) {
      video.muted = !settings.get(AUDIO);
      video.poster = thumb.preview;
      video.src = thumb.original;
      // A modifier key press grants no user activation, so the browser refuses
      // unmuted playback.
      void video.play().catch(() => {
        video.muted = true;
        void video.play().catch(() => {});
      });
    } else {
      image.src = thumb.preview || thumb.sample;
      if (thumb.preview) {
        const upgrade = new Image();
        upgrade.addEventListener(
          'load',
          () => {
            if (shown?.post === thumb) image.src = thumb.sample;
          },
          { once: true },
        );
        upgrade.src = thumb.sample;
      }
    }

    const row = descRow(hover);
    const facts = [
      `${thumb.width} × ${thumb.height}`,
      formatSize(thumb.size),
    ].filter(Boolean);
    const metrics = row.querySelector('.thm-desc-a') ?? row;
    for (const fact of facts) {
      const span = document.createElement('span');
      span.className = 'thm-desc-m';
      span.textContent = fact;
      metrics.appendChild(span);
    }
    desc.appendChild(row);
    desc.dataset.isFavorited = String(thumb.favorited);
    desc.style.width = `${width}px`;

    panel.dataset.open = 'true';
    const rect = panel.getBoundingClientRect();
    panelWidth = rect.width;
    panelHeight = rect.height;
    align();
  };

  const onOver = (event: MouseEvent): void => {
    x = event.clientX;
    y = event.clientY;
    const next = hoverAt(event.target as HTMLElement | null);
    if (next?.el === hovered?.el) return;
    hovered = next;
    hide();
    if (shift) show();
  };

  const onLeave = (): void => {
    hovered = null;
    hide();
  };

  const onKey = (event: KeyboardEvent): void => {
    if (event.key !== 'Shift') return;
    const held = event.type === 'keydown';
    if (held && isEditableElement(deepActiveElement())) return;
    if (held === shift) return;
    shift = held;
    if (held) show();
    else hide();
  };

  const onLost = (): void => {
    shift = false;
    hide();
  };

  const onScroll = (): void => {
    hovered = null;
    hide();
  };

  document.addEventListener('mouseover', onOver);
  document.documentElement.addEventListener('mouseleave', onLeave);
  document.addEventListener('mousemove', onMove, { passive: true });
  document.addEventListener('keydown', onKey);
  document.addEventListener('keyup', onKey);
  window.addEventListener('blur', onLost);
  window.addEventListener('contextmenu', onLost);
  document.addEventListener('scroll', onScroll, {
    capture: true,
    passive: true,
  });

  return () => {
    hide();
    hovered = null;
    shift = false;
    document.removeEventListener('mouseover', onOver);
    document.documentElement.removeEventListener('mouseleave', onLeave);
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('keyup', onKey);
    document.removeEventListener('mousemove', onMove);
    window.removeEventListener('blur', onLost);
    window.removeEventListener('contextmenu', onLost);
    document.removeEventListener('scroll', onScroll, { capture: true });
    panel.remove();
    style.remove();
  };
}

export const hoverZoomAddon: SixpackAddon = {
  id: 'hover-zoom',
  name: 'Hover Zoom',
  description: 'Hold shift over a thumbnail or post link to see the full post.',
  settings: [
    {
      key: AUDIO,
      label: 'Audio',
      description: 'Play sound in zoomed videos',
      keywords: ['hover', 'zoom', 'audio', 'sound', 'video', 'mute'],
      default: false,
    },
  ],
  setup: (ctx) => {
    let disposed = false;
    let teardown: (() => void) | undefined;
    ctx.whenReady(() => {
      if (!disposed) teardown = mount(ctx.settings);
    });
    return () => {
      disposed = true;
      teardown?.();
    };
  },
};
