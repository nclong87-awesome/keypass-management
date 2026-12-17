const DB_NAME = 'keypass_vault_db';
const DB_VERSION = 1;
const STORE_NAME = 'keys';
const KEY_RECORD_ID = 'rsa_private_key';

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this browser context.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error || new Error('Failed to open vault key database.'));
  });
}

/**
 * Loads the persisted non-extractable RSA CryptoKey from IndexedDB, if present.
 */
export async function loadPersistedPrivateKey(): Promise<CryptoKey | null> {
  try {
    const db = await openVaultDb();
    try {
      return await new Promise<CryptoKey | null>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(KEY_RECORD_ID);

        req.onsuccess = () => {
          const result = req.result;
          if (typeof CryptoKey !== 'undefined' && result instanceof CryptoKey) {
            resolve(result);
          } else {
            resolve(null);
          }
        };
        req.onerror = () =>
          reject(req.error || new Error('Failed to read persisted vault key.'));
      });
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

/**
 * Persists a non-extractable WebCrypto CryptoKey in IndexedDB via structured clone.
 * Raw PEM text and passphrases are never stored.
 */
export async function savePersistedPrivateKey(key: CryptoKey): Promise<void> {
  const db = await openVaultDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(key, KEY_RECORD_ID);

      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error || new Error('Failed to persist vault key.'));
      tx.onabort = () =>
        reject(tx.error || new Error('Vault key persistence transaction aborted.'));
    });
  } finally {
    db.close();
  }
}

/**
 * Removes the persisted RSA CryptoKey from IndexedDB (called when locking the vault).
 */
export async function clearPersistedPrivateKey(): Promise<void> {
  try {
    const db = await openVaultDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.delete(KEY_RECORD_ID);

        tx.oncomplete = () => resolve();
        tx.onerror = () =>
          reject(tx.error || new Error('Failed to clear persisted vault key.'));
        tx.onabort = () =>
          reject(tx.error || new Error('Clear vault key transaction aborted.'));
      });
    } finally {
      db.close();
    }
  } catch {
    // Ignore storage cleanup errors
  }
}
