import type { BlueskyBlob } from './bluesky';
import { blobUrl, findServer, isBlueskyServer, readBlob } from './bluesky';
import { downloadFile, downloadHost, isDownloadable } from './download';
import {
  addSource,
  clearDirectUrl,
  readDirectUrl,
  setUploadFile,
} from './upload';
import { notifyError, progress } from '../../site/toast';

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function downloadBlob(blob: BlueskyBlob): Promise<File> {
  try {
    return await downloadFile(blob.url, blob.cid);
  } catch (error) {
    const server = await findServer(blob.did);
    if (!server || isBlueskyServer(server)) throw error;
    if (server.origin === new URL(blob.url).origin) throw error;
    return downloadFile(blobUrl(server.href, blob.did, blob.cid), blob.cid);
  }
}

export async function convertDirectUrl(): Promise<void> {
  const url = readDirectUrl();
  if (!url) {
    notifyError('No image URL to fix');
    return;
  }
  if (!isDownloadable(url)) {
    notifyError(`Can't download from ${downloadHost(url) ?? 'that host'}`);
    return;
  }

  const status = progress('Downloading image...');
  let file: File;
  try {
    const blob = readBlob(url);
    file = blob ? await downloadBlob(blob) : await downloadFile(url);
  } catch (error) {
    status.finish(`Download failed: ${message(error)}`);
    return;
  }

  await addSource(url);
  clearDirectUrl();
  if (!(await setUploadFile(file))) {
    status.finish('Could not attach the downloaded file');
    return;
  }
  status.finish(`Replaced link with file ${file.name}`);
}
