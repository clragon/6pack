import {
  GM_addElement,
  GM_xmlhttpRequest,
  unsafeWindow,
} from 'vite-plugin-monkey/dist/client';
import { readJson, writeJson } from '../storage';
import { log } from '../log';

const BASE_URL = __ADDON_BASE__;

const CACHE_PREFIX = 'sp.core.addons.code.';

function cacheKey(file: string): string {
  return CACHE_PREFIX + BASE_URL + file;
}

let evicted = false;
function evictOtherBases(): void {
  if (evicted) return;
  evicted = true;
  try {
    const keep = CACHE_PREFIX + BASE_URL;
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(CACHE_PREFIX) && !key.startsWith(keep)) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // Unavailable storage holds no cache, so there is nothing to drop.
  }
}

function fetchCode(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    GM_xmlhttpRequest({
      method: 'GET',
      url: BASE_URL + file,
      timeout: 15000,
      onload: (res) =>
        res.status >= 200 && res.status < 300
          ? resolve(res.responseText)
          : reject(new Error(`HTTP ${res.status}`)),
      onerror: () => reject(new Error('network error')),
      ontimeout: () => reject(new Error('timed out')),
    });
  });
}

type AddonBody = (
  page: typeof unsafeWindow,
  request: typeof GM_xmlhttpRequest,
) => void;

function runCode(code: string): void {
  let body: AddonBody;
  try {
    // A Function body resolves free names on the global object and not in the
    // userscript manager's grant closure, so the grants pass in as parameters.
    body = new Function('unsafeWindow', 'GM_xmlhttpRequest', code) as AddonBody;
  } catch (error) {
    if (error instanceof Error && error.name === 'EvalError') {
      injectCode(code);
      return;
    }
    throw error;
  }
  body(unsafeWindow, GM_xmlhttpRequest);
}

function injectCode(code: string): void {
  const key = `sixpack-addon-${crypto.randomUUID()}`;
  const page = unsafeWindow as unknown as Record<string, unknown>;
  let ran = false;
  let thrown: unknown;
  page[key] = (body: AddonBody) => {
    ran = true;
    try {
      body(unsafeWindow, GM_xmlhttpRequest);
    } catch (error) {
      thrown = error;
    }
  };
  let scriptError: string | undefined;
  const onError = (event: ErrorEvent) => {
    scriptError = event.message;
  };
  unsafeWindow.addEventListener('error', onError);
  try {
    GM_addElement('script', {
      textContent: `window[${JSON.stringify(key)}](function (unsafeWindow, GM_xmlhttpRequest) {\n${code}\n});`,
    }).remove();
  } finally {
    unsafeWindow.removeEventListener('error', onError);
    delete page[key];
  }
  if (thrown !== undefined) throw thrown;
  if (!ran) throw new Error(scriptError ?? 'blocked by the page');
}

export function loadAddon(
  id: string,
  file: string,
  registered: () => boolean,
  onFailure: (reason: string) => void,
): void {
  const run = (code: string) => {
    runCode(code);
    if (!registered()) throw new Error('did not register');
  };
  evictOtherBases();
  const cached = import.meta.env.DEV
    ? null
    : readJson<string | null>(cacheKey(file), null);
  if (cached) {
    try {
      run(cached);
    } catch (error) {
      const reason = describe(error);
      log.error(`addon ${id} cached run failed: ${reason}`);
      onFailure(reason);
    }
    void revalidate(file);
    return;
  }
  void fetchCode(file)
    .then((code) => {
      writeJson(cacheKey(file), code);
      run(code);
    })
    .catch((error: unknown) => {
      const reason = describe(error);
      log.error(`addon ${id} failed to load: ${reason}`);
      onFailure(reason);
    });
}

async function revalidate(file: string): Promise<void> {
  try {
    writeJson(cacheKey(file), await fetchCode(file));
  } catch {
    // Offline or a failing server keeps the cached copy that already ran.
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
