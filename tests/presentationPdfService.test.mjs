import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_CACHED_PDFS,
  MAX_CACHE_BYTES,
  buildPresentationCacheKey,
  computeLruEvictions,
  createPresentationPdfService,
  isValidPresentationStoragePath,
  mapStoragePdfError,
} from '../src/services/presentationPdfService.js';

function createMemoryStore() {
  const map = new Map();
  let throwQuota = false;
  return {
    map,
    setQuotaExceeded(val) {
      throwQuota = Boolean(val);
    },
    async getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    async setItem(k, v) {
      if (throwQuota) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      map.set(k, v);
      return v;
    },
    async removeItem(k) {
      map.delete(k);
    },
    async keys() {
      return Array.from(map.keys());
    },
    async clear() {
      map.clear();
    },
  };
}

function makeFakePdfBytes(label = 'PDF', extraSize = 0) {
  const header = new TextEncoder().encode(`%PDF-1.7 ${label}`);
  if (extraSize <= 0) return header.buffer;
  const buf = new Uint8Array(header.length + extraSize);
  buf.set(header, 0);
  return buf.buffer;
}

test('isValidPresentationStoragePath accepts all 24 official PDF paths (20 Study Plan + 4 Goethe) and rejects invalid paths', () => {
  for (let i = 1; i <= 16; i += 1) {
    assert.equal(isValidPresentationStoragePath(`presentations/sp_${i}.pdf`), true);
  }
  for (let i = 1; i <= 4; i += 1) {
    assert.equal(isValidPresentationStoragePath(`presentations/sp_a2_${i}.pdf`), true);
  }
  for (const gid of ['g_horen', 'g_lesen', 'g_schreiben', 'g_sprechen']) {
    assert.equal(isValidPresentationStoragePath(`presentations/${gid}.pdf`), true);
  }

  for (const bad of [
    '',
    null,
    'presentations/sp_0.pdf',
    'presentations/sp_17.pdf',
    'presentations/sp_a2_5.pdf',
    'presentations/g_extra.pdf',
    'presentations/g_horen.png',
    'presentations/../sp_1.pdf',
    'other/sp_1.pdf',
    'https://drive.google.com/file/d/abc',
  ]) {
    assert.equal(isValidPresentationStoragePath(bad), false, `Expected invalid path: ${bad}`);
  }
});

test('fetchAuthenticatedPresentationPdf enforces auth, caches per uid with isolated ArrayBuffer copies, and purges cleanly', async () => {
  const store = createMemoryStore();
  let activeUser = null;
  let getBytesCalls = 0;

  const service = createPresentationPdfService({
    getStorageInstance: () => ({ bucket: 'mock-bucket' }),
    getAuthInstance: () => ({ currentUser: activeUser }),
    refFn: (_storage, p) => ({ fullPath: p }),
    getBytesFn: async (refObj) => {
      getBytesCalls += 1;
      return makeFakePdfBytes(refObj.fullPath);
    },
    getCacheStore: () => store,
  });

  // 1. Unauthenticated and anonymous rejected
  await assert.rejects(
    () => service.fetchAuthenticatedPresentationPdf({ storagePath: 'presentations/sp_1.pdf' }),
    (err) => err.code === 'unauthenticated'
  );
  activeUser = { uid: 'anon_1', isAnonymous: true };
  await assert.rejects(
    () => service.fetchAuthenticatedPresentationPdf({ storagePath: 'presentations/sp_1.pdf' }),
    (err) => err.code === 'unauthenticated'
  );

  // 2. Approved user downloads via getBytes and caches cleanly
  activeUser = { uid: 'user_A', isAnonymous: false, getIdToken: async () => 'tokA' };
  const first = await service.fetchAuthenticatedPresentationPdf({
    storagePath: 'presentations/sp_1.pdf',
    uid: 'user_A',
  });
  assert.equal(first.fromCache, false);
  assert.equal(getBytesCalls, 1);
  assert.ok(first.data instanceof Uint8Array);
  assert.ok(new TextDecoder().decode(first.data).startsWith('%PDF-1.7 presentations/sp_1.pdf'));

  // Mutating caller's copy must NOT corrupt IndexedDB cache
  first.data[0] = 0;

  // 3. Second read serves from cache without calling getBytes again
  const second = await service.fetchAuthenticatedPresentationPdf({
    storagePath: 'presentations/sp_1.pdf',
    uid: 'user_A',
  });
  assert.equal(second.fromCache, true);
  assert.equal(getBytesCalls, 1);
  assert.ok(new TextDecoder().decode(second.data).startsWith('%PDF-1.7 presentations/sp_1.pdf'));

  // 4. Different user (user_B) cannot hit user_A's cache entry
  activeUser = { uid: 'user_B', isAnonymous: false, getIdToken: async () => 'tokB' };
  const third = await service.fetchAuthenticatedPresentationPdf({
    storagePath: 'presentations/sp_1.pdf',
    uid: 'user_B',
  });
  assert.equal(third.fromCache, false);
  assert.equal(getBytesCalls, 2);

  // 5. Cache purge wipes all user entries
  assert.equal(store.map.size, 2);
  await service.clearPresentationPdfCache();
  assert.equal(store.map.size, 0);
});

test('fetchAuthenticatedPresentationPdf retries getIdToken(true) once on storage/unauthorized and maps storage errors', async () => {
  const store = createMemoryStore();
  let tokenRefreshes = 0;
  let attempt = 0;
  let shouldAlwaysDeny = false;

  const service = createPresentationPdfService({
    getStorageInstance: () => ({ bucket: 'mock-bucket' }),
    getAuthInstance: () => ({
      currentUser: {
        uid: 'user_retry',
        isAnonymous: false,
        getIdToken: async (force) => {
          if (force) tokenRefreshes += 1;
          return 'fresh-token';
        },
      },
    }),
    refFn: (_storage, p) => ({ fullPath: p }),
    getBytesFn: async (refObj) => {
      if (refObj.fullPath === 'presentations/sp_16.pdf') {
        const notFound = new Error('Object not found');
        notFound.code = 'storage/object-not-found';
        throw notFound;
      }
      attempt += 1;
      if (attempt === 1 || shouldAlwaysDeny) {
        const unauth = new Error('Unauthorized');
        unauth.code = 'storage/unauthorized';
        throw unauth;
      }
      return makeFakePdfBytes('recovered');
    },
    getCacheStore: () => store,
  });

  // Recovers on single token refresh retry
  const res = await service.fetchAuthenticatedPresentationPdf({
    storagePath: 'presentations/sp_2.pdf',
  });
  assert.equal(tokenRefreshes, 1);
  assert.equal(attempt, 2);
  assert.equal(res.fromCache, false);

  // Fails cleanly after single retry when still unauthorized (never infinite loop)
  shouldAlwaysDeny = true;
  await assert.rejects(
    () =>
      service.fetchAuthenticatedPresentationPdf({
        storagePath: 'presentations/sp_3.pdf',
        forceRefresh: true,
      }),
    (err) => err.code === 'permission-denied'
  );
  assert.equal(tokenRefreshes, 2);

  // Maps storage/object-not-found to friendly Spanish message
  await assert.rejects(
    () => service.fetchAuthenticatedPresentationPdf({ storagePath: 'presentations/sp_16.pdf' }),
    (err) => err.code === 'not-found' && /en preparación/i.test(err.message)
  );

  assert.equal(mapStoragePdfError({ name: 'AbortError' }).code, 'aborted');
  assert.equal(mapStoragePdfError({ message: 'offline' }).code, 'network');
});

test('computeLruEvictions and cache write tolerate limits (5 PDFs / 110 MB) and QuotaExceededError', async () => {
  // Verify pure LRU math
  const evictions = computeLruEvictions(
    [
      { key: 'u::1', byteLength: 10, lastAccessedAt: 100 },
      { key: 'u::2', byteLength: 10, lastAccessedAt: 50 },
      { key: 'u::3', byteLength: 10, lastAccessedAt: 200 },
    ],
    { maxEntries: 2, maxBytes: 1000, protectedKey: 'u::2' }
  );
  assert.deepEqual(evictions, ['u::1']);

  assert.equal(MAX_CACHED_PDFS, 5);
  assert.equal(MAX_CACHE_BYTES, 110 * 1024 * 1024);

  const store = createMemoryStore();
  let counter = 0;
  const service = createPresentationPdfService({
    getStorageInstance: () => ({ bucket: 'mock-bucket' }),
    getAuthInstance: () => ({
      currentUser: { uid: 'u1', isAnonymous: false, getIdToken: async () => 't' },
    }),
    refFn: (_storage, p) => ({ fullPath: p }),
    getBytesFn: async () => makeFakePdfBytes(`p${++counter}`),
    getCacheStore: () => store,
    maxEntries: 2,
    maxBytes: 1024 * 1024,
  });

  await service.fetchAuthenticatedPresentationPdf({ storagePath: 'presentations/sp_1.pdf' });
  await new Promise((r) => setTimeout(r, 5));
  await service.fetchAuthenticatedPresentationPdf({ storagePath: 'presentations/sp_2.pdf' });
  await new Promise((r) => setTimeout(r, 5));
  await service.fetchAuthenticatedPresentationPdf({ storagePath: 'presentations/sp_3.pdf' });

  assert.equal(store.map.size, 2);
  assert.equal(store.map.has(buildPresentationCacheKey('u1', 'presentations/sp_1.pdf')), false);
  assert.equal(store.map.has(buildPresentationCacheKey('u1', 'presentations/sp_2.pdf')), true);
  assert.equal(store.map.has(buildPresentationCacheKey('u1', 'presentations/sp_3.pdf')), true);

  // QuotaExceededError must NOT fail returning the downloaded PDF bytes
  store.setQuotaExceeded(true);
  const res = await service.fetchAuthenticatedPresentationPdf({
    storagePath: 'presentations/sp_4.pdf',
  });
  assert.equal(res.fromCache, false);
  assert.ok(res.byteLength > 0);
});

test('silent auto-update refreshes cached PDF when remote generation changes and stays silent otherwise', async () => {
  const store = createMemoryStore();
  let currentRemoteGen = 'gen-1';
  let getBytesCalls = 0;
  let getMetadataCalls = 0;

  const service = createPresentationPdfService({
    getStorageInstance: () => ({ bucket: 'mock-bucket' }),
    getAuthInstance: () => ({
      currentUser: {
        uid: 'u_auto',
        isAnonymous: false,
        getIdToken: async () => 'token',
      },
    }),
    refFn: (_storage, p) => ({ fullPath: p }),
    getMetadataFn: async () => {
      getMetadataCalls += 1;
      return { generation: currentRemoteGen, updated: '2026-12-04T00:00:00Z' };
    },
    getBytesFn: async () => {
      getBytesCalls += 1;
      return makeFakePdfBytes(`version-${currentRemoteGen}`);
    },
    isOnlineFn: () => true,
    getCacheStore: () => store,
  });

  // 1. Initial fetch downloads v1 and stores generation token
  const first = await service.fetchAuthenticatedPresentationPdf({
    storagePath: 'presentations/sp_1.pdf',
  });
  assert.equal(first.fromCache, false);
  assert.equal(first.autoUpdated, false);
  assert.equal(getBytesCalls, 1);

  // 2. Unchanged generation serves local cache without re-downloading bytes
  const second = await service.fetchAuthenticatedPresentationPdf({
    storagePath: 'presentations/sp_1.pdf',
  });
  assert.equal(second.fromCache, true);
  assert.equal(second.autoUpdated, false);
  assert.equal(getBytesCalls, 1);
  assert.match(new TextDecoder().decode(second.data), /version-gen-1/);

  // 3. New generation on server triggers silent background update cleanly
  currentRemoteGen = 'gen-2';
  const third = await service.fetchAuthenticatedPresentationPdf({
    storagePath: 'presentations/sp_1.pdf',
  });
  assert.equal(third.fromCache, false);
  assert.equal(third.autoUpdated, true);
  assert.equal(getBytesCalls, 2);
  assert.match(new TextDecoder().decode(third.data), /version-gen-2/);

  // 4. Subsequent open reuses updated v2 from cache
  const fourth = await service.fetchAuthenticatedPresentationPdf({
    storagePath: 'presentations/sp_1.pdf',
  });
  assert.equal(fourth.fromCache, true);
  assert.equal(fourth.autoUpdated, false);
  assert.equal(getBytesCalls, 2);
  assert.match(new TextDecoder().decode(fourth.data), /version-gen-2/);
  assert.ok(getMetadataCalls >= 4);
});

test('silent auto-update preserves instant offline fallback on offline mode, metadata errors, timeouts, or download failure', async () => {
  const store = createMemoryStore();
  let online = true;
  let remoteGen = 'gen-a';
  let metadataMode = 'ok'; // 'ok' | 'throw' | 'hang' | 'unauth-then-new'
  let failDownload = false;
  let getMetadataCalls = 0;
  let tokenRefreshes = 0;

  const service = createPresentationPdfService({
    getStorageInstance: () => ({ bucket: 'mock-bucket' }),
    getAuthInstance: () => ({
      currentUser: {
        uid: 'u_offline',
        isAnonymous: false,
        getIdToken: async (force) => {
          if (force) tokenRefreshes += 1;
          return 'fresh';
        },
      },
    }),
    refFn: (_storage, p) => ({ fullPath: p }),
    isOnlineFn: () => online,
    metadataTimeoutMs: 25,
    getMetadataFn: async () => {
      getMetadataCalls += 1;
      if (metadataMode === 'throw') {
        throw new Error('network down');
      }
      if (metadataMode === 'hang') {
        await new Promise((r) => setTimeout(r, 100));
        return { generation: 'too-late' };
      }
      if (metadataMode === 'unauth-then-new' && tokenRefreshes === 0) {
        const unauth = new Error('Unauthorized');
        unauth.code = 'storage/unauthorized';
        throw unauth;
      }
      return { generation: remoteGen };
    },
    getBytesFn: async () => {
      if (failDownload) {
        throw new Error('download dropped');
      }
      return makeFakePdfBytes(`doc-${remoteGen}`);
    },
    getCacheStore: () => store,
  });

  await service.fetchAuthenticatedPresentationPdf({ storagePath: 'presentations/g_lesen.pdf' });

  // Offline skips getMetadata completely
  online = false;
  const callsBeforeOffline = getMetadataCalls;
  const offlineRes = await service.fetchAuthenticatedPresentationPdf({
    storagePath: 'presentations/g_lesen.pdf',
  });
  assert.equal(offlineRes.fromCache, true);
  assert.equal(offlineRes.autoUpdated, false);
  assert.equal(getMetadataCalls, callsBeforeOffline);

  // Back online, metadata throw or timeout still delivers cached copy cleanly
  online = true;
  metadataMode = 'throw';
  const errFallback = await service.fetchAuthenticatedPresentationPdf({
    storagePath: 'presentations/g_lesen.pdf',
  });
  assert.equal(errFallback.fromCache, true);
  assert.match(new TextDecoder().decode(errFallback.data), /doc-gen-a/);

  metadataMode = 'hang';
  const timeoutFallback = await service.fetchAuthenticatedPresentationPdf({
    storagePath: 'presentations/g_lesen.pdf',
  });
  assert.equal(timeoutFallback.fromCache, true);
  assert.match(new TextDecoder().decode(timeoutFallback.data), /doc-gen-a/);

  // New remote generation detected after token refresh, but byte download fails -> keeps cached v1
  metadataMode = 'unauth-then-new';
  remoteGen = 'gen-b';
  failDownload = true;
  const dlFailFallback = await service.fetchAuthenticatedPresentationPdf({
    storagePath: 'presentations/g_lesen.pdf',
  });
  assert.equal(tokenRefreshes, 1);
  assert.equal(dlFailFallback.fromCache, true);
  assert.equal(dlFailFallback.autoUpdated, false);
  assert.match(new TextDecoder().decode(dlFailFallback.data), /doc-gen-a/);
});
