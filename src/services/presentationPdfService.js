// src/services/presentationPdfService.js
// Servicio autenticado de presentaciones PDF (Firebase Storage Zero-Trust + caché LRU privada por usuario).
// Usa exclusivamente getBytes() autenticado; prohibidos enlaces públicos compartibles o CDNs externos.

import localforage from 'localforage';
import { ref, getBytes, getMetadata } from 'firebase/storage';
import { auth, storage } from '../config/firebase.js';

export const PDF_CACHE_STORE_NAME = 'dm_presentations_pdf_cache_v1';
export const MAX_CACHED_PDFS = 5;
export const MAX_CACHE_BYTES = 110 * 1024 * 1024;
export const VALID_PRESENTATION_STORAGE_PATH_REGEX =
  /^presentations\/(?:sp_(?:[1-9]|1[0-6]|a2_[1-4])|g_(?:horen|lesen|schreiben|sprechen))\.pdf$/;

let defaultPdfCacheStore = null;

function getDefaultPdfCacheStore() {
  if (!defaultPdfCacheStore) {
    defaultPdfCacheStore = localforage.createInstance({
      name: 'DeutschMeisterDB',
      storeName: PDF_CACHE_STORE_NAME,
    });
  }
  return defaultPdfCacheStore;
}

export function isValidPresentationStoragePath(storagePath) {
  return (
    typeof storagePath === 'string' &&
    VALID_PRESENTATION_STORAGE_PATH_REGEX.test(storagePath.trim())
  );
}

export function buildPresentationCacheKey(uid, storagePath) {
  return `${String(uid || '').trim()}::${String(storagePath || '').trim()}`;
}

/**
 * Selecciona las claves menos recientes (LRU) a podar para mantener la caché dentro de los límites.
 */
export function computeLruEvictions(
  entries,
  { maxEntries = MAX_CACHED_PDFS, maxBytes = MAX_CACHE_BYTES, protectedKey = null } = {}
) {
  if (!Array.isArray(entries) || entries.length === 0) return [];

  let totalCount = entries.length;
  let totalBytes = entries.reduce((sum, e) => sum + Math.max(0, Number(e?.byteLength || 0)), 0);

  if (totalCount <= maxEntries && totalBytes <= maxBytes) {
    return [];
  }

  const candidates = entries
    .filter((e) => e?.key && e.key !== protectedKey)
    .slice()
    .sort((a, b) => Number(a.lastAccessedAt || 0) - Number(b.lastAccessedAt || 0));

  const evictKeys = [];
  for (const item of candidates) {
    if (totalCount <= maxEntries && totalBytes <= maxBytes) break;
    evictKeys.push(item.key);
    totalCount -= 1;
    totalBytes -= Math.max(0, Number(item.byteLength || 0));
  }
  return evictKeys;
}

function createTypedPdfError(code, message, cause = null) {
  const err = new Error(message);
  err.code = code;
  if (cause) err.cause = cause;
  return err;
}

/**
 * Normaliza errores de Firebase Storage / red en códigos limpios para la UI.
 */
export function mapStoragePdfError(err) {
  if (err?.name === 'AbortError' || err?.code === 'storage/canceled' || err?.code === 'aborted') {
    return createTypedPdfError('aborted', 'Carga de presentación cancelada.', err);
  }
  const code = String(err?.code || '').toLowerCase();
  if (code === 'storage/object-not-found') {
    return createTypedPdfError(
      'not-found',
      'Presentación en preparación. Estará disponible próximamente.',
      err
    );
  }
  if (code === 'storage/unauthorized' || code === 'storage/unauthenticated' || code === 'permission-denied') {
    return createTypedPdfError(
      'permission-denied',
      'Tu cuenta no tiene permiso para abrir esta presentación privada.',
      err
    );
  }
  if (code === 'unauthenticated' || code === 'invalid-path') {
    return createTypedPdfError(code, err?.message || 'Sesión o ruta no válida.', err);
  }
  return createTypedPdfError(
    'network',
    'No se pudo descargar la presentación PDF. Comprueba tu conexión e inténtalo de nuevo.',
    err
  );
}

function cloneToFreshUint8Array(data) {
  if (data instanceof Uint8Array) {
    return new Uint8Array(data.slice().buffer);
  }
  if (data instanceof ArrayBuffer) {
    return new Uint8Array(data.slice(0));
  }
  if (ArrayBuffer.isView(data)) {
    const viewCopy = new Uint8Array(data.byteLength);
    viewCopy.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    return viewCopy;
  }
  return new Uint8Array(0);
}

function toArrayBuffer(uint8) {
  return uint8.buffer.slice(uint8.byteOffset, uint8.byteOffset + uint8.byteLength);
}

function extractVersionToken(meta) {
  if (!meta || typeof meta !== 'object') return null;
  const raw = meta.generation ?? meta.updated ?? '';
  const trimmed = String(raw).trim();
  return trimmed || null;
}

/**
 * Crea una instancia del servicio PDF (parametrizable para pruebas deterministas en Node).
 */
export function createPresentationPdfService({
  getStorageInstance = () => storage,
  getAuthInstance = () => auth,
  refFn = ref,
  getBytesFn = getBytes,
  getMetadataFn = getMetadata,
  isOnlineFn = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false),
  metadataTimeoutMs = 2500,
  getCacheStore = getDefaultPdfCacheStore,
  maxEntries = MAX_CACHED_PDFS,
  maxBytes = MAX_CACHE_BYTES,
} = {}) {
  const fetchRemoteVersionToken = async (fileRef, currentUser) => {
    if (!fileRef || typeof getMetadataFn !== 'function') return null;
    try {
      if (typeof isOnlineFn === 'function' && !isOnlineFn()) {
        return null;
      }
    } catch {
      return null;
    }

    const runWithTimeout = async () => {
      let timer = null;
      try {
        const timeoutPromise = new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('metadata-timeout')), metadataTimeoutMs);
        });
        return await Promise.race([getMetadataFn(fileRef), timeoutPromise]);
      } finally {
        if (timer !== null) clearTimeout(timer);
      }
    };

    try {
      const meta = await runWithTimeout();
      return extractVersionToken(meta);
    } catch (err) {
      if (err?.code === 'storage/unauthorized' && typeof currentUser?.getIdToken === 'function') {
        try {
          await currentUser.getIdToken(true);
          const retryMeta = await runWithTimeout();
          return extractVersionToken(retryMeta);
        } catch {
          return null;
        }
      }
      return null;
    }
  };

  const downloadBytesWithRetry = async (fileRef, currentUser, signal) => {
    try {
      return await getBytesFn(fileRef);
    } catch (err) {
      if (err?.code === 'storage/unauthorized' && typeof currentUser?.getIdToken === 'function') {
        try {
          await currentUser.getIdToken(true);
          if (signal?.aborted) {
            throw createTypedPdfError('aborted', 'Carga de presentación cancelada.');
          }
          return await getBytesFn(fileRef);
        } catch (retryErr) {
          throw mapStoragePdfError(retryErr);
        }
      }
      throw mapStoragePdfError(err);
    }
  };

  const pruneCache = async (store, protectedKey) => {
    try {
      const keys = await store.keys();
      if (!Array.isArray(keys) || keys.length === 0) return;

      const entries = [];
      for (const k of keys) {
        try {
          const item = await store.getItem(k);
          if (!item || !item.bytes) {
            await store.removeItem(k).catch(() => {});
            continue;
          }
          const byteLength = Number(
            item.byteLength || item.bytes.byteLength || item.bytes.length || 0
          );
          entries.push({
            key: k,
            byteLength,
            lastAccessedAt: Number(item.lastAccessedAt || item.cachedAt || 0),
          });
        } catch {
          // Ignorar entrada corrupta individual
        }
      }

      const toEvict = computeLruEvictions(entries, {
        maxEntries,
        maxBytes,
        protectedKey,
      });

      if (toEvict.length > 0) {
        await Promise.all(toEvict.map((k) => store.removeItem(k).catch(() => {})));
      }
    } catch {
      // Ignorar fallos de mantenimiento LRU para no romper la visualización
    }
  };

  const fetchAuthenticatedPresentationPdf = async ({
    storagePath,
    uid = null,
    forceRefresh = false,
    signal = null,
  } = {}) => {
    const cleanPath = typeof storagePath === 'string' ? storagePath.trim() : '';
    if (!isValidPresentationStoragePath(cleanPath)) {
      throw createTypedPdfError('invalid-path', 'Ruta de presentación no permitida.');
    }
    if (signal?.aborted) {
      throw createTypedPdfError('aborted', 'Carga de presentación cancelada.');
    }

    const authInstance = getAuthInstance();
    const currentUser = authInstance?.currentUser || null;
    if (!currentUser || currentUser.isAnonymous) {
      throw createTypedPdfError(
        'unauthenticated',
        'Inicia sesión con una cuenta aprobada para abrir esta presentación.'
      );
    }

    const resolvedUid = uid ? String(uid).trim() : String(currentUser.uid || '').trim();
    if (!resolvedUid || (currentUser.uid && resolvedUid !== currentUser.uid)) {
      throw createTypedPdfError(
        'unauthenticated',
        'Tu sesión cambió. Inicia sesión nuevamente para ver esta presentación.'
      );
    }

    const cacheStore = getCacheStore();
    const cacheKey = buildPresentationCacheKey(resolvedUid, cleanPath);
    const storageInstance = getStorageInstance();
    const fileRef = storageInstance ? refFn(storageInstance, cleanPath) : null;

    if (!forceRefresh && cacheStore) {
      try {
        const cached = await cacheStore.getItem(cacheKey);
        if (cached && cached.uid === resolvedUid && cached.bytes) {
          const freshBytes = cloneToFreshUint8Array(cached.bytes);
          if (freshBytes.byteLength > 0) {
            const remoteVersion = fileRef
              ? await fetchRemoteVersionToken(fileRef, currentUser)
              : null;

            if (signal?.aborted) {
              throw createTypedPdfError('aborted', 'Carga de presentación cancelada.');
            }

            const cachedVersion = cached.versionToken || cached.generation || cached.updated || null;
            const hasNewRemoteVersion =
              Boolean(remoteVersion) && remoteVersion !== cachedVersion;

            if (hasNewRemoteVersion && fileRef) {
              try {
                const rawUpdated = await downloadBytesWithRetry(fileRef, currentUser, signal);
                if (signal?.aborted) {
                  throw createTypedPdfError('aborted', 'Carga de presentación cancelada.');
                }
                const updatedBytes = cloneToFreshUint8Array(rawUpdated);
                if (updatedBytes.byteLength > 0) {
                  const now = Date.now();
                  try {
                    const recordBuffer = toArrayBuffer(cloneToFreshUint8Array(updatedBytes));
                    await cacheStore.setItem(cacheKey, {
                      uid: resolvedUid,
                      storagePath: cleanPath,
                      bytes: recordBuffer,
                      byteLength: recordBuffer.byteLength,
                      versionToken: remoteVersion,
                      cachedAt: now,
                      lastAccessedAt: now,
                    });
                    await pruneCache(cacheStore, cacheKey);
                  } catch {
                    // Tolerar QuotaExceededError al actualizar copia local
                  }
                  return {
                    data: updatedBytes,
                    fromCache: false,
                    autoUpdated: true,
                    byteLength: updatedBytes.byteLength,
                    cachedAt: now,
                  };
                }
              } catch (updateErr) {
                if (updateErr?.code === 'aborted') throw updateErr;
                // Fallback silencioso a la copia local válida si la actualización falla por red
              }
            }

            const touched = {
              ...cached,
              lastAccessedAt: Date.now(),
            };
            await cacheStore.setItem(cacheKey, touched).catch(() => {});
            return {
              data: freshBytes,
              fromCache: true,
              autoUpdated: false,
              byteLength: freshBytes.byteLength,
              cachedAt: Number(cached.cachedAt || touched.lastAccessedAt),
            };
          }
        }
      } catch (cacheErr) {
        if (cacheErr?.code === 'aborted') throw cacheErr;
        // Si falla lectura local, continuar con descarga autenticada
      }
    }

    if (signal?.aborted) {
      throw createTypedPdfError('aborted', 'Carga de presentación cancelada.');
    }

    if (!storageInstance || !fileRef) {
      throw createTypedPdfError(
        'network',
        'Servicio de almacenamiento no disponible en este momento.'
      );
    }

    const rawDownloaded = await downloadBytesWithRetry(fileRef, currentUser, signal);

    if (signal?.aborted) {
      throw createTypedPdfError('aborted', 'Carga de presentación cancelada.');
    }

    const remoteVersion = await fetchRemoteVersionToken(fileRef, currentUser);
    if (signal?.aborted) {
      throw createTypedPdfError('aborted', 'Carga de presentación cancelada.');
    }

    const callerBytes = cloneToFreshUint8Array(rawDownloaded);
    const now = Date.now();

    if (cacheStore && callerBytes.byteLength > 0) {
      try {
        const recordBuffer = toArrayBuffer(cloneToFreshUint8Array(callerBytes));
        await cacheStore.setItem(cacheKey, {
          uid: resolvedUid,
          storagePath: cleanPath,
          bytes: recordBuffer,
          byteLength: recordBuffer.byteLength,
          versionToken: remoteVersion,
          cachedAt: now,
          lastAccessedAt: now,
        });
        await pruneCache(cacheStore, cacheKey);
      } catch {
        // Tolerar QuotaExceededError o restricciones de navegador privado sin romper la UI
      }
    }

    return {
      data: callerBytes,
      fromCache: false,
      autoUpdated: false,
      byteLength: callerBytes.byteLength,
      cachedAt: now,
    };
  };

  const clearPresentationPdfCache = async () => {
    try {
      const store = getCacheStore();
      if (store && typeof store.clear === 'function') {
        await store.clear();
      }
    } catch {
      // Ignorar errores de limpieza en IndexedDB
    }
  };

  return {
    fetchAuthenticatedPresentationPdf,
    clearPresentationPdfCache,
  };
}

export const { fetchAuthenticatedPresentationPdf, clearPresentationPdfCache } =
  createPresentationPdfService();
