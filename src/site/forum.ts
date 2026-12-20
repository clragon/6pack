async function fetchForumPostUrl(id: number): Promise<string | null> {
  try {
    const res = await fetch(`/forum_posts/${id}`, {
      credentials: 'same-origin',
      headers: { Accept: 'text/html' },
    });
    if (!res.ok) return null;
    const html = await res.text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const link = doc.querySelector<HTMLAnchorElement>(
      `a[href$="#forum_post_${id}"]`,
    );
    const href = link?.getAttribute('href');
    if (href) return href;
    // ForumPostsController#show redirects an original post to its topic page.
    const url = new URL(res.url, window.location.origin);
    if (url.pathname.startsWith('/forum_topics/')) {
      return `${url.pathname}${url.search}#forum_post_${id}`;
    }
    return null;
  } catch {
    return null;
  }
}

const pending = new Map<number, Promise<string | null>>();
const resolved = new Map<number, string>();

export function resolveForumPostUrl(id: number): Promise<string | null> {
  const done = resolved.get(id);
  if (done !== undefined) return Promise.resolve(done);
  const inFlight = pending.get(id);
  if (inFlight) return inFlight;
  const promise = fetchForumPostUrl(id).then((url) => {
    if (url) resolved.set(id, url);
    pending.delete(id);
    return url;
  });
  pending.set(id, promise);
  return promise;
}

export function cachedForumPostUrl(id: number): string | undefined {
  return resolved.get(id);
}

export interface QuotedUser {
  id: number;
  name: string;
}

const QUOTE_HEADER = /\[quote\]"([^"]*)":\/users\/(\d+) said:/g;

export function lastQuotedUser(text: string): QuotedUser | null {
  const matches = [...text.matchAll(QUOTE_HEADER)];
  const last = matches.at(-1);
  return last ? { id: Number(last[2]), name: last[1] } : null;
}

export function forumAuthorName(userId: number): string | null {
  return (
    document
      .querySelector(
        `article.forum-post[data-creator-id="${userId}"] .author-name a`,
      )
      ?.textContent?.trim() || null
  );
}

export function currentTopicId(): number | null {
  const id =
    document.querySelector<HTMLElement>('#c-forum-topics #a-show')?.dataset
      .topicId ??
    document.querySelector<HTMLInputElement>(
      "input[name='forum_post[topic_id]']",
    )?.value;
  return id && /^\d+$/.test(id) ? Number(id) : null;
}

function prettyName(name: string): string {
  return name.replace(/([^_])_+(?=[^_])/g, '$1 ');
}

async function fetchTopicCreator(id: number): Promise<string | null> {
  try {
    const res = await fetch(`/forum_topics/${id}.json`, {
      credentials: 'same-origin',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { creator_name?: unknown };
    return typeof data.creator_name === 'string'
      ? prettyName(data.creator_name)
      : null;
  } catch {
    return null;
  }
}

const creators = new Map<number, Promise<string | null>>();
const creatorNames = new Map<number, string>();

export function resolveTopicCreator(id: number): Promise<string | null> {
  const inFlight = creators.get(id);
  if (inFlight) return inFlight;
  const promise = fetchTopicCreator(id).then((name) => {
    if (name) creatorNames.set(id, name);
    else creators.delete(id);
    return name;
  });
  creators.set(id, promise);
  return promise;
}

export function cachedTopicCreator(id: number): string | undefined {
  return creatorNames.get(id);
}
