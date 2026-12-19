// Browser persistence: the whole app state is gzip-compressed and kept in IndexedDB.
// IndexedDB has a far larger quota than localStorage (hundreds of MB instead of ~5 MB),
// and compression typically shrinks journal text 3-5x, so large exports never hit the limit.

const DB_NAME = 'yearlens';
const STORE = 'state';
const KEY = 'current';

/** @returns {Promise<IDBDatabase>} */
function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Run one request in its own transaction and resolve with its result. */
async function run(mode, action) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const request = action(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

const pipe = (blob, transform) => new Response(blob.stream().pipeThrough(transform));

/** @param {object} value any JSON-serialisable state */
export async function writeState(value) {
  const compressed = await pipe(new Blob([JSON.stringify(value)]), new CompressionStream('gzip')).blob();
  await run('readwrite', (store) => store.put(compressed, KEY));
}

/** @returns {Promise<object | null>} the saved state, or null when nothing is stored */
export async function readState() {
  const blob = await run('readonly', (store) => store.get(KEY));
  return blob ? JSON.parse(await pipe(blob, new DecompressionStream('gzip')).text()) : null;
}

/** Delete the saved session. */
export const clearState = () => run('readwrite', (store) => store.delete(KEY));
