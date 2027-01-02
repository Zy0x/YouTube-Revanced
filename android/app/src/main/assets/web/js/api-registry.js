/**
 * YouTube RVX — API & Data Orchestration
 * Version: 2.1.15
 */

let registryIntegrityError = false;

function initSecurity() {
  const statusText = document.getElementById('authStatusText');
  if (STATE.authToken) {
    verifyGithubToken(STATE.authToken);
  } else if (statusText) {
    statusText.textContent = 'Guest';
  }
}

/**
 * Formats a release tag/name for human-readable UI display.
 * Hides synthetic internal `local:<slug>-<hash>` identifiers.
 */
function formatReleaseDisplayTag(release, fallbackTag = '') {
  const raw = String(release?.tag_name || release?.name || fallbackTag || '').trim();
  const isLocal = Boolean(release?.isLocalBundle || raw.startsWith('local:'));
  if (!isLocal) return raw || '—';
  const ver = String(release?.bundleVersion || '').trim();
  if (ver) {
    const formatted = /^v/i.test(ver) ? ver : `v${ver}`;
    return `${formatted} (Local)`;
  }
  const cleanName = String(release?.name || '').trim();
  if (cleanName && !cleanName.startsWith('local:')) {
    return `${cleanName} (Local)`;
  }
  const file = String(release?.localBundleFileName || '').trim();
  if (file) {
    return `${file.replace(/\.(mpp|reseam)$/i, '')} (Local)`;
  }
  const stripped = raw.replace(/^local:/i, '').replace(/-[0-9a-f]{10,12}$/i, '');
  return stripped ? `${stripped} (Local)` : 'Local bundle';
}

async function verifyGithubToken(token) {
  const statusText = document.getElementById('authStatusText');
  try {
    const res = await fetch('https://api.github.com/user', {
      headers: {
        'Authorization': `Bearer ${token}`,
        'Accept': 'application/vnd.github.v3+json'
      }
    });
    if (res.ok) {
      const user = await res.json();
      STATE.authUser = user.login;
      if (statusText) statusText.textContent = `@${user.login}`;
      return true;
    }
  } catch (_) {}
  if (statusText) statusText.textContent = 'Invalid';
  return false;
}

function attachManifestSyncMeta(target, meta) {
  if (!target || typeof target !== 'object') return target;
  try {
    Object.defineProperty(target, '_rvxFetchMeta', { value: meta, enumerable: false, configurable: true });
  } catch (_) {}
  return target;
}

function attachReseamMetadata(patches, publicKey) {
  if (!Array.isArray(patches) || !publicKey) return patches;
  try {
    Object.defineProperty(patches, '_reseamBundle', {
      value: { publicKey: String(publicKey).trim(), downloadUrl: '' },
      enumerable: false,
      configurable: true
    });
  } catch (_) {}
  return patches;
}

async function fetchManifestWithFallback(url, options = {}) {
  if (!url) throw new Error('Manifest URL is missing');
  const freshParam = options?.force ? '&fresh=true' : '';
  const validators = options?.validators || null;
  const urlsToTry = [url];

  if (url.includes('raw.githubusercontent.com')) {
    urlsToTry.unshift(
      url
        .replace('https://raw.githubusercontent.com/', 'https://cdn.jsdelivr.net/gh/')
        .replace('/refs/heads/', '@')
        .replace('/refs/tags/', '@')
    );
  }

  // Fallback between patches-list.json and patches.json
  if (url.includes('patches-list.json')) {
    urlsToTry.push(url.replace('patches-list.json', 'patches.json'));
    urlsToTry.push(
      url.replace('patches-list.json', 'patches.json')
        .replace('https://raw.githubusercontent.com/', 'https://cdn.jsdelivr.net/gh/')
        .replace('/refs/heads/', '@')
        .replace('/refs/tags/', '@')
    );
  } else if (url.includes('patches.json')) {
    urlsToTry.push(url.replace('patches.json', 'patches-list.json'));
    urlsToTry.push(
      url.replace('patches.json', 'patches-list.json')
        .replace('https://raw.githubusercontent.com/', 'https://cdn.jsdelivr.net/gh/')
        .replace('/refs/heads/', '@')
        .replace('/refs/tags/', '@')
    );
  }

  for (const targetUrl of urlsToTry) {
    // GitHub/GitLab release asset downloads lack CORS headers; proxy through local daemon first when online.
    if (STATE.daemonOnline && /\/releases\/download\//i.test(targetUrl)) {
      try {
        const proxyRes = await fetch(`${STATE.daemonUrl}/api/v1/sources/manifest?url=${encodeURIComponent(targetUrl)}${freshParam}`);
        if (proxyRes.ok) {
          const json = await proxyRes.json();
          if (json && (Array.isArray(json) || json.patches || Array.isArray(json.releases))) {
            return attachManifestSyncMeta(json, {
              sourceUrl: targetUrl,
              syncState: String(proxyRes.headers?.get?.('x-rvx-manifest-status') || 'fresh').toLowerCase(),
              etag: proxyRes.headers?.get?.('etag') || '',
              lastModified: proxyRes.headers?.get?.('last-modified') || ''
            });
          }
        }
      } catch (_) {}
    }
    try {
      const fetchHeaders = {};
      if (validators && (!validators.url || validators.url === targetUrl)) {
        if (validators.etag) fetchHeaders['If-None-Match'] = validators.etag;
        else if (validators.lastModified) fetchHeaders['If-Modified-Since'] = validators.lastModified;
      }
      const res = await fetch(targetUrl, Object.keys(fetchHeaders).length ? { headers: fetchHeaders } : undefined);
      if (res.status === 304) {
        return {
          __rvxNotModified: true,
          sourceUrl: targetUrl,
          etag: res.headers?.get?.('etag') || validators?.etag || '',
          lastModified: res.headers?.get?.('last-modified') || validators?.lastModified || ''
        };
      }
      if (res.ok) {
        const json = await res.json();
        if (json && (Array.isArray(json) || json.patches || Array.isArray(json.releases))) {
          return attachManifestSyncMeta(json, {
            sourceUrl: targetUrl,
            syncState: 'fresh',
            etag: res.headers?.get?.('etag') || '',
            lastModified: res.headers?.get?.('last-modified') || ''
          });
        }
      }
    } catch (_) {}
    if (STATE.daemonOnline && !/\/releases\/download\//i.test(targetUrl)) {
      try {
        const proxyRes = await fetch(`${STATE.daemonUrl}/api/v1/sources/manifest?url=${encodeURIComponent(targetUrl)}${freshParam}`);
        if (proxyRes.ok) {
          const json = await proxyRes.json();
          if (json && (Array.isArray(json) || json.patches || Array.isArray(json.releases))) {
            return attachManifestSyncMeta(json, {
              sourceUrl: targetUrl,
              syncState: String(proxyRes.headers?.get?.('x-rvx-manifest-status') || 'fresh').toLowerCase(),
              etag: proxyRes.headers?.get?.('etag') || '',
              lastModified: proxyRes.headers?.get?.('last-modified') || ''
            });
          }
        }
      } catch (_) {}
    }
  }
  throw new Error(`Failed to reach patch source (${url})`);
}

async function fetchJsonSafe(url) {
  try {
    const res = await fetch(url);
    if (res.ok) return await res.json();
  } catch (_) {}
  return null;
}

async function fetchRegistryJsonVerified(url) {
  const canonicalUrl = url.split(/[?#]/, 1)[0];
  if (canonicalUrl.replace(/^\/+/, '').startsWith('registry/v2/') === false) {
    throw new Error('Registry indexes must stay on the bundled registry origin');
  }
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`Registry returned HTTP ${response.status}`);
  const bytes = await response.arrayBuffer();
  const checksumResponse = await fetch(`${canonicalUrl}.sha256`, { cache: 'no-store' });
  if (!checksumResponse.ok) throw new Error('Registry checksum file is missing');
  const expected = (await checksumResponse.text()).trim().split(/\s+/)[0].toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(expected)) throw new Error('Registry checksum format is invalid');
  const digest = new Uint8Array(await window.crypto.subtle.digest('SHA-256', bytes));
  const actual = [...digest].map(value => value.toString(16).padStart(2, '0')).join('');
  if (actual !== expected) throw new Error('Registry checksum does not match its index');
  return JSON.parse(new TextDecoder().decode(bytes));
}

function registryV2ToLegacy(index, appsDocument) {
  if (index?.schemaVersion !== 2 || !Array.isArray(index.sources)) return null;
  const apps = Array.isArray(appsDocument?.apps)
    ? appsDocument.apps
    : Array.isArray(index.popularApps) ? index.popularApps : [];
  const packagesBySource = new Map();
  apps.forEach(app => {
    (app.sourceIds || []).forEach(sourceId => {
      const packages = packagesBySource.get(sourceId) || [];
      packages.push(app.packageName);
      packagesBySource.set(sourceId, packages);
    });
  });
  const sources = index.sources.map(source => {
    const release = source.latestRelease || {};
    const nativeMpp = release.nativeMpp || { available: false };
    const portable = release.portable || { available: false };
    return {
      id: source.id,
      bundleId: source.id,
      bundleUrl: nativeMpp.available ? nativeMpp.url || '' : '',
      description: source.description || '',
      iconUrl: source.iconUrl || null,
      name: source.name,
      packages: packagesBySource.get(source.id) || [],
      patchCount: source.patchCount || 0,
      prerelease: Boolean(release.prerelease),
      publishedAt: release.publishedAt || '',
      repository: source.repository || '',
      sourceUrl: source.sourceUrl || '',
      version: release.tag || '',
      capabilities: {
        nativeMpp,
        portable
      }
    };
  }).filter(source => source.repository && source.packages.length > 0);
  return {
    appCount: apps.length,
    apps,
    catalogEtag: index.catalogEtag || '',
    catalogGeneration: index.catalogGeneration || index.generatedAt || '',
    provider: index.provider || 'rvx-registry-v2',
    sourceCount: sources.length,
    sources,
    schemaVersion: 2,
    generatedAt: index.generatedAt || ''
  };
}

async function fetchRegistryV2({ refresh = false } = {}) {
  registryIntegrityError = false;
  const suffix = refresh ? `?refresh=${Date.now()}` : '';
  let index;
  try {
    index = await fetchRegistryJsonVerified(`registry/v2/index.json${suffix}`);
  } catch (error) {
    registryIntegrityError = true;
    console.error('Registry index integrity check failed:', error);
    return null;
  }
  if (index?.schemaVersion !== 2) return null;
  const appsUrl = index.appsIndexUrl || 'registry/v2/apps/index.json';
  let apps;
  try {
    apps = await fetchRegistryJsonVerified(`${appsUrl}${suffix}`);
  } catch (error) {
    registryIntegrityError = true;
    console.error('Registry app index integrity check failed:', error);
    return null;
  }
  return registryV2ToLegacy(index, apps);
}

async function loadRegistryCatalogCached() {
  const cacheKey = 'rvx_registry_catalog_v4';
  let cachedData = null;
  let cachedEtag = '';
  let cachedRecord = null;
  try {
    cachedRecord = JSON.parse(RVX_STORAGE.local.getItem(cacheKey) || 'null');
    if (cachedRecord?.data?.sources) {
      cachedData = cachedRecord.data;
      cachedEtag = cachedRecord.etag || cachedData.catalogEtag || '';
    }
  } catch (_) {}

  const refreshCache = async () => {
    try {
      let fresh = null;
      if (STATE.daemonOnline) {
        try {
          const response = await fetch(`${STATE.daemonUrl}/api/v1/sources/catalog?refresh=true`, { signal: rvxTimeoutSignal(12000) });
          if (response.ok) fresh = await response.json();
        } catch (_) {}
      }
      if (!fresh?.sources) {
        fresh = await fetchRegistryV2({ refresh: true });
        if (registryIntegrityError) return null;
      }
      if (!fresh?.sources) return null;
      const etag = fresh.catalogEtag || '';
      RVX_STORAGE.local.setItem(cacheKey, JSON.stringify({ savedAt: Date.now(), etag, data: fresh }));
      const changed = !cachedData
        || fresh.catalogGeneration !== cachedData.catalogGeneration
        || fresh.catalogEtag !== cachedData.catalogEtag
        || fresh.reseamEtag !== cachedData.reseamEtag
        || (fresh.sources?.length || 0) !== (cachedData.sources?.length || 0);
      if (changed) {
        window.dispatchEvent(new CustomEvent('rvx:registry-updated', { detail: fresh }));
      }
      return fresh;
    } catch (_) {
      return null;
    }
  };

  if (cachedData) {
    setTimeout(() => { refreshCache(); }, 0);
    return cachedData;
  }

  const registryV2 = await fetchRegistryV2();
  if (registryV2?.sources) {
    RVX_STORAGE.local.setItem(cacheKey, JSON.stringify({
      savedAt: Date.now(),
      etag: registryV2.catalogEtag || '',
      data: registryV2
    }));
    return registryV2;
  }

  const fresh = await refreshCache();
  if (fresh?.sources) {
    return fresh;
  }

  return null;
}

function getCachedRegistryAppMetadata(fallbackApps = []) {
  try {
    const cached = JSON.parse(RVX_STORAGE.local.getItem('rvx_registry_apps_v1') || 'null');
    if (cached?.savedAt && Date.now() - cached.savedAt < 6 * 60 * 60 * 1000 && Array.isArray(cached.apps)) {
      return cached.apps;
    }
  } catch (_) {}
  return Array.isArray(fallbackApps) ? fallbackApps : [];
}

async function refreshRegistryAppMetadata(force = false, { render = true } = {}) {
  let data = null;
  try {
    data = await fetchRegistryJsonVerified(`registry/v2/apps/index.json${force ? `?refresh=${Date.now()}` : ''}`);
  } catch (error) {
    registryIntegrityError = true;
    console.error('Registry app index integrity check failed:', error);
  }
  if (!registryIntegrityError && (!Array.isArray(data?.apps) || data.apps.length === 0) && window.RVX_RUNTIME?.isRootWebUI && STATE.daemonOnline) {
    const suffix = force ? '?refresh=true' : '';
    data = await fetchJsonSafe(`${STATE.daemonUrl}/api/v1/sources/catalog/apps${suffix}`);
  }
  if (!Array.isArray(data?.apps) || data.apps.length === 0) return false;

  try {
    RVX_STORAGE.local.setItem('rvx_registry_apps_v1', JSON.stringify({
      savedAt: Date.now(),
      apps: data.apps
    }));
  } catch (_) {}

  if (force || !Array.isArray(STATE.registryApps) || STATE.registryApps.length === 0) {
    STATE.registryApps = data.apps;
    STATE.availableApps = getAllSupportedApps();
    if (render && STATE.wizardStep === 1 && typeof renderWizardAppStep === 'function') {
      renderWizardAppStep();
    }
  }
  return true;
}

async function refreshRegistryCatalogNow({ render = true, refreshAppMetadata = true } = {}) {
  try {
    let fresh = null;
    if (STATE.daemonOnline) {
      try {
        const response = await fetch(`${STATE.daemonUrl}/api/v1/sources/catalog?refresh=true`, { signal: rvxTimeoutSignal(12000) });
        if (response.ok) fresh = await response.json();
      } catch (_) {}
    }
    if (!fresh?.sources) fresh = await fetchRegistryV2({ refresh: true });
    if (!fresh?.sources) return false;
    try {
      RVX_STORAGE.local.setItem('rvx_registry_catalog_v4', JSON.stringify({
        savedAt: Date.now(),
        etag: fresh.catalogEtag || '',
        data: fresh
      }));
    } catch (_) {}
    applyRegistryCatalogUpdate(fresh, { render, refreshAppMetadata });
    return true;
  } catch (_) {
    return false;
  }
}

let otherVersionsRequestSeq = 0;

function resetOtherVersionCatalog({ preserveSelection = false } = {}) {
  otherVersionsRequestSeq += 1;
  STATE.otherVersions = [];
  STATE.otherVersionsTotal = 0;
  STATE.otherVersionsNextOffset = 0;
  STATE.otherVersionsQuery = '';
  STATE.otherVersionsChannel = 'all';
  STATE.otherVersionsLoading = false;
  STATE.otherVersionsRefreshedAt = 0;
  if (!preserveSelection) {
    STATE.selectedExternalVersion = null;
    if (typeof resetWizardVersionTab === 'function') resetWizardVersionTab();
  }
}

function normalizeVersionSearchQuery(raw) {
  const trimmed = String(raw || '').trim();
  return trimmed.replace(/^v(?=\d)/i, '').toLowerCase();
}

async function fetchKnownAppVersions({ offset = 0, q = '', channel = 'all', refresh = false, append = false } = {}) {
  const packageName = STATE.currentApp?.packageName;
  if (!packageName) return { ok: false, error: 'No app selected' };
  const reqId = ++otherVersionsRequestSeq;
  STATE.otherVersionsLoading = true;
  const normalizedQuery = normalizeVersionSearchQuery(q);
  const params = new URLSearchParams({
    package: packageName,
    offset: String(Math.max(0, offset)),
    limit: '30',
    q: normalizedQuery,
    channel: String(channel || 'all'),
    refresh: String(Boolean(refresh))
  });
  try {
    let data = null;
    if (STATE.daemonOnline) {
      const response = await fetch(`${STATE.daemonUrl}/api/v1/apps/versions?${params}`);
      if (response.ok) data = await response.json();
    }
    if (!data) {
      if (refresh || !Array.isArray(STATE.registryApps) || STATE.registryApps.length === 0) {
        await refreshRegistryAppMetadata(refresh, { render: false });
      }
      const record = (STATE.registryApps || []).find(app => app.packageName === packageName);
      const known = (record?.versions || [])
        .map(version => ({ version: String(version), isBeta: /alpha|beta|rc|dev|pre/i.test(String(version)), origin: 'registry-v2' }))
        .filter(item => !normalizedQuery || item.version.toLowerCase().includes(normalizedQuery))
        .filter(item => channel === 'all' || (channel === 'beta' ? item.isBeta : !item.isBeta))
        .sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true, sensitivity: 'base' }));
      const start = Math.max(0, Number(offset || 0));
      const items = known.slice(start, start + 30);
      data = {
        items,
        total: known.length,
        nextOffset: start + items.length < known.length ? start + items.length : null,
        refreshedAt: Date.now()
      };
    }
    if (reqId !== otherVersionsRequestSeq || STATE.currentApp?.packageName !== packageName) {
      return { ok: true, stale: true };
    }
    const matchingSourceCount = (STATE.sourceVersions || []).filter(item => {
      const ver = String(item?.version || '');
      const isBeta = Boolean(item?.isBeta);
      return (!normalizedQuery || ver.toLowerCase().includes(normalizedQuery))
        && (channel === 'all' || (channel === 'beta' ? isBeta : !isBeta));
    }).length;
    const sourceVersions = new Set((STATE.sourceVersions || []).map(item => String(item.version)));
    const incoming = (Array.isArray(data.items) ? data.items : [])
      .filter(item => item?.version && !sourceVersions.has(String(item.version)));
    const merged = append ? [...STATE.otherVersions, ...incoming] : incoming;
    STATE.otherVersions = Array.from(new Map(merged.map(item => [String(item.version), item])).values());
    STATE.otherVersionsTotal = Math.max(STATE.otherVersions.length, Number(data.total || 0) - matchingSourceCount);
    STATE.otherVersionsNextOffset = data.nextOffset === null || data.nextOffset === undefined
      ? null
      : Number(data.nextOffset);
    STATE.otherVersionsQuery = String(q || '');
    STATE.otherVersionsChannel = String(channel || 'all');
    STATE.otherVersionsRefreshedAt = Number(data.refreshedAt || Date.now());
    return { ok: true, data };
  } catch (error) {
    if (reqId !== otherVersionsRequestSeq) return { ok: true, stale: true };
    return { ok: false, error: error.message || 'Unable to load version catalog' };
  } finally {
    if (reqId === otherVersionsRequestSeq) STATE.otherVersionsLoading = false;
  }
}

function unwrapReseamTypedValue(raw) {
  return raw && typeof raw === 'object' && !Array.isArray(raw) && 'value' in raw && 'type' in raw ? raw.value : raw;
}

function normalizeReseamOption(option) {
  if (!option?.key || (option.default_value === undefined && option.option_type === undefined && option.presets === undefined)) return option;
  const rawType = String(option.option_type || option.type || option.default_value?.type || 'string');
  let values = option.valid_values ?? option.values ?? null;
  if (Array.isArray(option.presets) && option.presets.length > 0) {
    const map = {};
    option.presets.forEach(item => {
      if (!item || typeof item !== 'object') return;
      const val = unwrapReseamTypedValue(item.value);
      const label = item.label || String(val ?? '');
      if (label) map[label] = val;
    });
    if (Object.keys(map).length > 0) values = map;
  }
  const hasStrictValid = Array.isArray(option.valid_values) && option.valid_values.length > 0;
  return {
    key: option.key,
    title: option.title || option.key,
    description: option.description || '',
    type: rawType.toLowerCase() === 'bool' ? 'boolean' : rawType,
    default: option.default_value !== undefined ? unwrapReseamTypedValue(option.default_value) : option.default,
    values,
    allowsCustom: option.allows_custom === false ? false : option.allows_custom === true ? true : !hasStrictValid,
    required: Boolean(option.required)
  };
}

function normalizeReseamCompatibility(compat) {
  if (!compat || compat.kind === 'universal') return null;
  if (compat.kind === 'packages' && Array.isArray(compat.packages)) {
    return compat.packages
      .filter(item => item && (item.package || item.packageName || item.name))
      .map(item => ({
        packageName: item.package || item.packageName || item.name,
        name: item.package || item.packageName || item.name,
        versions: Array.isArray(item.versions) ? item.versions : []
      }));
  }
  return compat;
}

function normalizeManifestPatch(patch) {
  if (!patch || typeof patch !== 'object') return patch;
  const hasReseamShape = patch.compatibility !== undefined || patch.enabled_by_default !== undefined || patch.id !== undefined;
  if (!hasReseamShape) return patch;
  const defaultUse = patch.use !== undefined ? Boolean(patch.use)
    : patch.enabled_by_default !== undefined ? Boolean(patch.enabled_by_default)
      : patch.default !== false;
  return {
    ...patch,
    use: defaultUse,
    default: defaultUse,
    compatiblePackages: patch.compatiblePackages !== undefined
      ? patch.compatiblePackages
      : normalizeReseamCompatibility(patch.compatibility),
    options: Array.isArray(patch.options) ? patch.options.map(normalizeReseamOption) : []
  };
}

function getManifestPatchList(data, requestedTag = '') {
  if (Array.isArray(data)) return data.map(normalizeManifestPatch);
  if (Array.isArray(data?.patches)) {
    return data.patches.filter(patch => patch && patch.hidden !== true).map(normalizeManifestPatch);
  }
  if (data && Array.isArray(data.releases)) {
    const cleanTag = String(requestedTag || '').trim().replace(/^v/i, '');
    const release = (cleanTag && data.releases.find(item => String(item?.version || '').replace(/^v/i, '') === cleanTag))
      || data.releases[0];
    if (!release || !Array.isArray(release.patches)) return null;
    const normalized = release.patches
      .filter(patch => patch && patch.hidden !== true)
      .map(normalizeManifestPatch);
    Object.defineProperty(normalized, '_reseamBundle', {
      value: {
        publicKey: String(data.bundle?.public_key || '').trim(),
        downloadUrl: release.download_url || ''
      },
      enumerable: false
    });
    return normalized;
  }
  return null;
}

function resolveSourceReleaseTag(sourceConfig, tag = STATE.patchTag) {
  const releases = STATE.sourceReleases[sourceConfig?.id] || [];
  if (tag === 'latest') {
    return releases.find(release => !release.prerelease && !release.draft)?.tag_name || '';
  }
  if (tag === 'dev' || tag === 'prerelease') {
    return releases.find(release => release.prerelease && !release.draft)?.tag_name || '';
  }
  return String(tag || '').trim();
}

function getSelectedSourceRelease(sourceConfig = STATE.sources.find(source => source.id === STATE.currentSource), tag = STATE.patchTag) {
  if (!sourceConfig || !tag) return null;
  const releases = STATE.sourceReleases[sourceConfig.id] || STATE.patchReleases || [];
  if (tag === 'latest') return releases.find(release => !release.prerelease && !release.draft) || null;
  if (tag === 'dev' || tag === 'prerelease') return releases.find(release => release.prerelease && !release.draft) || null;
  return releases.find(release => (release.tag_name || release.name) === tag && !release.draft) || null;
}

function resolveSourceRegistryBundleId(sourceConfig, tag = STATE.patchTag) {
  if (!sourceConfig) return '';
  const selectedTag = resolveSourceReleaseTag(sourceConfig, tag);
  const catalogTag = sourceConfig.catalogRelease?.tag_name || sourceConfig.catalogRelease?.name || '';
  if (sourceConfig.registryBundleId) {
    return selectedTag && catalogTag && selectedTag === catalogTag
      ? sourceConfig.registryBundleId
      : '';
  }
  if (selectedTag && catalogTag && selectedTag === catalogTag) {
    return sourceConfig.registryFallbackBundleId || '';
  }
  return '';
}

function sourceReleaseManifestUrl(sourceConfig, tag = STATE.patchTag) {
  const release = getSelectedSourceRelease(sourceConfig, tag);
  const assetManifest = Array.isArray(release?.assets)
    ? release.assets.find(asset => /^patches(-list)?\.json$/i.test(String(asset?.name || '')))
    : null;
  if (assetManifest?.browser_download_url) {
    return assetManifest.browser_download_url;
  }
  const repository = String(sourceConfig?.repository || '').trim();
  const resolvedTag = resolveSourceReleaseTag(sourceConfig, tag);
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository) || !resolvedTag) return '';
  const encodedTag = resolvedTag.split('/').map(part => encodeURIComponent(part)).join('/');
  return `https://raw.githubusercontent.com/${repository}/refs/tags/${encodedTag}/patches-list.json`;
}

const inFlightManifestRequests = new Map();

function resolveSourceManifestDescriptor(sourceConfig, requestedTag = STATE.patchTag) {
  const tagText = String(requestedTag || '').trim();
  if (tagText.startsWith('local:') && sourceConfig?.id) {
    const localEntries = typeof getLocalBundlesForSource === 'function'
      ? getLocalBundlesForSource(sourceConfig.id)
      : [];
    const matchedLocal = localEntries.find(item => item.tag === tagText || `local:${item.id}` === tagText);
    const matchedRel = (STATE.sourceReleases[sourceConfig.id] || []).find(rel => rel?.tag_name === tagText && rel?.isLocalBundle);
    const localUrl = matchedLocal?.bundleUrl || matchedRel?.assets?.[0]?.browser_download_url || '';
    if (localUrl) {
      return {
        sourceId: sourceConfig.id,
        registryBundleId: '',
        resolvedTag: tagText,
        releaseManifestUrl: '',
        localBundleUrl: localUrl,
        cacheKey: `local:${localUrl}`,
        storageKey: `${sourceConfig.id}::local:${localUrl}`
      };
    }
  }
  if (sourceConfig?.isLocalBundle && sourceConfig.bundleUrl) {
    return {
      sourceId: sourceConfig.id,
      registryBundleId: '',
      resolvedTag: 'local',
      releaseManifestUrl: '',
      localBundleUrl: sourceConfig.bundleUrl,
      cacheKey: `local:${sourceConfig.bundleUrl}`,
      storageKey: `${sourceConfig.id}::local:${sourceConfig.bundleUrl}`
    };
  }
  const registryBundleId = resolveSourceRegistryBundleId(sourceConfig, requestedTag);
  const resolvedTag = resolveSourceReleaseTag(sourceConfig, requestedTag);
  const releaseManifestUrl = sourceReleaseManifestUrl(sourceConfig, requestedTag);
  if (!sourceConfig?.id || (!releaseManifestUrl && !sourceConfig.manifestUrl && !registryBundleId)) return null;
  const sourceId = sourceConfig.id;
  const cacheKey = registryBundleId
    ? `bundle:${registryBundleId}`
    : releaseManifestUrl
      ? `release:${sourceConfig.repository}@${resolvedTag}`
      : `manifest:${sourceConfig.manifestUrl}`;
  const storageKey = typeof manifestStorageKey === 'function' ? manifestStorageKey(sourceId, cacheKey) : `${sourceId}::${cacheKey}`;
  return { sourceId, registryBundleId, resolvedTag, releaseManifestUrl, cacheKey, storageKey };
}

function hasCachedSourceManifest(sourceConfig, requestedTag = STATE.patchTag) {
  const desc = resolveSourceManifestDescriptor(sourceConfig, requestedTag);
  if (!desc) return false;
  if (STATE.sourceManifestCacheKey[desc.sourceId] === desc.cacheKey
    && Object.prototype.hasOwnProperty.call(STATE.sourceManifestCache, desc.sourceId)) {
    return true;
  }
  const manifestCache = typeof readPersistedManifestCache === 'function' ? readPersistedManifestCache() : {};
  return Array.isArray(manifestCache[desc.storageKey]?.patches);
}

function prefetchSourceManifest(sourceConfig, requestedTag = STATE.patchTag) {
  if (!sourceConfig?.id || !requestedTag) return;
  if (hasCachedSourceManifest(sourceConfig, requestedTag)) return;
  loadSourceManifest(sourceConfig, false, requestedTag).catch(() => null);
}

function commitResolvedManifest(sourceConfig, desc, patches, requestedTag, sourceTag, dataOrigin, syncState) {
  const { sourceId, cacheKey } = desc;
  const normalized = attachReseamMetadata(patches, patches._reseamBundle?.publicKey || '');
  if (normalized._reseamBundle?.publicKey) {
    // Never overwrite an upstream source's pinned public key with a per-source local override bundle's key.
    if (!desc.localBundleUrl || sourceConfig.isLocalBundle) {
      sourceConfig.reseamPublicKey = normalized._reseamBundle.publicKey;
    }
    const matchedRelease = getSelectedSourceRelease(sourceConfig, requestedTag);
    if (matchedRelease) matchedRelease.reseamPublicKey = normalized._reseamBundle.publicKey;
  }
  const packageNames = new Set(extractSupportedApps(normalized).map(app => app.packageName));
  STATE.sourceManifestCache[sourceId] = normalized;
  STATE.sourceManifestCacheKey[sourceId] = cacheKey;
  STATE.sourceManifestStatus[sourceId] = {
    status: 'ready',
    packageNames,
    loading: false,
    sourceTag: sourceTag || desc.resolvedTag,
    dataOrigin,
    syncState
  };
  return normalized;
}

async function loadSourceManifest(sourceConfig, force = false, requestedTag = STATE.patchTag) {
  const desc = resolveSourceManifestDescriptor(sourceConfig, requestedTag);
  if (!desc) return null;
  const { sourceId, registryBundleId, resolvedTag, releaseManifestUrl, cacheKey, storageKey } = desc;
  if (!force
    && STATE.sourceManifestCacheKey[sourceId] === cacheKey
    && Object.prototype.hasOwnProperty.call(STATE.sourceManifestCache, sourceId)) {
    return STATE.sourceManifestCache[sourceId];
  }

  const manifestCache = typeof readPersistedManifestCache === 'function' ? readPersistedManifestCache() : {};
  const persisted = manifestCache[storageKey];
  if (!force && persisted && Array.isArray(persisted.patches)) {
    const patches = attachReseamMetadata(persisted.patches, persisted.reseamPublicKey);
    return commitResolvedManifest(
      sourceConfig,
      desc,
      patches,
      requestedTag,
      persisted.sourceTag || resolvedTag,
      persisted.dataOrigin || 'local-cache',
      'cached'
    );
  }

  const flightKey = `${storageKey}:${force ? 'force' : 'passive'}`;
  if (inFlightManifestRequests.has(flightKey)) return inFlightManifestRequests.get(flightKey);

  const loadToken = (STATE.sourceManifestLoadToken[sourceId] || 0) + 1;
  STATE.sourceManifestLoadToken[sourceId] = loadToken;
  const previousStatus = STATE.sourceManifestStatus[sourceId];
  STATE.sourceManifestStatus[sourceId] = previousStatus?.status === 'ready'
    ? { ...previousStatus, loading: true, metadataError: '' }
    : { status: 'loading', packageNames: new Set(), loading: true };
  const work = (async () => {
  try {
    const targetLocalBundleUrl = desc.localBundleUrl || (sourceConfig?.isLocalBundle ? sourceConfig.bundleUrl : '');
    if (targetLocalBundleUrl) {
      if (!STATE.daemonOnline) {
        throw new Error('Local bundle inspection requires the local device daemon.');
      }
      const res = await fetch(`${STATE.daemonUrl}/api/v1/sources/local-bundle/inspect`, {
        method: 'POST',
        headers: { ...daemonAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ bundleUrl: targetLocalBundleUrl, ensureRuntime: false, force: Boolean(force) })
      });
      const inspectData = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(inspectData.error || `HTTP ${res.status}`);
      if (!inspectData.inspected || !Array.isArray(inspectData.patches) || !inspectData.patches.length) {
        throw new Error(inspectData.message || 'Prepare the engine runtime to inspect this local bundle.');
      }
      const localPatches = inspectData.patches.filter(p => p && p.hidden !== true).map(normalizeManifestPatch);
      const localPubKey = String(inspectData.publicKey || '').trim();
      if (localPubKey) {
        Object.defineProperty(localPatches, '_reseamBundle', {
          value: { publicKey: localPubKey, downloadUrl: targetLocalBundleUrl },
          enumerable: false
        });
      }
      if (STATE.sourceManifestLoadToken[sourceId] !== loadToken) return null;
      const committed = commitResolvedManifest(sourceConfig, desc, localPatches, requestedTag, resolvedTag || 'local', 'local-bundle', 'ready');
      const mc = typeof readPersistedManifestCache === 'function' ? readPersistedManifestCache() : {};
      mc[storageKey] = {
        sourceId,
        cacheKey,
        sourceTag: resolvedTag || 'local',
        dataOrigin: 'local-bundle',
        reseamPublicKey: localPubKey,
        fetchedAt: Date.now(),
        patches: committed
      };
      if (typeof writePersistedManifestCache === 'function') writePersistedManifestCache(mc);
      return committed;
    }
    let data = null;
    let dataOrigin = '';
    const validators = persisted?.sourceUrl
      ? { url: persisted.sourceUrl, etag: persisted.etag || '', lastModified: persisted.lastModified || '' }
      : null;
    if (releaseManifestUrl) {
      data = await fetchManifestWithFallback(releaseManifestUrl, { force, validators });
      if (data?.__rvxNotModified && Array.isArray(persisted?.patches)) {
        dataOrigin = persisted.dataOrigin || 'release-tag';
      } else if (getManifestPatchList(data, resolvedTag)) {
        dataOrigin = 'release-tag';
      }
    }
    if (!data?.__rvxNotModified && !getManifestPatchList(data, resolvedTag) && registryBundleId && STATE.daemonOnline) {
      data = await fetchJsonSafe(`${STATE.daemonUrl}/api/v1/sources/catalog/patches?bundle=${encodeURIComponent(registryBundleId)}${force ? '&fresh=true' : ''}`);
      if (getManifestPatchList(data, resolvedTag)) {
        dataOrigin = 'registry';
      }
    }
    if (!data?.__rvxNotModified && !getManifestPatchList(data, resolvedTag) && !releaseManifestUrl && sourceConfig.manifestUrl) {
      data = await fetchManifestWithFallback(sourceConfig.manifestUrl, { force, validators });
      if (data?.__rvxNotModified && Array.isArray(persisted?.patches)) {
        dataOrigin = persisted.dataOrigin || 'configured-manifest';
      } else if (getManifestPatchList(data, resolvedTag)) {
        dataOrigin = 'configured-manifest';
      }
    }
    if (data?.__rvxNotModified && Array.isArray(persisted?.patches)) {
      if (STATE.sourceManifestLoadToken[sourceId] !== loadToken) return null;
      const patches = attachReseamMetadata(persisted.patches, persisted.reseamPublicKey);
      commitResolvedManifest(sourceConfig, desc, patches, requestedTag, persisted.sourceTag || resolvedTag, dataOrigin, 'not-modified');
      manifestCache[storageKey] = {
        ...persisted,
        fetchedAt: Date.now(),
        etag: data.etag || persisted.etag || '',
        lastModified: data.lastModified || persisted.lastModified || ''
      };
      if (typeof writePersistedManifestCache === 'function') writePersistedManifestCache(manifestCache);
      return patches;
    }
    const patches = getManifestPatchList(data, resolvedTag);
    if (!patches) throw new Error(`Release metadata for ${resolvedTag || STATE.patchTag || ''} could not be verified`);
    // A slower request for the same source must never overwrite a newer tag.
    if (STATE.sourceManifestLoadToken[sourceId] !== loadToken) return null;
    const fetchMeta = data?._rvxFetchMeta || {};
    commitResolvedManifest(sourceConfig, desc, patches, requestedTag, resolvedTag, dataOrigin, fetchMeta.syncState || 'fresh');
    manifestCache[storageKey] = {
      sourceId,
      cacheKey,
      sourceTag: resolvedTag,
      dataOrigin,
      reseamPublicKey: patches._reseamBundle?.publicKey || '',
      fetchedAt: Date.now(),
      etag: fetchMeta.etag || '',
      lastModified: fetchMeta.lastModified || '',
      sourceUrl: fetchMeta.sourceUrl || '',
      patches
    };
    if (typeof writePersistedManifestCache === 'function') writePersistedManifestCache(manifestCache);
    return patches;
  } catch (error) {
    if (STATE.sourceManifestLoadToken[sourceId] !== loadToken) return null;
    const isBackgroundLocalOverride = Boolean(desc.localBundleUrl && !sourceConfig.isLocalBundle && requestedTag !== STATE.patchTag);
    if (isBackgroundLocalOverride) {
      STATE.sourceManifestStatus[sourceId] = previousStatus || { status: 'idle', packageNames: new Set(), loading: false };
      return null;
    }
    delete STATE.sourceManifestCache[sourceId];
    delete STATE.sourceManifestCacheKey[sourceId];
    STATE.sourceManifestStatus[sourceId] = previousStatus?.status === 'ready'
      ? { ...previousStatus, loading: false, metadataError: error.message }
      : { status: 'error', packageNames: new Set(), loading: false, error: error.message };
    return null;
  }
  })();
  inFlightManifestRequests.set(flightKey, work);
  try { return await work; } finally { inFlightManifestRequests.delete(flightKey); }
}

function registrySourceDisplayName(rawName, repository) {
  const owner = String(repository || '').split('/')[0] || 'Community';
  const value = String(rawName || repository?.split('/').pop() || '')
    .replace(/[-_]+/g, ' ')
    .replace(/\bmorphe\b/ig, '')
    .replace(/\bpatches?\b/ig, '')
    .replace(/\s+/g, ' ')
    .trim();
  const distinctName = value || owner;
  const title = distinctName.replace(/\b\w/g, letter => letter.toUpperCase());
  return `${title} Patches`;
}

function isReseamEntry(entry) {
  return String(entry?.bundleFormat || '').toLowerCase() === 'reseam'
    || String(entry?.bundleUrl || entry?.capabilities?.nativeMpp?.url || '').toLowerCase().split(/[?#]/, 1)[0].endsWith('.reseam');
}

function normalizeRegistrySource(entry) {
  if (!entry?.id || !entry?.bundleId || !Array.isArray(entry.packages)) return null;
  const nativeMpp = entry.capabilities?.nativeMpp || {
    available: Boolean(entry.bundleUrl),
    url: entry.bundleUrl || '',
    sha256: entry.sha256 || ''
  };
  const portable = entry.capabilities?.portable || { available: false };
  if (!nativeMpp.available && !portable.available) {
    // Keep discoverable source metadata, but never mark it executable.
    entry.metadataOnly = true;
  }
  const name = registrySourceDisplayName(entry.name, entry.repository);
  const assetName = decodeURIComponent(String(nativeMpp.url || '').split('/').pop() || (isReseamEntry(entry) ? 'patches.reseam' : 'patches.mpp'));
  const release = {
    tag_name: entry.version || 'latest',
    name: entry.version || 'Latest',
    published_at: entry.publishedAt || '',
    prerelease: Boolean(entry.prerelease),
    draft: false,
    body: entry.releaseNotes || '',
    reseamPublicKey: entry.publicKey || '',
    assets: nativeMpp.available ? [{ name: assetName, browser_download_url: nativeMpp.url }] : [],
    capabilities: { nativeMpp, portable }
  };
  return {
    id: `registry-${entry.id}`,
    name,
    repository: entry.repository || '',
    sourceUrl: entry.sourceUrl || '',
    manifestUrl: '',
    registryBundleId: entry.bundleId,
    registryPackages: entry.packages,
    bundleAssetPattern: isReseamEntry(entry) ? '*.reseam,*.mpp' : '*.mpp',
    bundleUrl: nativeMpp.url || null,
    reseamPublicKey: entry.publicKey || '',
    bundleFormat: entry.bundleFormat || (String(nativeMpp.url || '').toLowerCase().endsWith('.reseam') ? 'reseam' : 'morphe'),
    bundleStatus: nativeMpp.available ? 'ready' : 'missing',
    releaseStatus: 'ready',
    defaultReleaseType: entry.prerelease ? 'dev' : 'latest',
    isDefault: false,
    isPreinstalled: true,
    isDiscovered: true,
    badge: 'Registry',
    avatarText: name.slice(0, 2).toUpperCase(),
    avatarGradient: 'linear-gradient(135deg, #475569 0%, #1E293B 100%)',
    description: entry.description || `Verified Morphe source from ${entry.sourceUrl || entry.repository}`,
    registryPatchCount: entry.patchCount || 0,
    iconUrl: entry.iconUrl || entry.ownerAvatarUrl || null,
    catalogRelease: release,
    capabilities: { nativeMpp, portable }
  };
}

function mergeRegistryCatalogSources(baseSources, registryData) {
  const knownSources = new Map(baseSources
    .map(source => [String(source.repository || source.sourceUrl || '').toLowerCase(), source])
    .filter(([key]) => Boolean(key)));
  const discoveredSources = [];
  (Array.isArray(registryData?.sources) ? registryData.sources : [])
    .map(normalizeRegistrySource)
    .filter(Boolean)
    .forEach(source => {
      const key = String(source.repository || source.sourceUrl || '').toLowerCase();
      if (!key) return;
      const existing = knownSources.get(key);
      if (existing) {
        existing.catalogRelease = source.catalogRelease;
        existing.registryFallbackBundleId = source.registryBundleId;
        existing.registryFallbackBundleUrl = source.bundleUrl;
        existing.registryPackages = source.registryPackages;
        existing.iconUrl = existing.iconUrl || source.iconUrl;
        existing.capabilities = source.capabilities;
        return;
      }
      knownSources.set(key, source);
      discoveredSources.push(source);
    });
  return [...baseSources, ...discoveredSources];
}

function applyRegistryCatalogUpdate(registryData, { render = true, refreshAppMetadata = true } = {}) {
  if (!registryData?.sources || !Array.isArray(STATE.sources) || STATE.sources.length === 0) return;
  const isPatchingOrBeyond = STATE.activeScreen === 'progress' || STATE.wizardStep > 2 || STATE.channelLoading;
  const preserveActiveSource = Boolean(STATE.wizardStep === 2 && STATE.currentSource && STATE.patchTag);
  const baseSources = STATE.sources.filter(source => !source.isDiscovered);
  STATE.sources = mergeRegistryCatalogSources(baseSources, registryData);
  STATE.registryApps = getCachedRegistryAppMetadata(registryData.apps);

  STATE.sources.forEach(source => {
    if (!Array.isArray(source.registryPackages)) return;
    if (!(preserveActiveSource && source.id === STATE.currentSource && STATE.sourceManifestStatus[source.id]?.status === 'ready')) {
      STATE.sourceManifestStatus[source.id] = {
        status: 'ready',
        packageNames: new Set(source.registryPackages)
      };
    }
    if (typeof mergeCatalogReleaseIntoHistory === 'function') {
      mergeCatalogReleaseIntoHistory(source);
    }
    const keepTag = (isPatchingOrBeyond || preserveActiveSource) && source.id === STATE.currentSource && STATE.patchTag ? STATE.patchTag : null;
    refreshSourceBundleAvailability(source, keepTag);
  });

  if (STATE.currentSource && !isPatchingOrBeyond && !STATE.sources.some(source => source.id === STATE.currentSource)) {
    STATE.currentSource = null;
  }
  STATE.availableApps = getAllSupportedApps();

  if (render && !isPatchingOrBeyond) {
    if (STATE.wizardStep === 1 && typeof renderWizardAppStep === 'function') {
      renderWizardAppStep();
    } else if (STATE.wizardStep === 2 && typeof renderWizardSourceStep === 'function') {
      renderWizardSourceStep();
    }
  }
  if (refreshAppMetadata && !isPatchingOrBeyond) setTimeout(() => { refreshRegistryAppMetadata(true); }, 0);
}

function sourceBundlePatterns(sourceConfig) {
  return String(sourceConfig?.bundleAssetPattern || '*.mpp')
    .toLowerCase()
    .split(',')
    .map(part => part.trim())
    .filter(Boolean);
}

function sourceBundlePattern(sourceConfig) {
  return sourceBundlePatterns(sourceConfig)[0] || '*.mpp';
}

function isSupportedBundlePattern(pattern) {
  return pattern === '*.mpp' || pattern === '*.reseam';
}

function assetMatchesBundlePattern(assetName, pattern) {
  const name = String(assetName || '').toLowerCase();
  if (pattern === '*.reseam') return name.endsWith('.reseam');
  if (pattern === '*.mpp') return name.endsWith('.mpp');
  return false;
}

function sourceReleaseBundleAsset(sourceConfig, release) {
  if (!release || !Array.isArray(release.assets)) return null;
  if (release.isLocalBundle && release.assets[0]?.browser_download_url) {
    return release.assets[0];
  }
  const patterns = sourceBundlePatterns(sourceConfig).filter(isSupportedBundlePattern);
  for (const pattern of patterns) {
    const found = release.assets.find(asset => assetMatchesBundlePattern(asset?.name, pattern));
    if (found) return found;
  }
  return null;
}

function getReleaseEngineFormat(sourceConfig = null, release = null) {
  const source = sourceConfig || STATE.sources?.find(item => item.id === STATE.currentSource);
  const targetRelease = release || STATE.selectedRelease || (typeof getSelectedSourceRelease === 'function' ? getSelectedSourceRelease(source, STATE.patchTag) : null);
  const asset = sourceReleaseBundleAsset(source, targetRelease);
  const url = String(asset?.browser_download_url || source?.bundleUrl || '').toLowerCase().split(/[?#]/, 1)[0];
  if (targetRelease?.isLocalBundle) {
    if (url.endsWith('.reseam') || String(targetRelease.localBundleFormat || '').toLowerCase() === 'reseam') return 'reseam';
    return 'morphe';
  }
  if (url.endsWith('.reseam') || targetRelease?.reseamPublicKey) return 'reseam';
  if (source?.bundleFormat === 'reseam' && !url.endsWith('.mpp')) return 'reseam';
  return 'morphe';
}

function getActivePatchEngine() {
  return getReleaseEngineFormat();
}

function resolveSourceBundleUrl(sourceConfig, tag = 'latest') {
  const releases = STATE.sourceReleases[sourceConfig?.id] || [];
  const candidates = tag === 'dev' || tag === 'prerelease'
    ? releases.filter(release => release.prerelease && !release.draft)
    : tag === 'latest'
      ? releases.filter(release => !release.prerelease && !release.draft)
      : releases.filter(release => release.tag_name === tag && !release.draft);
  const release = candidates.find(item => sourceReleaseBundleAsset(sourceConfig, item));
  return sourceReleaseBundleAsset(sourceConfig, release)?.browser_download_url || null;
}

function refreshSourceBundleAvailability(sourceConfig, tag = null) {
  if (!sourceConfig) return null;
  if (sourceConfig.isLocalBundle && sourceConfig.bundleUrl) {
    sourceConfig.bundleStatus = 'ready';
    return sourceConfig.bundleUrl;
  }
  if (tag && String(tag).startsWith('local:')) {
    const localUrl = resolveSourceBundleUrl(sourceConfig, tag);
    sourceConfig.bundleUrl = localUrl;
    sourceConfig.bundleStatus = localUrl ? 'ready' : 'missing';
    return localUrl;
  }
  const patterns = sourceBundlePatterns(sourceConfig);
  if (!patterns.some(isSupportedBundlePattern)) {
    sourceConfig.bundleStatus = 'unsupported';
    sourceConfig.bundleUrl = null;
    return null;
  }

  const releases = STATE.sourceReleases[sourceConfig.id] || [];
  const hasBundleRelease = releases.some(release => sourceReleaseBundleAsset(sourceConfig, release));
  const catalogFallbackUrl = sourceConfig.registryFallbackBundleUrl
    || sourceReleaseBundleAsset(sourceConfig, sourceConfig.catalogRelease)?.browser_download_url
    || null;
  if (!hasBundleRelease && sourceConfig.releaseStatus === 'error') {
    sourceConfig.bundleStatus = 'unverified';
    sourceConfig.bundleUrl = null;
    return null;
  }
  const selectedTag = tag || (sourceConfig.defaultReleaseType === 'dev' ? 'dev' : 'latest');
  const selectedBundleUrl = resolveSourceBundleUrl(sourceConfig, selectedTag);
  // Once the user selects a specific channel/tag, never silently substitute a
  // different release. Compatibility must describe the bundle that will run.
  sourceConfig.bundleUrl = tag
    ? selectedBundleUrl
    : selectedBundleUrl || resolveSourceBundleUrl(sourceConfig, 'latest') || resolveSourceBundleUrl(sourceConfig, 'dev') || catalogFallbackUrl;
  sourceConfig.bundleStatus = tag
    ? (selectedBundleUrl ? 'ready' : 'missing')
    : (sourceConfig.bundleUrl && (hasBundleRelease || catalogFallbackUrl) ? 'ready' : 'missing');
  return sourceConfig.bundleUrl;
}
