let githubRestRateLimitedUntil = 0;
const sourceReleaseCheckedAt = new Map();
const inFlightReleaseRequests = new Map();
const sourceReleasePaging = new Map();
const RELEASE_CACHE_KEY = 'rvx_source_releases_v1';
const MANIFEST_CACHE_KEY = 'rvx_manifest_cache_v2';
const RELEASE_CACHE_TTL_MS = 10 * 60 * 1000;
const RELEASE_PASSIVE_COOLDOWN_MS = 2 * 60 * 1000;
const MAX_PERSISTED_RELEASE_SOURCES = 32;
const MAX_PERSISTED_MANIFESTS = 8;

function readPersistedJsonCache(storageKey) {
  try {
    const parsed = JSON.parse(RVX_STORAGE.local.getItem(storageKey) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_) {
    return {};
  }
}

function writePersistedJsonCache(storageKey, cacheObj, maxEntries, compactEntries, isValidEntry) {
  if (!cacheObj || typeof cacheObj !== 'object') return;
  const entries = Object.entries(cacheObj)
    .filter(([, entry]) => isValidEntry(entry))
    .sort((a, b) => Number(b[1].fetchedAt || 0) - Number(a[1].fetchedAt || 0))
    .slice(0, maxEntries);
  try {
    RVX_STORAGE.local.setItem(storageKey, JSON.stringify(Object.fromEntries(entries)));
  } catch (_) {
    try {
      RVX_STORAGE.local.setItem(storageKey, JSON.stringify(Object.fromEntries(entries.slice(0, compactEntries))));
    } catch (_) {}
  }
}

function readPersistedReleaseCache() {
  return readPersistedJsonCache(RELEASE_CACHE_KEY);
}

function writePersistedReleaseCache(cacheObj) {
  writePersistedJsonCache(
    RELEASE_CACHE_KEY,
    cacheObj,
    MAX_PERSISTED_RELEASE_SOURCES,
    8,
    entry => entry && typeof entry === 'object' && Array.isArray(entry.releases)
  );
}

function manifestStorageKey(sourceId, cacheKey) {
  return `${sourceId}::${cacheKey}`;
}

function readPersistedManifestCache() {
  return readPersistedJsonCache(MANIFEST_CACHE_KEY);
}

function writePersistedManifestCache(cacheObj) {
  writePersistedJsonCache(
    MANIFEST_CACHE_KEY,
    cacheObj,
    MAX_PERSISTED_MANIFESTS,
    3,
    entry => entry && typeof entry === 'object' && Array.isArray(entry.patches)
  );
}

function hydratePersistedManifests() {
  const persisted = readPersistedManifestCache();
  const latestBySource = new Map();
  Object.values(persisted).forEach(entry => {
    if (!entry?.sourceId || !entry?.cacheKey || !Array.isArray(entry.patches)) return;
    const prev = latestBySource.get(entry.sourceId);
    if (!prev || Number(entry.fetchedAt || 0) >= Number(prev.fetchedAt || 0)) {
      latestBySource.set(entry.sourceId, entry);
    }
  });
  latestBySource.forEach((entry, sourceId) => {
    const patches = typeof attachReseamMetadata === 'function'
      ? attachReseamMetadata(entry.patches, entry.reseamPublicKey)
      : entry.patches;
    const packageNames = typeof extractSupportedApps === 'function'
      ? new Set(extractSupportedApps(patches).map(app => app.packageName))
      : new Set();
    STATE.sourceManifestCache[sourceId] = patches;
    STATE.sourceManifestCacheKey[sourceId] = entry.cacheKey;
    STATE.sourceManifestStatus[sourceId] = {
      status: 'ready',
      packageNames,
      loading: false,
      sourceTag: entry.sourceTag || '',
      dataOrigin: entry.dataOrigin || 'local-cache'
    };
  });
}

function hydratePersistedSourceReleases() {
  const releaseCache = readPersistedReleaseCache();
  let newestCheckedAt = 0;
  (STATE.sources || []).forEach(source => {
    if (!source?.id) return;
    if (source.isLocalBundle && source.bundleUrl && typeof buildLocalBundleRelease === 'function') {
      STATE.sourceReleases[source.id] = [buildLocalBundleRelease(source)];
      source.releaseStatus = 'ready';
      source.bundleStatus = 'ready';
      return;
    }
    const entry = releaseCache[source.id];
    if (!entry || !Array.isArray(entry.releases) || entry.releases.length === 0) {
      if (typeof getLocalBundlesForSource === 'function' && getLocalBundlesForSource(source.id).length > 0) {
        STATE.sourceReleases[source.id] = mergeLocalReleasesForSource(source.id, STATE.sourceReleases[source.id] || []);
        source.bundleStatus = 'ready';
      }
      return;
    }
    const sourceRepo = String(source.repository || '').toLowerCase();
    const cachedRepo = String(entry.repository || '').toLowerCase();
    if (cachedRepo && sourceRepo && cachedRepo !== sourceRepo) return;

    const merged = mergeSourceReleaseHistory(
      entry.releases,
      source.catalogRelease ? [source.catalogRelease] : []
    );
    if (!merged.length) return;

    STATE.sourceReleases[source.id] = typeof mergeLocalReleasesForSource === 'function'
      ? mergeLocalReleasesForSource(source.id, merged)
      : merged;
    source.releaseStatus = entry.summaryOnly ? 'summary' : 'cached';
    mergeCatalogReleaseIntoHistory(source);
    sourceReleasePaging.set(source.id, {
      nextPage: entry.nextPage || Math.max(2, Math.floor(merged.length / 10) + 1),
      hasMore: typeof entry.hasMore === 'boolean' ? entry.hasMore : merged.length >= 10,
      loading: false,
      error: ''
    });
    const checkedAt = Number(entry.checkedAt || entry.fetchedAt || 0);
    if (checkedAt > 0) {
      sourceReleaseCheckedAt.set(source.id, checkedAt);
      newestCheckedAt = Math.max(newestCheckedAt, checkedAt);
    }
    source.releaseMeta = {
      status: 'cached',
      syncState: entry.syncState || 'cached',
      etag: entry.etag || '',
      error: '',
      retryAfterSec: 0,
      checkedAt: checkedAt || Date.now()
    };
  });
  if (newestCheckedAt > lastStep2AutoRefreshAt) {
    lastStep2AutoRefreshAt = newestCheckedAt;
  }
}

function mergeSourceReleaseHistory(primaryReleases, secondaryReleases) {
  const byTag = new Map();
  const upsert = (rel) => {
    if (!rel || rel.draft) return;
    const key = rel.tag_name || rel.name;
    if (!key) return;
    const prev = byTag.get(key);
    if (!prev || ((!prev.body && rel.body) || ((!prev.assets || !prev.assets.length) && Array.isArray(rel.assets) && rel.assets.length))) {
      byTag.set(key, rel);
    }
  };
  (Array.isArray(secondaryReleases) ? secondaryReleases : []).forEach(upsert);
  (Array.isArray(primaryReleases) ? primaryReleases : []).forEach(upsert);
  return Array.from(byTag.values()).sort(
    (a, b) => new Date(b.published_at || b.created_at || 0) - new Date(a.published_at || a.created_at || 0)
  );
}

function getSourceReleasePaginationState(sourceConfig) {
  if (!sourceConfig?.id || !/^[\w.-]+\/[\w.-]+$/.test(sourceConfig.repository || '')) {
    return { nextPage: 2, hasMore: false, loading: false, error: '' };
  }
  const existing = sourceReleasePaging.get(sourceConfig.id);
  if (existing) return { ...existing };
  const loadedCount = Array.isArray(STATE.sourceReleases[sourceConfig.id]) ? STATE.sourceReleases[sourceConfig.id].length : 0;
  return {
    nextPage: Math.max(2, Math.floor(loadedCount / 10) + 1),
    hasMore: loadedCount >= 10,
    loading: false,
    error: ''
  };
}

function mergeCatalogReleaseIntoHistory(source) {
  const seed = source?.catalogRelease;
  if (!seed || seed.draft) return;
  const existing = Array.isArray(STATE.sourceReleases[source.id]) ? STATE.sourceReleases[source.id] : [];
  if (!existing.length || source.releaseStatus === 'catalog') {
    const merged = [seed];
    STATE.sourceReleases[source.id] = typeof mergeLocalReleasesForSource === 'function'
      ? mergeLocalReleasesForSource(source.id, merged)
      : merged;
    source.releaseStatus = 'catalog';
    return;
  }
  const seedTag = seed.tag_name || seed.name;
  if (!seedTag || existing.some(rel => (rel.tag_name || rel.name) === seedTag)) return;
  const remoteOnly = existing.filter(rel => !rel?.isLocalBundle);
  const seedTime = new Date(seed.published_at || seed.created_at || 0).getTime() || 0;
  const topTime = new Date(remoteOnly[0]?.published_at || remoteOnly[0]?.created_at || 0).getTime() || 0;
  if (seedTime >= topTime) {
    const merged = [seed, ...remoteOnly];
    STATE.sourceReleases[source.id] = typeof mergeLocalReleasesForSource === 'function'
      ? mergeLocalReleasesForSource(source.id, merged)
      : merged;
  }
}

function parseRetrySeconds(headers, fallback = 60) {
  const retryAfter = Number(headers?.get?.('retry-after') || headers?.get?.('x-rvx-retry-after'));
  if (Number.isFinite(retryAfter) && retryAfter > 0) return Math.min(3600, Math.round(retryAfter));
  const resetEpoch = Number(headers?.get?.('x-ratelimit-reset'));
  if (Number.isFinite(resetEpoch) && resetEpoch > 0) {
    return Math.max(15, Math.min(3600, Math.ceil(resetEpoch - Date.now() / 1000)));
  }
  return fallback;
}

async function fetchReleasesViaDaemon(repo, force = false, summaryOnly = false, page = 1) {
  if (!STATE.daemonOnline) return { ok: false, status: 'offline' };
  const suffix = `${force ? '&fresh=true' : ''}${summaryOnly ? '&summary_only=true' : ''}${page > 1 ? `&page=${page}` : ''}`;
  const response = await fetch(`${STATE.daemonUrl}/api/v1/sources/releases?repo=${encodeURIComponent(repo)}${suffix}`, {
    signal: rvxTimeoutSignal(25000)
  });
  const headerStatus = String(response.headers?.get?.('x-rvx-release-status') || '').toLowerCase();
  const headerHasMore = response.headers?.get?.('x-rvx-has-more');
  const retryAfterSec = parseRetrySeconds(response.headers, 60);
  if (response.status === 429) {
    const body = await response.json().catch(() => ({}));
    return {
      ok: false,
      status: 'rate-limited',
      retryAfterSec: body?.retry_after_seconds || retryAfterSec,
      error: body?.error || 'GitHub rate limit'
    };
  }
  if (!response.ok) return { ok: false, status: 'error', error: `Local release proxy ${response.status}` };
  const json = await response.json();
  const releases = Array.isArray(json)
    ? json.filter(r => !r.draft).sort((a, b) => new Date(b.published_at || 0) - new Date(a.published_at || 0))
    : [];
  return {
    ok: true,
    releases,
    notModified: headerStatus === 'not-modified',
    syncState: headerStatus || 'fresh',
    hasMore: headerHasMore === 'true' ? true : headerHasMore === 'false' ? false : releases.length >= 10,
    status: headerStatus === 'rate-limited' ? 'rate-limited' : headerStatus === 'stale-fallback' ? 'cached' : 'ready',
    retryAfterSec: headerStatus === 'rate-limited' ? retryAfterSec : 0
  };
}

async function fetchReleasesViaGithubApi(repo, page = 1, validators = null) {
  if (Date.now() < githubRestRateLimitedUntil) {
    return {
      ok: false,
      status: 'rate-limited',
      retryAfterSec: Math.max(1, Math.ceil((githubRestRateLimitedUntil - Date.now()) / 1000)),
      error: 'GitHub REST rate-limit cooldown'
    };
  }
  const headers = { 'Accept': 'application/vnd.github.v3+json' };
  if (STATE.authToken) headers['Authorization'] = `Bearer ${STATE.authToken}`;
  if (validators?.etag) headers['If-None-Match'] = validators.etag;
  else if (validators?.lastModified) headers['If-Modified-Since'] = validators.lastModified;
  const res = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=10&page=${page}`, {
    headers,
    signal: rvxTimeoutSignal(15000)
  });
  if (res.status === 304) {
    return {
      ok: true,
      notModified: true,
      status: 'ready',
      syncState: 'not-modified',
      etag: res.headers?.get?.('etag') || validators?.etag || '',
      lastModified: res.headers?.get?.('last-modified') || validators?.lastModified || '',
      retryAfterSec: 0
    };
  }
  if (res.status === 403 || res.status === 429 || res.headers?.get?.('x-ratelimit-remaining') === '0') {
    const retryAfterSec = parseRetrySeconds(res.headers, 120);
    githubRestRateLimitedUntil = Date.now() + retryAfterSec * 1000;
    if (!res.ok) {
      return { ok: false, status: 'rate-limited', retryAfterSec, error: `GitHub API ${res.status}` };
    }
  }
  if (!res.ok) return { ok: false, status: 'error', error: `GitHub API ${res.status}` };
  const raw = await res.json();
  const releases = Array.isArray(raw)
    ? raw.filter(r => !r.draft).sort((a, b) => new Date(b.published_at || b.created_at || 0) - new Date(a.published_at || a.created_at || 0))
    : [];
  const linkHeader = String(res.headers?.get?.('link') || '');
  const hasMore = linkHeader.includes('rel="next"') || (Array.isArray(raw) && raw.length >= 10);
  return {
    ok: true,
    releases,
    hasMore,
    syncState: 'fresh',
    etag: res.headers?.get?.('etag') || '',
    lastModified: res.headers?.get?.('last-modified') || '',
    status: 'ready',
    retryAfterSec: 0
  };
}

async function loadSourceReleaseList(sourceConfig, force = false, { summaryOnly = false } = {}) {
  if (!sourceConfig?.id) return [];
  if (sourceConfig.isLocalBundle && sourceConfig.bundleUrl && typeof buildLocalBundleRelease === 'function') {
    const rels = [buildLocalBundleRelease(sourceConfig)];
    STATE.sourceReleases[sourceConfig.id] = rels;
    sourceConfig.releaseStatus = 'ready';
    sourceConfig.bundleStatus = 'ready';
    if (force) await loadSourceManifest(sourceConfig, true, 'local');
    return rels;
  }
  const needFullUpgrade = !summaryOnly && sourceConfig.releaseStatus === 'summary';
  if (!force && !needFullUpgrade
    && sourceConfig.releaseStatus !== 'catalog'
    && Object.prototype.hasOwnProperty.call(STATE.sourceReleases, sourceConfig.id)) {
    const lastChecked = sourceReleaseCheckedAt.get(sourceConfig.id) || 0;
    if (Date.now() - lastChecked < RELEASE_PASSIVE_COOLDOWN_MS) {
      if (typeof mergeLocalReleasesForSource === 'function') {
        STATE.sourceReleases[sourceConfig.id] = mergeLocalReleasesForSource(sourceConfig.id, STATE.sourceReleases[sourceConfig.id]);
      }
      return STATE.sourceReleases[sourceConfig.id];
    }
  }
  if (inFlightReleaseRequests.has(sourceConfig.id)) {
    return inFlightReleaseRequests.get(sourceConfig.id);
  }
  const releaseCache = readPersistedReleaseCache();
  const cached = releaseCache[sourceConfig.id];
  if (!force && cached?.fetchedAt && Date.now() - cached.fetchedAt < RELEASE_CACHE_TTL_MS && Array.isArray(cached.releases) && (summaryOnly || !cached.summaryOnly)) {
    STATE.sourceReleases[sourceConfig.id] = typeof mergeLocalReleasesForSource === 'function'
      ? mergeLocalReleasesForSource(sourceConfig.id, cached.releases)
      : cached.releases;
    sourceConfig.releaseStatus = cached.summaryOnly ? 'summary' : 'cached';
    mergeCatalogReleaseIntoHistory(sourceConfig);
    sourceReleasePaging.set(sourceConfig.id, {
      nextPage: cached.nextPage || Math.max(2, Math.floor(cached.releases.length / 10) + 1),
      hasMore: typeof cached.hasMore === 'boolean' ? cached.hasMore : cached.releases.length >= 10,
      loading: false,
      error: ''
    });
    sourceConfig.releaseMeta = {
      status: 'cached',
      syncState: cached.syncState || 'cached',
      etag: cached.etag || '',
      error: '',
      retryAfterSec: 0,
      checkedAt: cached.checkedAt || cached.fetchedAt
    };
    return STATE.sourceReleases[sourceConfig.id];
  }
  const repo = sourceConfig.repository || '';
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    let manifestOk = true;
    if (sourceConfig.manifestUrl && force) {
      const updated = await loadSourceManifest(sourceConfig, true, '');
      manifestOk = Array.isArray(updated);
    }
    STATE.sourceReleases[sourceConfig.id] = STATE.sourceReleases[sourceConfig.id] || [];
    sourceConfig.releaseStatus = sourceConfig.manifestUrl ? (manifestOk ? 'ready' : 'error') : 'error';
    sourceConfig.releaseMeta = {
      status: sourceConfig.manifestUrl ? (manifestOk ? 'live' : 'error') : 'error',
      error: sourceConfig.manifestUrl ? (manifestOk ? '' : 'Failed to refresh manifest URL') : 'Invalid repository',
      retryAfterSec: 0,
      checkedAt: Date.now()
    };
    return STATE.sourceReleases[sourceConfig.id];
  }

  const work = (async () => {
    const upgradingSummary = !summaryOnly && (sourceConfig.releaseStatus === 'summary' || Boolean(cached?.summaryOnly));
    const page1Validators = (!upgradingSummary && cached && Array.isArray(cached.releases) && cached.releases.length > 0)
      ? { etag: cached.etag || '', lastModified: cached.lastModified || '' }
      : null;
    const preferGithubRest = Boolean(STATE.authToken) || !STATE.daemonOnline;
    const strategies = preferGithubRest
      ? [() => fetchReleasesViaGithubApi(repo, 1, page1Validators), () => fetchReleasesViaDaemon(repo, force, summaryOnly)]
      : [() => fetchReleasesViaDaemon(repo, force, summaryOnly), () => fetchReleasesViaGithubApi(repo, 1, page1Validators)];
    let bestResult = null;
    for (const runStrategy of strategies) {
      try {
        const result = await runStrategy();
        if (result.ok && result.status === 'ready') {
          bestResult = result;
          break;
        }
        if (!bestResult || (result.ok && !bestResult.ok) || result.status === 'rate-limited') {
          bestResult = result;
        }
      } catch (err) {
        if (!bestResult) bestResult = { ok: false, status: 'error', error: err.message || 'Fetch failed', retryAfterSec: 0 };
      }
    }
    const checkedNow = Date.now();
    sourceReleaseCheckedAt.set(sourceConfig.id, checkedNow);
    const notModifiedWithCache = Boolean(bestResult?.ok && bestResult?.notModified && Array.isArray(cached?.releases) && cached.releases.length > 0);
    if (notModifiedWithCache || (bestResult?.ok && Array.isArray(bestResult.releases) && (bestResult.releases.length > 0 || bestResult.status === 'ready'))) {
      const priorList = !summaryOnly && Array.isArray(STATE.sourceReleases[sourceConfig.id])
        ? STATE.sourceReleases[sourceConfig.id]
        : (!summaryOnly && Array.isArray(cached?.releases) ? cached.releases : []);
      const remoteMerged = notModifiedWithCache
        ? mergeSourceReleaseHistory(STATE.sourceReleases[sourceConfig.id], cached.releases)
        : summaryOnly
          ? bestResult.releases
          : mergeSourceReleaseHistory(bestResult.releases, priorList);
      STATE.sourceReleases[sourceConfig.id] = typeof mergeLocalReleasesForSource === 'function'
        ? mergeLocalReleasesForSource(sourceConfig.id, remoteMerged)
        : remoteMerged;
      const resolvedSummary = notModifiedWithCache ? Boolean(cached?.summaryOnly && summaryOnly) : summaryOnly;
      sourceConfig.releaseStatus = bestResult.status === 'rate-limited' ? 'cached'
        : bestResult.status === 'cached' ? 'cached'
          : resolvedSummary ? 'summary' : 'ready';
      mergeCatalogReleaseIntoHistory(sourceConfig);
      const prevPaging = sourceReleasePaging.get(sourceConfig.id);
      const nextPage = !summaryOnly && prevPaging?.nextPage > 2
        ? prevPaging.nextPage
        : (cached?.nextPage > 2 && !summaryOnly ? cached.nextPage : 2);
      const hasMore = !summaryOnly && (prevPaging?.nextPage > 2 || cached?.nextPage > 2)
        ? Boolean(prevPaging?.hasMore ?? cached?.hasMore)
        : Boolean(bestResult.hasMore ?? (STATE.sourceReleases[sourceConfig.id]?.length || 0) >= 10);
      sourceReleasePaging.set(sourceConfig.id, { nextPage, hasMore, loading: false, error: '' });
      sourceConfig.releaseMeta = {
        status: bestResult.status === 'rate-limited' ? 'rate-limited' : bestResult.status === 'cached' ? 'cached' : 'live',
        syncState: bestResult.syncState || (notModifiedWithCache ? 'not-modified' : 'fresh'),
        etag: bestResult.etag || cached?.etag || '',
        error: bestResult.error || '',
        retryAfterSec: bestResult.retryAfterSec || 0,
        checkedAt: checkedNow
      };
      if (bestResult.status === 'ready') {
        const latestCache = readPersistedReleaseCache();
        latestCache[sourceConfig.id] = {
          repository: repo,
          fetchedAt: checkedNow,
          checkedAt: checkedNow,
          summaryOnly: resolvedSummary,
          syncState: sourceConfig.releaseMeta.syncState,
          etag: bestResult.etag || cached?.etag || '',
          lastModified: bestResult.lastModified || cached?.lastModified || '',
          nextPage,
          hasMore,
          releases: (STATE.sourceReleases[sourceConfig.id] || []).filter(rel => !rel?.isLocalBundle)
        };
        writePersistedReleaseCache(latestCache);
      }
      return STATE.sourceReleases[sourceConfig.id];
    }
    const existingList = Array.isArray(STATE.sourceReleases[sourceConfig.id]) && STATE.sourceReleases[sourceConfig.id].length
      ? STATE.sourceReleases[sourceConfig.id]
      : (Array.isArray(cached?.releases) ? cached.releases : []);
    STATE.sourceReleases[sourceConfig.id] = typeof mergeLocalReleasesForSource === 'function'
      ? mergeLocalReleasesForSource(sourceConfig.id, existingList)
      : existingList;
    sourceConfig.releaseStatus = STATE.sourceReleases[sourceConfig.id].length ? 'cached' : 'error';
    mergeCatalogReleaseIntoHistory(sourceConfig);
    sourceConfig.releaseMeta = {
      status: bestResult?.status === 'rate-limited' ? 'rate-limited' : 'error',
      error: bestResult?.error || 'Failed to load latest releases',
      retryAfterSec: bestResult?.retryAfterSec || 0,
      checkedAt: Date.now()
    };
    return STATE.sourceReleases[sourceConfig.id];
  })();

  inFlightReleaseRequests.set(sourceConfig.id, work);
  try { return await work; } finally { inFlightReleaseRequests.delete(sourceConfig.id); }
}

async function loadOlderSourceReleases(sourceConfig) {
  const repo = sourceConfig?.repository || '';
  if (!sourceConfig?.id || !/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    return { ok: false, added: 0, hasMore: false, error: 'Repository does not support pagination.' };
  }
  const paging = getSourceReleasePaginationState(sourceConfig);
  const targetPage = Math.max(2, paging.nextPage || 2);
  const flightKey = `${sourceConfig.id}:page:${targetPage}`;
  if (inFlightReleaseRequests.has(flightKey)) return inFlightReleaseRequests.get(flightKey);

  sourceReleasePaging.set(sourceConfig.id, { ...paging, loading: true, error: '' });
  const work = (async () => {
    const preferGithubRest = Boolean(STATE.authToken) || !STATE.daemonOnline;
    const strategies = preferGithubRest
      ? [() => fetchReleasesViaGithubApi(repo, targetPage), () => fetchReleasesViaDaemon(repo, false, false, targetPage)]
      : [() => fetchReleasesViaDaemon(repo, false, false, targetPage), () => fetchReleasesViaGithubApi(repo, targetPage)];
    let bestResult = null;
    for (const runStrategy of strategies) {
      try {
        const result = await runStrategy();
        if (result.ok && result.status === 'ready') {
          bestResult = result;
          break;
        }
        if (!bestResult || (result.ok && !bestResult.ok) || result.status === 'rate-limited') {
          bestResult = result;
        }
      } catch (err) {
        if (!bestResult) bestResult = { ok: false, status: 'error', error: err.message || 'Failed to load older releases' };
      }
    }

    if (bestResult?.ok && Array.isArray(bestResult.releases)) {
      const before = Array.isArray(STATE.sourceReleases[sourceConfig.id]) ? STATE.sourceReleases[sourceConfig.id] : [];
      const mergedRemote = mergeSourceReleaseHistory(before.filter(rel => !rel?.isLocalBundle), bestResult.releases);
      const added = Math.max(0, mergedRemote.length - before.filter(rel => !rel?.isLocalBundle).length);
      const hasMore = Boolean(bestResult.hasMore) && bestResult.releases.length > 0 && added > 0;
      const nextPage = targetPage + 1;
      STATE.sourceReleases[sourceConfig.id] = typeof mergeLocalReleasesForSource === 'function'
        ? mergeLocalReleasesForSource(sourceConfig.id, mergedRemote)
        : mergedRemote;
      sourceReleasePaging.set(sourceConfig.id, { nextPage, hasMore, loading: false, error: '' });
      const latestCache = readPersistedReleaseCache();
      const prevEntry = latestCache[sourceConfig.id] || {};
      latestCache[sourceConfig.id] = {
        ...prevEntry,
        repository: repo,
        fetchedAt: prevEntry.fetchedAt || Date.now(),
        checkedAt: Date.now(),
        summaryOnly: false,
        nextPage,
        hasMore,
        releases: mergedRemote
      };
      writePersistedReleaseCache(latestCache);
      return { ok: true, added, hasMore, releases: STATE.sourceReleases[sourceConfig.id] };
    }

    const errMsg = bestResult?.status === 'rate-limited'
      ? `GitHub temporarily rate-limited requests (${bestResult.retryAfterSec || 60}s).`
      : (bestResult?.error || 'Failed to load previous releases.');
    sourceReleasePaging.set(sourceConfig.id, { nextPage: targetPage, hasMore: paging.hasMore, loading: false, error: errMsg });
    return { ok: false, added: 0, hasMore: paging.hasMore, error: errMsg, rateLimited: bestResult?.status === 'rate-limited' };
  })();

  inFlightReleaseRequests.set(flightKey, work);
  try { return await work; } finally { inFlightReleaseRequests.delete(flightKey); }
}

async function refreshPatchSourcesCatalogAndReleases({ force = false, compatibleOnly = true, shouldAbort = null, onSourceUpdated = null } = {}) {
  const catalogPromise = refreshRegistryCatalogNow({ render: false, refreshAppMetadata: false });
  const targetPkg = STATE.currentApp?.packageName || '';
  const pendingId = typeof wizardSourcePendingSelection !== 'undefined' ? wizardSourcePendingSelection : null;
  const prioritizedIds = new Set([STATE.currentSource, pendingId].filter(Boolean));
  const releaseTimeOf = src => {
    const rel = typeof getKnownLatestSourceRelease === 'function' ? getKnownLatestSourceRelease(src) : src.catalogRelease;
    return new Date(rel?.published_at || rel?.created_at || 0).getTime() || 0;
  };
  const targets = (STATE.sources || [])
    .filter(src => !compatibleOnly || prioritizedIds.has(src.id) || isSourceCompatibleWithApp(src.id, targetPkg))
    .sort((a, b) => (Number(prioritizedIds.has(b.id)) - Number(prioritizedIds.has(a.id))) || (releaseTimeOf(b) - releaseTimeOf(a)));

  let updated = 0;
  let rateLimited = 0;
  let failed = 0;
  let maxRetrySec = 0;
  let cursor = 0;
  const workerCount = Math.min(4, Math.max(1, targets.length));

  const runWorker = async () => {
    while (cursor < targets.length) {
      if (typeof shouldAbort === 'function' && shouldAbort()) return;
      const source = targets[cursor++];
      const checkedAt = sourceReleaseCheckedAt.get(source.id) || 0;
      if (!force && Date.now() - checkedAt < RELEASE_PASSIVE_COOLDOWN_MS && source.releaseStatus !== 'catalog') {
        continue;
      }
      await loadSourceReleaseList(source, force, { summaryOnly: !prioritizedIds.has(source.id) });
      if (typeof shouldAbort === 'function' && shouldAbort()) return;
      const keepTag = source.id === STATE.currentSource && STATE.patchTag && STATE.wizardStep > 2 ? STATE.patchTag : null;
      refreshSourceBundleAvailability(source, keepTag);
      const meta = source.releaseMeta || {};
      if (meta.status === 'live' || meta.status === 'cached') updated += 1;
      else if (meta.status === 'rate-limited') {
        rateLimited += 1;
        maxRetrySec = Math.max(maxRetrySec, meta.retryAfterSec || 0);
      } else failed += 1;
      if (typeof onSourceUpdated === 'function') onSourceUpdated(source);
    }
  };
  const [catalogUpdated] = await Promise.all([
    catalogPromise,
    ...Array.from({ length: workerCount }, runWorker)
  ]);
  return { aborted: Boolean(typeof shouldAbort === 'function' && shouldAbort()), catalogUpdated, total: targets.length, updated, rateLimited, failed, retryAfterSec: maxRetrySec };
}

let step2AutoRefreshInFlight = false;
let lastStep2AutoRefreshAt = 0;

function syncSourcePickerRowRelease(source) {
  if (!source?.id || typeof renderSourceLatestRelease !== 'function') return;
  const safeId = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(source.id) : source.id;
  const current = document.querySelector(`#wizardSourcesGrid [data-source-latest="${safeId}"]`);
  if (!current) return;
  const temp = document.createElement('div');
  temp.innerHTML = renderSourceLatestRelease(source);
  if (temp.firstElementChild) current.replaceWith(temp.firstElementChild);
  if (typeof wizardSourcePendingSelection !== 'undefined' && wizardSourcePendingSelection === source.id) {
    const confirm = document.getElementById('btnConfirmWizardSource');
    if (confirm) {
      confirm.disabled = source.bundleStatus !== 'ready' || !isSourceCompatibleWithApp(source.id, STATE.currentApp?.packageName || '');
    }
  }
}

function scheduleWizardSourcePickerAutoRefresh() {
  if (step2AutoRefreshInFlight || STATE.channelLoading || STATE.activeScreen === 'progress') return;
  const modal = document.getElementById('modalWizardSourcePicker');
  if (!modal || modal.classList.contains('hidden')) return;
  const pickerCard = modal.querySelector('.wizard-picker-card');
  if (pickerCard?.classList.contains('is-adding-source') || pickerCard?.classList.contains('is-resetting')) return;
  const targetPkg = STATE.currentApp?.packageName || '';
  const hasSeedOnly = (STATE.sources || []).some(src => isSourceCompatibleWithApp(src.id, targetPkg) && src.releaseStatus === 'catalog');
  if (!hasSeedOnly && Date.now() - lastStep2AutoRefreshAt < RELEASE_PASSIVE_COOLDOWN_MS) return;

  step2AutoRefreshInFlight = true;
  if (typeof updateWizardRefreshStatus === 'function') updateWizardRefreshStatus('Checking latest releases…');
  refreshPatchSourcesCatalogAndReleases({
    force: false,
    compatibleOnly: true,
    shouldAbort: () => STATE.wizardStep !== 2 || STATE.activeScreen === 'progress' || STATE.channelLoading || modal.classList.contains('hidden'),
    onSourceUpdated: source => {
      if (!modal.classList.contains('hidden')) syncSourcePickerRowRelease(source);
    }
  }).then(summary => {
    lastStep2AutoRefreshAt = Date.now();
    if (summary.aborted) {
      if (typeof updateWizardRefreshStatus === 'function') updateWizardRefreshStatus();
      return;
    }
    if (STATE.wizardStep === 2 && !modal.classList.contains('hidden') && typeof renderWizardActiveSource === 'function') {
      renderWizardActiveSource();
    }
    if (typeof updateWizardRefreshStatus === 'function') {
      if (summary.rateLimited > 0) {
        updateWizardRefreshStatus(`Sebagian · limit API (${summary.retryAfterSec || 60}d)`);
      } else {
        STATE.stepRefreshState[2] = {
          updatedAt: Date.now(),
          ok: !(summary.total > 0 && summary.updated === 0 && !summary.catalogUpdated),
          partial: summary.failed > 0
        };
        updateWizardRefreshStatus();
      }
    }
  }).catch(() => {
    if (typeof updateWizardRefreshStatus === 'function') updateWizardRefreshStatus();
  }).finally(() => {
    step2AutoRefreshInFlight = false;
  });
}

async function refreshWizardStep2({ snapshot, contextIsCurrent }) {
  const sourceModal = document.getElementById('modalWizardSourcePicker');
  const tagModal = document.getElementById('modalPatchTagPicker');
  const sourceModalOpen = Boolean(sourceModal && !sourceModal.classList.contains('hidden'));
  const tagModalOpen = Boolean(tagModal && !tagModal.classList.contains('hidden'));
  const pickerBody = sourceModal?.querySelector('.wizard-picker-body');
  const savedSourceScroll = pickerBody?.scrollTop || 0;

  const summary = await refreshPatchSourcesCatalogAndReleases({
    force: true,
    compatibleOnly: true,
    shouldAbort: () => !contextIsCurrent() || STATE.activeScreen === 'progress' || STATE.channelLoading,
    onSourceUpdated: source => {
      if (sourceModalOpen && contextIsCurrent()) syncSourcePickerRowRelease(source);
    }
  });
  lastStep2AutoRefreshAt = Date.now();

  if (summary.total > 0 && summary.updated === 0 && summary.rateLimited > 0 && !summary.catalogUpdated) {
    throw new Error(`GitHub API rate limit reached. Try again in ${summary.retryAfterSec || 60} seconds.`);
  }
  if (summary.total > 0 && summary.updated === 0 && !summary.catalogUpdated) {
    throw new Error('Failed to check latest releases from patch source.');
  }

  let ok = true;
  if (snapshot.source) {
    const source = STATE.sources.find(item => item.id === snapshot.source);
    if (source) {
      STATE.patchReleases = (STATE.sourceReleases[source.id] || [])
        .filter(release => sourceReleaseBundleAsset(source, release));
      refreshSourceBundleAvailability(source, snapshot.tag || null);
      const isLive = source.releaseMeta?.status === 'live';
      if (snapshot.tag && isLive && !sourceHasSelectedTag(source, snapshot.tag)) {
        STATE.patchTag = '';
        STATE.patches = [];
        STATE.allManifestPatches = [];
        STATE.sourceVersions = [];
        STATE.availableVersions = [];
        STATE.currentVersion = '';
        resetOtherVersionCatalog();
      } else if (snapshot.tag && STATE.wizardStep === 2) {
        ok = await fetchAndRenderPatches(snapshot.source, true);
      }
    }
  }

  if (contextIsCurrent()) {
    if (typeof renderWizardSourceStep === 'function') renderWizardSourceStep();
    if (sourceModalOpen && pickerBody) {
      pickerBody.scrollTop = savedSourceScroll;
      if (typeof wizardSourcePendingSelection !== 'undefined' && typeof setWizardSourcePendingSelection === 'function') {
        setWizardSourcePendingSelection(wizardSourcePendingSelection);
      }
    }
    if (tagModalOpen && typeof renderFilteredTagsList === 'function') {
      renderFilteredTagsList();
      if (typeof tagPickerPendingTag !== 'undefined' && typeof updatePendingReleaseAction === 'function') {
        updatePendingReleaseAction(tagPickerPendingTag);
      }
    }
  }
  return {
    ok,
    partial: summary.rateLimited > 0 || summary.failed > 0
  };
}

let sourceSearchRefreshTimer = null;

function getSourceSearchScore(src, query) {
  if (!query) return 0;
  const name = String(src.name || '').toLowerCase();
  const repo = String(src.repository || '').toLowerCase();
  const owner = repo.split('/')[0] || '';
  const id = String(src.id || '').toLowerCase();
  const url = String(src.manifestUrl || '').toLowerCase();
  if (name === query || name.startsWith(`${query} `) || name.startsWith(query)) return 4;
  if (owner.startsWith(query) || name.split(/\s+/).some(word => word.startsWith(query))) return 3;
  if (name.includes(query)) return 2;
  if (repo.includes(query) || id.includes(query) || url.includes(query)) return 1;
  return 0;
}

function refreshSearchMatchedSources(query) {
  const normalized = String(query || '').trim().toLowerCase();
  if (!normalized || STATE.wizardStep !== 2 || STATE.channelLoading || STATE.activeScreen === 'progress') return;
  clearTimeout(sourceSearchRefreshTimer);
  sourceSearchRefreshTimer = setTimeout(async () => {
    const modal = document.getElementById('modalWizardSourcePicker');
    if (!modal || modal.classList.contains('hidden') || STATE.wizardStep !== 2 || STATE.channelLoading) return;
    if (typeof wizardSourcePickerSearch === 'string' && wizardSourcePickerSearch.toLowerCase() !== normalized) return;
    const scoreFn = typeof getSourceSearchScore === 'function'
      ? getSourceSearchScore
      : (src, q) => ([src.name, src.id, src.repository].filter(Boolean).join(' ').toLowerCase().includes(q) ? 1 : 0);
    const targets = (STATE.sources || [])
      .filter(src => scoreFn(src, normalized) > 0)
      .filter(src => src.releaseStatus === 'catalog' || Date.now() - (sourceReleaseCheckedAt.get(src.id) || 0) >= RELEASE_PASSIVE_COOLDOWN_MS)
      .slice(0, 8);
    if (!targets.length) return;
    let cursor = 0;
    const runWorker = async () => {
      while (cursor < targets.length) {
        if (STATE.wizardStep !== 2 || STATE.channelLoading || modal.classList.contains('hidden')) return;
        const src = targets[cursor++];
        await loadSourceReleaseList(src, false, { summaryOnly: true });
        refreshSourceBundleAvailability(src);
        syncSourcePickerRowRelease(src);
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, targets.length) }, runWorker));
  }, 180);
}


