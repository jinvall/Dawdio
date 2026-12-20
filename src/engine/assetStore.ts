import { AudioAssetMeta, uid } from './types';

const DB_NAME = 'cadence_daw_assets_v1';
const STORE_NAME = 'audio_blobs';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function computeChecksum(bytes: Uint8Array): string {
  // Fast FNV-1a 32-bit checksum for asset deduplication & corruption check
  let hash = 0x811c9dc5;
  const stride = Math.max(1, Math.floor(bytes.length / 4096));
  for (let i = 0; i < bytes.length; i += stride) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function extractPeaks(buffer: AudioBuffer, bucketCount = 120): number[] {
  const data = buffer.getChannelData(0);
  const blockSize = Math.max(1, Math.floor(data.length / bucketCount));
  const peaks: number[] = [];
  for (let i = 0; i < bucketCount; i++) {
    const start = i * blockSize;
    const end = Math.min(data.length, start + blockSize);
    let max = 0;
    for (let j = start; j < end; j++) {
      const v = Math.abs(data[j]);
      if (v > max) max = v;
    }
    peaks.push(Number(Math.min(1, max).toFixed(3)));
  }
  return peaks;
}

export async function storeAssetBlob(assetId: string, blob: Blob): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(blob, assetId);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function loadAssetBlob(assetId: string): Promise<Blob | null> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(assetId);
      req.onsuccess = () => {
        db.close();
        resolve(req.result instanceof Blob ? req.result : null);
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  } catch {
    return null;
  }
}

export async function deleteAssetBlob(assetId: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(assetId);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // Non-fatal cleanup error
  }
}

export async function ingestAudioBlob(
  blob: Blob,
  name: string,
  source: 'imported' | 'recorded',
  audioCtx: AudioContext,
): Promise<{ meta: AudioAssetMeta; buffer: AudioBuffer }> {
  const arrayBuffer = await blob.arrayBuffer();
  const checksum = computeChecksum(new Uint8Array(arrayBuffer));
  const decoded = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
  const id = uid('asset');
  await storeAssetBlob(id, blob);

  const meta: AudioAssetMeta = {
    id,
    name,
    mimeType: blob.type || 'audio/wav',
    durationSec: decoded.duration,
    sampleRate: decoded.sampleRate,
    channels: decoded.numberOfChannels,
    sizeBytes: blob.size,
    checksum,
    source,
    createdAt: new Date().toISOString(),
    peaks: extractPeaks(decoded, 128),
  };

  return { meta, buffer: decoded };
}
