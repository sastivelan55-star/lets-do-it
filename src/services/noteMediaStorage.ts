import { openDB, type IDBPDatabase } from 'idb';
import type { NoteAttachmentMeta } from '../types';

const MEDIA_DB_NAME = 'orbit-note-media';
const MEDIA_DB_VERSION = 1;
const BLOB_STORE = 'blobs';
const THUMB_STORE = 'thumbnails';
const MAX_LOCAL_BLOB_BYTES = 50 * 1024 * 1024;
const MAX_STORED_THUMBNAILS = 200;

interface StoredMediaBlobRecord {
  key: string;
  blob: Blob;
  name: string;
  mimeType: string;
  size: number;
  userId?: string;
  createdAt: number;
}

interface StoredThumbnailRecord {
  key: string;
  blob: Blob;
  revision: string;
  userId?: string;
  width?: number;
  height?: number;
  pageCount?: number;
  slideCount?: number;
  sheetCount?: number;
  durationSec?: number;
  createdAt: number;
}

let dbPromise: Promise<IDBPDatabase> | null = null;
const activeObjectUrls = new Set<string>();

function getMediaDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(MEDIA_DB_NAME, MEDIA_DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(BLOB_STORE)) {
          db.createObjectStore(BLOB_STORE, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(THUMB_STORE)) {
          db.createObjectStore(THUMB_STORE, { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

export function createManagedObjectUrl(blob: Blob): string {
  const url = URL.createObjectURL(blob);
  activeObjectUrls.add(url);
  return url;
}

export function revokeManagedObjectUrl(url?: string): void {
  if (!url || !url.startsWith('blob:')) return;
  activeObjectUrls.delete(url);
  try {
    URL.revokeObjectURL(url);
  } catch {
    // Ignore revoke failure
  }
}

export function revokeAllManagedObjectUrls(): void {
  for (const url of activeObjectUrls) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  }
  activeObjectUrls.clear();
}

export async function storeLocalAttachmentBlob(
  file: Blob,
  meta: { name: string; mimeType?: string; userId?: string; key?: string }
): Promise<{ localKey: string; size: number; mimeType: string }> {
  if (file.size <= 0 || file.size > MAX_LOCAL_BLOB_BYTES) {
    throw new Error('Attachment exceeds the 50 MB local storage limit or is empty.');
  }
  const localKey = meta.key || `nm_${crypto.randomUUID()}`;
  const mimeType = meta.mimeType || file.type || 'application/octet-stream';
  const db = await getMediaDb();
  const record: StoredMediaBlobRecord = {
    key: localKey,
    blob: file,
    name: meta.name,
    mimeType,
    size: file.size,
    userId: meta.userId,
    createdAt: Date.now(),
  };
  await db.put(BLOB_STORE, record);
  return { localKey, size: file.size, mimeType };
}

export async function getLocalAttachmentBlob(localKey?: string): Promise<Blob | null> {
  if (!localKey || typeof indexedDB === 'undefined') return null;
  try {
    const db = await getMediaDb();
    const record = (await db.get(BLOB_STORE, localKey)) as StoredMediaBlobRecord | undefined;
    return record?.blob ?? null;
  } catch {
    return null;
  }
}

export async function deleteLocalAttachmentBlob(localKey?: string): Promise<void> {
  if (!localKey || typeof indexedDB === 'undefined') return;
  try {
    const db = await getMediaDb();
    await db.delete(BLOB_STORE, localKey);
  } catch {
    // ignore cleanup failure
  }
}

export async function getCachedThumbnailRecord(
  cacheKey: string,
  expectedRevision: string
): Promise<StoredThumbnailRecord | null> {
  if (!cacheKey || typeof indexedDB === 'undefined') return null;
  try {
    const db = await getMediaDb();
    const record = (await db.get(THUMB_STORE, cacheKey)) as StoredThumbnailRecord | undefined;
    if (!record || record.revision !== expectedRevision) return null;
    return record;
  } catch {
    return null;
  }
}

export async function saveCachedThumbnailRecord(record: StoredThumbnailRecord): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await getMediaDb();
    const allKeys = await db.getAllKeys(THUMB_STORE);
    if (allKeys.length >= MAX_STORED_THUMBNAILS) {
      const oldestKey = allKeys[0];
      if (oldestKey !== undefined) {
        await db.delete(THUMB_STORE, oldestKey);
      }
    }
    await db.put(THUMB_STORE, record);
  } catch {
    // ignore thumbnail persistence errors
  }
}

export async function clearAllNoteMediaStorage(): Promise<void> {
  revokeAllManagedObjectUrls();
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await getMediaDb();
    await db.clear(BLOB_STORE);
    await db.clear(THUMB_STORE);
  } catch {
    // ignore clear failure
  }
}

/**
 * Safely deletes local-only orphaned blob if an attachment is removed from a note,
 * while strictly leaving shared Vault files (`vaultId` / `filePath`) untouched.
 */
export async function cleanupDetachedNoteAttachment(att: NoteAttachmentMeta): Promise<void> {
  if (att.source === 'vault' || att.vaultId || att.filePath) {
    return;
  }
  if (att.localKey) {
    await deleteLocalAttachmentBlob(att.localKey);
  }
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = createManagedObjectUrl(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName || 'attachment';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => revokeManagedObjectUrl(url), 60_000);
}
