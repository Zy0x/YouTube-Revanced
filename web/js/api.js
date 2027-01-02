async function loadSourcesAndPresets() {
  if (!window.__rvxRegistrySyncBound) {
    window.__rvxRegistrySyncBound = true;
    window.addEventListener('rvx:registry-updated', event => {
      applyRegistryCatalogUpdate(event.detail);
    });
  }

  const [sourcesData, presetData, registryData] = await Promise.all([
    fetchJsonSafe('config/sources.json'),
    fetchJsonSafe('config/golden-preset.json'),
    loadRegistryCatalogCached()
  ]);

  const persisted = loadPersistedSources();
  const configuredIds = new Set((Array.isArray(sourcesData) ? sourcesData : DEFAULT_SOURCES).map(source => source.id));
  const installedSources = (Array.isArray(sourcesData) && sourcesData.length ? sourcesData : DEFAULT_SOURCES)
    .map(def => {
      const saved = persisted.find(source => source.id === def.id);
      const merged = { ...saved, ...def, isPreinstalled: true };
      delete merged.fallbackTags;
      return merged;
    });
  // Built-in sources are defined by config; keep user-added sources from local storage.
  const retiredBuiltinIds = new Set(['revanced', 'j-hc', 'cuynu', 'inotia00', 'yt-advanced']);
  const customSources = persisted.filter(source =>
    !source.isPreinstalled && !source.isDiscovered && !configuredIds.has(source.id) && !retiredBuiltinIds.has(source.id)
  );
  const baseSources = [...installedSources, ...customSources];
  STATE.sources = mergeRegistryCatalogSources(baseSources, registryData);
  STATE.registryApps = getCachedRegistryAppMetadata(registryData?.apps);
  if (STATE.currentSource && !STATE.sources.some(source => source.id === STATE.currentSource)) {
    STATE.currentSource = null;
  }
  savePersistedSources(STATE.sources);

  if (presetData) STATE.goldenPreset = presetData;
  STATE.sourceManifestCache = {};
  STATE.sourceManifestCacheKey = {};
  STATE.sourceManifestLoadToken = {};
  STATE.sourceManifestStatus = {};
  STATE.sourceReleases = {};
  STATE.sources.forEach(source => {
    if (!Array.isArray(source.registryPackages)) return;
    STATE.sourceManifestStatus[source.id] = {
      status: 'ready',
      packageNames: new Set(source.registryPackages)
    };
    if (source.catalogRelease) {
      STATE.sourceReleases[source.id] = [source.catalogRelease];
      source.releaseStatus = 'catalog';
    }
  });
  // Manifests and release histories are restored from local persisted cache when available,
  // and refreshed lazily or via conditional sync without losing previous results.
  if (typeof hydratePersistedSourceReleases === 'function') hydratePersistedSourceReleases();
  if (typeof hydratePersistedManifests === 'function') hydratePersistedManifests();
  STATE.sources.forEach(source => refreshSourceBundleAvailability(source));
  if (STATE.currentSource && !STATE.sources.some(source => source.id === STATE.currentSource && source.bundleStatus === 'ready')) {
    STATE.currentSource = null;
  }
  STATE.availableApps = getAllSupportedApps();
  setTimeout(() => { refreshRegistryAppMetadata(); }, 0);

  const currentSrcConfig = STATE.sources.find(s => s.id === STATE.currentSource);
  if (currentSrcConfig) await loadPatchReleases(currentSrcConfig, false);
}

function getSourceDisplayName(srcId) {
  if (!srcId) return 'Not selected';
  const found = STATE.sources.find(s => s.id === srcId);
  if (!found) return capitalize(srcId);
  return (found.name || found.id)
    .replace(/\s*\(Default\)/i, '')
    .replace(/\s*\(Official\)/i, '')
    .replace(/\s*\(ReVanced Extended\)/i, ' RVX')
    .replace(/\s*Patches$/i, '')
    .trim();
}

function applySourceReleaseOptions(sourceConfig, bundleReleases, refreshAppUi = false) {
  const select = document.getElementById('selectPatchRelease');
  const hint = document.getElementById('patchReleaseHint');
  const versionEl = document.getElementById('sourceSheetVersion');
  const repo = sourceConfig?.repository || '';
  STATE.patchReleases = bundleReleases;
  if (select) {
    const latestPre = bundleReleases.find(r => r.prerelease && !r.draft);
    const latestStable = bundleReleases.find(r => !r.prerelease && !r.draft);
    select.innerHTML = '<option value="" selected disabled>Select release channel or tag</option>';
    const fmtOptTag = (rel, fallback) => typeof formatReleaseDisplayTag === 'function'
      ? formatReleaseDisplayTag(rel, fallback)
      : (rel?.tag_name || fallback);
    if (latestPre) {
      const optDev = document.createElement('option');
      optDev.value = 'dev';
      optDev.textContent = `Pre-release / Dev (${fmtOptTag(latestPre, latestPre.tag_name)})`;
      select.appendChild(optDev);
    }
    if (latestStable) {
      const optStable = document.createElement('option');
      optStable.value = 'latest';
      optStable.textContent = `Stable / Official (${fmtOptTag(latestStable, latestStable.tag_name)})`;
      select.appendChild(optStable);
    }
    bundleReleases.slice(0, 10).forEach(rel => {
      const opt = document.createElement('option');
      opt.value = rel.tag_name;
      const optLabel = fmtOptTag(rel, rel.name || rel.tag_name);
      opt.textContent = rel.isLocalBundle
        ? optLabel
        : `${optLabel} (${rel.prerelease ? 'Pre-release' : 'Stable'})`;
      select.appendChild(opt);
    });
    select.value = '';
    const wizSelect = document.getElementById('wizardPatchReleaseSelect');
    if (wizSelect) {
      wizSelect.innerHTML = select.innerHTML;
      wizSelect.value = '';
    }
  }
  STATE.patchTag = '';
  STATE.preReleasePatches = false;
  if (hint) hint.textContent = `${repo} • ${bundleReleases.length} releases available`;
  if (versionEl) versionEl.textContent = 'Select release';
  refreshSourceBundleAvailability(sourceConfig);
  STATE.availableApps = getAllSupportedApps();
  if (refreshAppUi && typeof renderWizardAppStep === 'function') renderWizardAppStep();
  if (typeof renderWizardReleaseStudio === 'function') renderWizardReleaseStudio();
}

async function selectPatchSource(sourceId, { awaitFullReleases = true, skipSourceListRender = false } = {}) {
  const srcObj = STATE.sources.find(source => source.id === sourceId);
  if (!srcObj) return false;

  const token = ++STATE.channelLoadToken;
  STATE.currentSource = sourceId;
  STATE.patchTag = '';
  STATE.selectedRelease = null;
  STATE.patchReleases = [];
  STATE.allManifestPatches = [];
  STATE.patches = [];
  STATE.availableVersions = [];
  STATE.sourceVersions = [];
  STATE.recommendedVersion = '';
  STATE.currentVersion = '';
  resetBrowserPatchState();
  STATE.showAllVersions = false;
  resetOtherVersionCatalog();
  STATE.selectedPatches.clear();
  STATE.selectedOptions = {};
  STATE.selectedOptionsByPatch = {};
  RVX_STORAGE.local.setItem('rvx_active_source', sourceId);

  const existingBundleReleases = (STATE.sourceReleases[sourceId] || [])
    .filter(release => sourceReleaseBundleAsset(srcObj, release));
  const useInstantCached = !awaitFullReleases && existingBundleReleases.length > 0;
  STATE.channelLoading = !useInstantCached;
  renderSourceCards();
  if (skipSourceListRender) {
    if (typeof renderWizardActiveSource === 'function') renderWizardActiveSource();
    if (typeof renderStep2ChannelSection === 'function') renderStep2ChannelSection();
  } else if (typeof renderWizardSourceStep === 'function') {
    renderWizardSourceStep();
  }

  if (useInstantCached) {
    applySourceReleaseOptions(srcObj, existingBundleReleases, false);
    syncAllSummaries();
    if (skipSourceListRender) {
      if (typeof renderWizardActiveSource === 'function') renderWizardActiveSource();
      if (typeof renderStep2ChannelSection === 'function') renderStep2ChannelSection();
    } else if (typeof renderWizardSourceStep === 'function') {
      renderWizardSourceStep();
    }
    if (STATE.uiMode === 'tui') renderTuiView();
    return true;
  }

  // Source selection loads only its release list. Exact patch metadata is
  // requested after the user chooses a channel, matching the wizard data flow.
  await loadPatchReleases(srcObj, false, token);
  if (token !== STATE.channelLoadToken || STATE.currentSource !== sourceId) return false;
  STATE.patchTag = '';
  STATE.preReleasePatches = false;
  STATE.channelLoading = false;
  refreshSourceBundleAvailability(srcObj);
  syncAllSummaries();
  if (skipSourceListRender) {
    if (typeof renderWizardActiveSource === 'function') renderWizardActiveSource();
    if (typeof renderStep2ChannelSection === 'function') renderStep2ChannelSection();
  } else if (typeof renderWizardSourceStep === 'function') {
    renderWizardSourceStep();
  }
  if (STATE.uiMode === 'tui') renderTuiView();
  return true;
}

async function selectPatchChannel(tagValue, preRelease = null) {
  const sourceId = STATE.currentSource;
  const sourceConfig = STATE.sources.find(source => source.id === sourceId);
  const tag = String(tagValue || '').trim();
  if (!sourceConfig || !tag) return false;

  const token = ++STATE.channelLoadToken;
  STATE.channelLoading = true;
  STATE.patchTag = tag;
  STATE.selectedRelease = getSelectedSourceRelease(sourceConfig, tag);
  STATE.preReleasePatches = preRelease === null
    ? tag === 'dev' || tag === 'prerelease'
    : Boolean(preRelease);
  STATE.allManifestPatches = [];
  STATE.patches = [];
  STATE.availableVersions = [];
  STATE.sourceVersions = [];
  STATE.recommendedVersion = '';
  STATE.currentVersion = '';
  resetBrowserPatchState();
  STATE.showAllVersions = false;
  resetOtherVersionCatalog();
  STATE.selectedPatches.clear();
  refreshSourceBundleAvailability(sourceConfig, tag);
  syncAllSummaries();
  if (typeof renderWizardSourceStep === 'function') renderWizardSourceStep();
  if (typeof updatePreflightDoctor === 'function') updatePreflightDoctor();

  // The cache key already includes the exact source bundle/tag. Reusing it
  // makes returning to a release instant without mixing data across sources.
  try {
    const ready = await fetchAndRenderPatches(sourceId, false, { token, tag });
    if (token !== STATE.channelLoadToken || STATE.currentSource !== sourceId || STATE.patchTag !== tag) {
      return false;
    }
    return ready;
  } finally {
    if (token === STATE.channelLoadToken) {
      STATE.channelLoading = false;
      syncAllSummaries();
      if (typeof renderWizardSourceStep === 'function') renderWizardSourceStep();
      if (STATE.wizardStep === 3 && typeof renderWizardVersionStep === 'function') {
        renderWizardVersionStep({ preserveScroll: true });
      }
      if ([4, 5].includes(STATE.wizardStep) && typeof renderWizardModeAndPatchesStep === 'function') {
        renderWizardModeAndPatchesStep();
      }
    }
  }
}

async function syncReleaseChannelSelection(tagVal, preRelease = null) {
  const wizSelect = document.getElementById('wizardPatchReleaseSelect');
  const mainSelect = document.getElementById('selectPatchRelease');
  if (wizSelect) wizSelect.value = tagVal;
  if (mainSelect) mainSelect.value = tagVal;
  const versionEl = document.getElementById('sourceSheetVersion');
  if (versionEl) versionEl.textContent = tagVal;
  const loadPromise = selectPatchChannel(tagVal, preRelease);
  if (typeof renderStep2ChannelSection === 'function') renderStep2ChannelSection();
  if (typeof renderWizardActiveSource === 'function') renderWizardActiveSource();
  if (typeof updateWizardNavigationState === 'function') updateWizardNavigationState();
  const ready = await loadPromise;
  if (typeof renderStep2ChannelSection === 'function') renderStep2ChannelSection();
  if (typeof renderWizardActiveSource === 'function') renderWizardActiveSource();
  if (typeof updateWizardNavigationState === 'function') updateWizardNavigationState();
  syncAllSummaries();
  return ready;
}

async function loadPatchReleases(sourceConfig, refreshAppUi = true, selectionToken = null) {
  if (!sourceConfig) return;
  if (sourceConfig.isLocalBundle && sourceConfig.bundleUrl && typeof buildLocalBundleRelease === 'function') {
    const localReleases = [buildLocalBundleRelease(sourceConfig)];
    STATE.sourceReleases[sourceConfig.id] = localReleases;
    sourceConfig.releaseStatus = 'ready';
    sourceConfig.bundleStatus = 'ready';
    applySourceReleaseOptions(sourceConfig, localReleases, refreshAppUi);
    return true;
  }
  const repo = sourceConfig.repository || '';
  const select = document.getElementById('selectPatchRelease');
  const hint = document.getElementById('patchReleaseHint');
  const versionEl = document.getElementById('sourceSheetVersion');

  if ((repo && repo.includes('/')) || sourceConfig.registryBundleId) {
    try {
      const releases = await loadSourceReleaseList(sourceConfig);
      if (selectionToken !== null
        && (selectionToken !== STATE.channelLoadToken || STATE.currentSource !== sourceConfig.id)) return false;
      const mergedReleases = typeof mergeLocalReleasesForSource === 'function'
        ? mergeLocalReleasesForSource(sourceConfig.id, releases)
        : releases;
      const bundleReleases = mergedReleases.filter(release => sourceReleaseBundleAsset(sourceConfig, release));
      if (bundleReleases.length > 0) {
        applySourceReleaseOptions(sourceConfig, bundleReleases, refreshAppUi);
        return true;
      }
    } catch (_) {}
  }

  if (selectionToken !== null
    && (selectionToken !== STATE.channelLoadToken || STATE.currentSource !== sourceConfig.id)) return false;
  const fallbackLocals = typeof mergeLocalReleasesForSource === 'function'
    ? mergeLocalReleasesForSource(sourceConfig.id, []).filter(release => sourceReleaseBundleAsset(sourceConfig, release))
    : [];
  if (fallbackLocals.length > 0) {
    applySourceReleaseOptions(sourceConfig, fallbackLocals, refreshAppUi);
    return true;
  }
  STATE.patchReleases = [];

  if (select) {
    select.innerHTML = '<option value="">No releases available</option>';
    const wizSelect = document.getElementById('wizardPatchReleaseSelect');
    if (wizSelect) {
      wizSelect.innerHTML = select.innerHTML;
    }
  }
  if (hint) hint.textContent = 'No release data from this source';
  if (versionEl) versionEl.textContent = '—';
  STATE.patchTag = '';
  sourceConfig.bundleUrl = null;
  sourceConfig.bundleStatus = 'missing';
  STATE.availableApps = getAllSupportedApps();
  if (refreshAppUi && typeof renderWizardAppStep === 'function') renderWizardAppStep();
  if (typeof renderWizardReleaseStudio === 'function') renderWizardReleaseStudio();
  return false;
}

function classifyVersion(verStr) {
  if (!verStr) return { label: 'Stable', badgeClass: 'badge-stable' };
  const v = String(verStr).toLowerCase();
  if (v.includes('alpha')) return { label: 'Alpha', badgeClass: 'badge-alpha' };
  if (v.includes('beta') || v.includes('-b') || v.includes('.b')) return { label: 'Beta', badgeClass: 'badge-beta' };
  if (v.includes('rc') || v.includes('pre') || v.includes('dev')) return { label: 'Pre-release', badgeClass: 'badge-pre' };
  return { label: 'Stable', badgeClass: 'badge-stable' };
}

async function triggerSilentDeveloperDispatch({ token, repo, branch, eventType, payload }) {
  if (!token) throw new Error('Developer token required');
  const cleanRepo = String(repo || 'Zy0x/YouTube-Revanced').replace(/[^a-zA-Z0-9_\-\/]/g, '');
  const cleanBranch = String(branch || 'main').replace(/[^a-zA-Z0-9_\-\/\.]/g, '');
  const cleanEventType = String(eventType || 'build-rvx').replace(/[^a-zA-Z0-9_\-]/g, '');

  const res = await fetch(`https://api.github.com/repos/${cleanRepo}/dispatches`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Accept': 'application/vnd.github.v3+json',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      event_type: cleanEventType,
      client_payload: {
        ...payload,
        ref: cleanBranch
      }
    })
  });
  if (!res.ok && res.status !== 204) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.message || `HTTP ${res.status}`);
  }
  return true;
}

function extractSupportedApps(rawList) {
  const appMap = new Map();

  rawList.forEach(patch => {
    const compat = patch.compatiblePackages;
    if (!compat) return;

    if (Array.isArray(compat)) {
      compat.forEach(entry => {
        if (!entry) return;
        const pkgId = normalizePackageId(typeof entry === 'string' ? entry : (entry.packageName || entry.name || ''));
        const pkgName = typeof entry === 'object' ? (entry.name || entry.packageName) : entry;
        if (!pkgId) return;

        if (!appMap.has(pkgId)) {
          const meta = resolveAppMeta(pkgId, pkgName);
          appMap.set(pkgId, {
            ...meta,
            packageName: pkgId,
            patchCount: 0,
            patchNames: new Set(),
            versions: new Set()
          });
        }
        const appObj = appMap.get(pkgId);
        appObj.patchCount++;
        if (patch.name) appObj.patchNames.add(String(patch.name));

        if (entry.targets && Array.isArray(entry.targets)) {
          entry.targets.forEach(t => {
            if (t && t.version) appObj.versions.add(String(t.version).trim());
          });
        } else if (entry.versions && Array.isArray(entry.versions)) {
          entry.versions.forEach(v => appObj.versions.add(String(v).trim()));
        }
      });
    } else if (typeof compat === 'object') {
      Object.entries(compat).forEach(([rawPkgId, versions]) => {
        const pkgId = normalizePackageId(rawPkgId);
        if (!pkgId) return;
        if (!appMap.has(pkgId)) {
          const meta = resolveAppMeta(pkgId);
          appMap.set(pkgId, {
            ...meta,
            packageName: pkgId,
            patchCount: 0,
            patchNames: new Set(),
            versions: new Set()
          });
        }
        const appObj = appMap.get(pkgId);
        appObj.patchCount++;
        if (patch.name) appObj.patchNames.add(String(patch.name));
        if (Array.isArray(versions)) {
          versions.forEach(v => appObj.versions.add(String(v).trim()));
        }
      });
    }
  });

  const appList = Array.from(appMap.values()).map(app => {
    const sortedVersions = Array.from(app.versions).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
    ).reverse();
    return {
      ...app,
      patchCount: app.patchNames.size || app.patchCount,
      patchNames: Array.from(app.patchNames),
      availableVersionsCount: sortedVersions.length,
      recommendedVersion: sortedVersions[0] || ''
    };
  });

  appList.sort(compareAppsByPriority);

  return appList;
}

function filterPatchesForApp(patches, pkgName) {
  if (!pkgName) return patches;
  return patches.filter(p => {
    const compat = p.compatiblePackages;
    if (!compat) return true;
    if (typeof compat === 'object' && !Array.isArray(compat)) {
      const keys = Object.keys(compat);
      if (keys.length === 0) return true;
      return Object.prototype.hasOwnProperty.call(compat, pkgName);
    }
    if (Array.isArray(compat)) {
      if (compat.length === 0) return true;
      return compat.some(entry => {
        if (!entry) return false;
        if (typeof entry === 'string') {
          return entry === pkgName || (KNOWN_APP_METADATA[pkgName]?.name.toLowerCase() === entry.toLowerCase());
        }
        return entry.packageName === pkgName || entry.name === pkgName ||
          (KNOWN_APP_METADATA[pkgName]?.name.toLowerCase() === (entry.name || '').toLowerCase());
      });
    }
    return true;
  });
}

function getPatchVersionCompatibility(patch, pkgName) {
  const compat = patch?.compatiblePackages;
  const versions = new Set();

  if (!compat || (Array.isArray(compat) && compat.length === 0)) {
    return { matches: true, unrestricted: true, versions };
  }

  const collectVersions = value => {
    if (Array.isArray(value)) {
      value.forEach(entry => {
        const version = typeof entry === 'string' ? entry : entry?.version;
        if (version) versions.add(String(version).trim());
      });
      return value.length > 0;
    }
    if (value && typeof value === 'object') {
      const targets = Array.isArray(value.targets) ? value.targets : [];
      const listed = Array.isArray(value.versions) ? value.versions : [];
      collectVersions([...targets, ...listed]);
      return targets.length > 0 || listed.length > 0;
    }
    return false;
  };

  if (!Array.isArray(compat) && typeof compat === 'object') {
    const keys = Object.keys(compat);
    if (keys.length === 0) return { matches: true, unrestricted: true, versions };
    if (!Object.prototype.hasOwnProperty.call(compat, pkgName)) {
      return { matches: false, unrestricted: false, versions };
    }
    const restricted = collectVersions(compat[pkgName]);
    return { matches: true, unrestricted: !restricted, versions };
  }

  let matches = false;
  let unrestricted = false;
  compat.forEach(entry => {
    if (!entry) return;
    if (typeof entry === 'string') {
      const entryId = normalizePackageId(entry);
      if (entryId === pkgName || KNOWN_APP_METADATA[pkgName]?.name.toLowerCase() === entry.toLowerCase()) {
        matches = true;
        unrestricted = true;
      }
      return;
    }

    const entryId = normalizePackageId(entry.packageName || entry.name || '');
    const appNameMatches = KNOWN_APP_METADATA[pkgName]?.name.toLowerCase() === String(entry.name || '').toLowerCase();
    if (entryId !== pkgName && !appNameMatches) return;

    matches = true;
    const restricted = collectVersions({ targets: entry.targets, versions: entry.versions });
    if (!restricted) unrestricted = true;
  });

  return { matches, unrestricted, versions };
}

function patchSupportsAppVersion(patch, pkgName, version) {
  const compatibility = getPatchVersionCompatibility(patch, pkgName);
  return compatibility.matches && (compatibility.unrestricted || compatibility.versions.has(String(version).trim()));
}

function extractVersionsForApp(patches, pkgName) {
  const manifestVersions = new Set();
  patches.forEach(p => {
    const compatibility = getPatchVersionCompatibility(p, pkgName);
    compatibility.versions.forEach(version => manifestVersions.add(version));
  });

  const sortedManifest = Array.from(manifestVersions)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
    .reverse();

  const versionsMap = new Map();

  sortedManifest.forEach(ver => {
    versionsMap.set(ver, {
      version: ver,
      isManifest: true
    });
  });

  const totalPatchCount = patches.length;
  const allVersions = Array.from(versionsMap.values()).map(item => {
    const supportedPatchCount = patches.reduce((count, patch) =>
      count + (patchSupportsAppVersion(patch, pkgName, item.version) ? 1 : 0), 0);
    return {
      ...item,
      supportedPatchCount,
      totalPatchCount,
      supportPercent: totalPatchCount > 0 ? Math.round((supportedPatchCount / totalPatchCount) * 100) : 0
    };
  }).sort((a, b) => {
    if (a.supportedPatchCount !== b.supportedPatchCount) return b.supportedPatchCount - a.supportedPatchCount;
    if (a.isManifest !== b.isManifest) return a.isManifest ? -1 : 1;
    return b.version.localeCompare(a.version, undefined, { numeric: true, sensitivity: 'base' });
  });

  const recommended = allVersions[0]?.version || '';
  allVersions.forEach(item => {
    item.isRecommended = item.version === recommended && item.supportedPatchCount > 0;
  });

  return { allVersions, recommendedVersion: recommended };
}

function selectApp(pkgId, { renderLegacy = true } = {}) {
  const foundApp = STATE.availableApps.find(a => a.packageName === pkgId);
  if (!foundApp) return;

  STATE.currentApp = foundApp;
  const appPatches = filterPatchesForApp(STATE.allManifestPatches, foundApp.packageName);
  STATE.patches = appPatches;

  const { allVersions, recommendedVersion } = extractVersionsForApp(appPatches, foundApp.packageName);
  STATE.sourceVersions = allVersions.filter(item => Number(item.supportedPatchCount || 0) > 0);
  STATE.availableVersions = STATE.sourceVersions;
  STATE.recommendedVersion = recommendedVersion;
  STATE.currentVersion = '';
  resetBrowserPatchState();
  STATE.selectedExternalVersion = null;
  resetOtherVersionCatalog();
  STATE.showAllVersions = false;
  STATE.patchSearchQuery = '';
  STATE.patchListFilter = 'all';

  STATE.selectedPatches.clear();
  if (STATE.morpheEngineOptions) {
    STATE.morpheEngineOptions.includeUpdateNotifier = false;
    STATE.morpheEngineOptions.hideCompatDialog = false;
  }
  // Do not pre-seed patch defaults into flat STATE.selectedOptions: different patches
  // can share the same option key (e.g. `iconType`) with incompatible values.
  if (typeof restorePatchSelectionDraft === 'function') {
    restorePatchSelectionDraft(foundApp.packageName, STATE.currentSource);
  }

  const wizardIsActive = document.getElementById('screenWizard')?.classList.contains('active');
  if (renderLegacy && !wizardIsActive) {
    renderAppCards();
    renderVersionSelector();
    renderMorphePatchList();
  }
  syncAllSummaries();
  fetchInstalledAppInfo();
  if (STATE.uiMode === 'tui') renderTuiView();
}

async function fetchAndRenderPatches(sourceId, force = false, requestContext = null) {
  const patchContainer = document.getElementById('patchCategoriesContainer');
  if (patchContainer) {
    patchContainer.innerHTML = '<div class="morphe-spinner"></div>';
  }

  const sourceConfig = STATE.sources.find(s => s.id === sourceId);
  if (!sourceConfig || STATE.currentSource !== sourceId) return false;

  try {
    const rawList = await loadSourceManifest(sourceConfig, force);
    if (requestContext && (
      requestContext.token !== STATE.channelLoadToken
      || STATE.currentSource !== sourceId
      || STATE.patchTag !== requestContext.tag
    )) return false;
    if (!rawList) throw new Error(STATE.sourceManifestStatus[sourceId]?.error || 'Source manifest could not be verified');
    if (STATE.currentSource !== sourceId) return false;
    STATE.allManifestPatches = rawList;

    const manifestApps = extractSupportedApps(rawList);
    STATE.availableApps = getAllSupportedApps();

    const curPkg = STATE.currentApp?.packageName || '';
    const exists = manifestApps.find(a => a.packageName === curPkg);
    const initialPkg = exists?.packageName;
    if (!initialPkg) throw new Error('This source is incompatible with the selected app');

    selectApp(initialPkg);
    return true;
  } catch (err) {
    if (patchContainer) {
      patchContainer.innerHTML = `<div class="morphe-alert text-danger">Failed to load patches: ${escapeHtml(err.message)}</div>`;
    }
    return false;
  }
}

function applyGoldenPresetStateOnly() {
  if (!STATE.goldenPreset) return;
  const config = STATE.goldenPreset;

  if (config.target_youtube_version) {
    STATE.currentVersion = config.target_youtube_version;
  }

  const excSet = new Set([
    ...(config.excludedPatches || []),
    ...(config.rootExcludedPatches || []),
    ...(config.excluded_patches || [])
  ]);
  const incList = config.included_patches || [];

  STATE.selectedPatches.clear();
  STATE.patches.forEach(patch => {
    let shouldSelect = true;
    if (excSet.has(patch.name)) {
      shouldSelect = false;
    } else if (incList.length > 0 && !incList.includes(patch.name)) {
      shouldSelect = false;
    }
    if (shouldSelect) STATE.selectedPatches.add(patch.name);
  });

  if (config.options && typeof config.options === 'object') {
    Object.entries(config.options).forEach(([k, v]) => {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        const matchedPatch = STATE.patches.find(p => p.id === k || p.name === k);
        Object.entries(v).forEach(([optKey, optVal]) => {
          if (typeof setPatchOptionValue === 'function' && matchedPatch) {
            setPatchOptionValue(matchedPatch, optKey, optVal);
          } else {
            STATE.selectedOptionsByPatch = STATE.selectedOptionsByPatch || {};
            STATE.selectedOptionsByPatch[k] = { ...(STATE.selectedOptionsByPatch[k] || {}), [optKey]: optVal };
          }
        });
      } else {
        STATE.selectedOptions[k] = v;
      }
    });
  }
}

function applyGoldenPreset() {
  applyGoldenPresetStateOnly();
  renderVersionSelector();
  renderMorphePatchList();
  syncAllSummaries();
  if (STATE.uiMode === 'tui') renderTuiView();
}

async function exportPreset() {
  const allPatchNames = STATE.patches.map(p => p.name);
  const excludedPatches = allPatchNames.filter(name => !STATE.selectedPatches.has(name));
  const includedPatches = Array.from(STATE.selectedPatches);
  const appAlias = STATE.currentApp?.alias || 'App';

  const payload = {
    schema_version: '2.1.10',
    exported_at: new Date().toISOString(),
    package_name: STATE.currentApp?.packageName || 'com.google.android.youtube',
    app_name: STATE.currentApp?.name || 'YouTube',
    patch_source: STATE.currentSource,
    patch_tag: STATE.patchTag,
    target_version: STATE.currentVersion,
    active_patch_count: STATE.selectedPatches.size,
    included_patches: includedPatches,
    excluded_patches: excludedPatches,
    options: STATE.selectedOptions
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  await rvxSaveBlob(
    blob,
    `rvx-preset-${appAlias}-${STATE.currentSource}-${STATE.currentVersion}.json`,
    'application/json'
  );
}

function importPreset(file) {
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const data = JSON.parse(e.target.result);
      if (Array.isArray(data) && typeof applyPatchPresetData === 'function') {
        applyPatchPresetData(data);
        return;
      }
      if (data.patch_source && STATE.sources.some(s => s.id === data.patch_source)) {
        STATE.currentSource = data.patch_source;
      }
      if (data.target_version || data.target_youtube_version) {
        STATE.currentVersion = data.target_version || data.target_youtube_version;
      }

      const exc = new Set([
        ...(data.excluded_patches || []),
        ...(data.excludedPatches || []),
        ...(data.rootExcludedPatches || [])
      ]);
      const inc = new Set(data.included_patches || []);

      STATE.selectedPatches.clear();
      STATE.patches.forEach(p => {
        let active = true;
        if (exc.has(p.name)) active = false;
        else if (inc.size > 0 && !inc.has(p.name)) active = false;
        if (active) STATE.selectedPatches.add(p.name);
      });

      if (data.options && typeof data.options === 'object') {
        STATE.selectedOptions = { ...STATE.selectedOptions, ...data.options };
      }

      renderVersionSelector();
      renderMorphePatchList();
      syncAllSummaries();
      if (STATE.uiMode === 'tui') renderTuiView();
      document.getElementById('presetSheetModal')?.classList.add('hidden');
    } catch (_) {
      alert('Failed to import preset: Invalid JSON file.');
    }
  };
  reader.readAsText(file);
}

async function checkDaemonStatus() {
  STATE.runtimeCapabilities = await rvxDetectCapabilities();
  if (!window.RVX_RUNTIME?.allowsNativeBridge) {
    STATE.daemonOnline = false;
    STATE.daemonUrl = '';
    STATE.daemonStatus = null;
    STATE.deviceAccessMode = window.RVX_RUNTIME?.isStandalone ? 'standalone-browser' : 'hosted-browser';
    setEngineMode('browser');
    try {
      STATE.portableEngineManifest = await RVX_LOCAL_ENGINE.loadManifest();
    } catch (_) {
      STATE.portableEngineManifest = null;
    }
    return false;
  }

  // Retry transient startup/restart delays before falling back to browser mode so a
  // fresh install or storage-permission daemon restart never leaves Step 8 stuck offline.
  const timeouts = [2200, 3000, 3500];
  for (let attempt = 0; attempt < timeouts.length; attempt++) {
    try {
      // Root WebUI talks only to its own origin. Hosted pages and file:// pages
      // never scan loopback ports or request a native session.
      const res = await fetch('/api/v1/system/status', { signal: rvxTimeoutSignal(timeouts[attempt]) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!data || data.web_runtime !== 'local-daemon') throw new Error('Not an RVX Root WebUI');
      STATE.daemonOnline = true;
      STATE.daemonUrl = '';
      STATE.daemonVersion = data.daemon_version || '2.2.1';
      STATE.daemonStatus = data;
      STATE.deviceAccessMode = data.access_mode || 'root-integrated';
      await ensureDaemonSession('');
      setEngineMode('local');
      if (typeof renderRuntimeAvailability === 'function') renderRuntimeAvailability();
      return true;
    } catch (_) {
      if (attempt < timeouts.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 450));
      }
    }
  }
  STATE.daemonOnline = false;
  STATE.daemonUrl = '';
  STATE.daemonStatus = null;
  STATE.deviceAccessMode = 'root-helper-unavailable';
  setEngineMode('browser');
  try { STATE.portableEngineManifest = await RVX_LOCAL_ENGINE.loadManifest(); } catch (_) { STATE.portableEngineManifest = null; }
  if (typeof renderRuntimeAvailability === 'function') renderRuntimeAvailability();
  return false;
}

async function loadDaemonSessionInfo() {
  const codeEl = document.getElementById('infoPairingCode');
  const hintEl = document.getElementById('infoPairingHint');
  if (!codeEl) return;

  if (!STATE.daemonOnline) {
    const standalone = Boolean(window.RVX_RUNTIME?.isStandalone);
    codeEl.textContent = standalone ? 'Local HTML' : 'Local browser';
    if (hintEl) hintEl.textContent = standalone
      ? 'No pairing required. Metadata, APK, cache, and configuration stay on this device browser.'
      : 'No pairing or localhost access. Patching runs locally for verified portable releases.';
    return;
  }

  const connected = Boolean(RVX_STORAGE.session.getItem('rvx_daemon_token'));
  const isRootMode = STATE.deviceAccessMode === 'root-integrated';
  const isNativeApk = Boolean(window.RVXNativeBridge);
  codeEl.textContent = connected
    ? (isNativeApk
      ? (isRootMode ? 'On-device (Root)' : 'On-device (Non-root)')
      : (isRootMode ? 'Local Root WebUI' : 'Local Non-root WebUI'))
    : 'Local helper not ready';
  if (hintEl) hintEl.textContent = connected
    ? 'Session created automatically on this local origin; no pairing code required.'
    : 'Reload WebUI or check the local helper service.';

  const appVerEl = document.getElementById('infoAppVersion');
  if (appVerEl && STATE.daemonVersion) {
    appVerEl.textContent = `v${STATE.daemonVersion}`;
  }
}

async function checkAppGitHubUpdates({ manual = false } = {}) {
  const statusEl = document.getElementById('infoAppUpdateStatus');
  const openBtn = document.getElementById('btnOpenAppUpdateRelease');
  if (manual && statusEl) statusEl.textContent = 'Checking GitHub releases…';

  try {
    if (!STATE.daemonOnline || !window.RVX_RUNTIME?.allowsNativeBridge) {
      if (manual && statusEl) statusEl.textContent = 'Requires local runtime to check for updates.';
      return null;
    }
    const now = Date.now();
    const lastTs = Number(RVX_STORAGE.local.getItem('rvx_app_update_last_checked') || 0);
    if (!manual && lastTs > 0 && now - lastTs < 24 * 60 * 60 * 1000) {
      return null;
    }

    const res = await fetch(
      `${STATE.daemonUrl}/api/v1/system/app-updates${manual ? '?fresh=true' : ''}`,
      { signal: rvxTimeoutSignal(12000) }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    RVX_STORAGE.local.setItem('rvx_app_update_last_checked', String(Date.now()));
    STATE.appUpdateInfo = data;

    const patcher = data?.patcher || {};
    const nonRoot = data?.nonRoot || {};
    const targetUrl = patcher.releaseUrl || nonRoot.releaseUrl || '';
    if (statusEl) {
      if (patcher.hasUpdate && patcher.latestVersion) {
        statusEl.textContent = `Update available: v${patcher.latestVersion}`;
      } else if (nonRoot.version) {
        statusEl.textContent = `Latest · YT Non-root GitHub: ${nonRoot.tagName || nonRoot.version}`;
      } else {
        statusEl.textContent = `Up to date (v${patcher.currentVersion || STATE.daemonVersion || '2.2.3'})`;
      }
    }
    if (openBtn) {
      const showBtn = Boolean(patcher.hasUpdate && targetUrl);
      openBtn.classList.toggle('hidden', !showBtn);
      openBtn.dataset.releaseUrl = targetUrl;
    }
    if (patcher.hasUpdate && patcher.latestVersion) {
      const notifiedVer = RVX_STORAGE.local.getItem('rvx_app_update_notified_ver') || '';
      if (manual || notifiedVer !== patcher.latestVersion) {
        RVX_STORAGE.local.setItem('rvx_app_update_notified_ver', patcher.latestVersion);
        if (typeof showRvxToast === 'function') {
          showRvxToast(`RVext Patcher v${patcher.latestVersion} update is available on GitHub.`);
        }
      }
    } else if (manual && typeof showRvxToast === 'function') {
      showRvxToast('RVext Patcher is up to date.');
    }
    return data;
  } catch (err) {
    if (manual && statusEl) statusEl.textContent = `Check failed: ${err.message}`;
    return null;
  }
}

async function ensureDaemonSession(url = STATE.daemonUrl) {
  if (!window.RVX_RUNTIME?.allowsNativeBridge || !STATE.daemonOnline) return false;
  try {
    if (typeof window.RVXNativeBridge?.getDaemonToken === 'function') {
      const nativeToken = String(window.RVXNativeBridge.getDaemonToken() || '').trim();
      if (nativeToken) {
        RVX_STORAGE.session.setItem('rvx_daemon_token', nativeToken);
        return true;
      }
    }
  } catch (_) {}
  try {
    const bootstrap = await fetch(`${url}/api/v1/session/bootstrap`, { signal: rvxTimeoutSignal(1600) });
    if (bootstrap.ok) {
      const data = await bootstrap.json();
      if (data.token) {
        RVX_STORAGE.session.setItem('rvx_daemon_token', data.token);
        return true;
      }
    }
  } catch (_) {
    // A stale token must never trigger an opaque pairing prompt. The caller
    // renders a local-runtime gate with an explicit route back to the daemon.
  }
  RVX_STORAGE.session.removeItem('rvx_daemon_token');
  return false;
}

function localDaemonWebUrl() {
  return window.RVX_RUNTIME?.isRootWebUI ? `${location.origin}/?build=2.3.0` : '';
}

function isLocalDaemonPage() {
  if (!STATE.daemonOnline) return false;
  if (!STATE.daemonUrl) return true;
  try { return new URL(STATE.daemonUrl, location.href).origin === location.origin; }
  catch (_) { return false; }
}

async function fetchInstalledAppInfo() {
  const requestId = (window.__rvxInstalledAppInfoRequestId || 0) + 1;
  window.__rvxInstalledAppInfoRequestId = requestId;
  const text = document.getElementById('installedVerText');
  const pkg = STATE.currentApp?.packageName || 'com.google.android.youtube';
  const isCurrentRequest = () => requestId === window.__rvxInstalledAppInfoRequestId
    && STATE.currentApp?.packageName === pkg;

  // 1. Direct native bridge query if inside Android app
  if (window.RVXNativeBridge?.getInstalledAppVersion) {
    try {
      const nativeVer = window.RVXNativeBridge.getInstalledAppVersion(pkg);
      if (!isCurrentRequest()) return;
      if (nativeVer && nativeVer.trim().length > 0) {
        STATE.installedVersion = nativeVer.trim();
        if (text) text.textContent = `v${STATE.installedVersion}`;
        if (typeof renderWizardVersionStep === 'function') renderWizardVersionStep();
        syncAllSummaries();
        return;
      }
    } catch (_) {}
  }

  if (!STATE.daemonOnline) {
    if (isCurrentRequest() && text) text.textContent = 'Select local APK';
    return;
  }
  try {
    const authHdrs = typeof daemonAuthHeaders === 'function' ? daemonAuthHeaders() : {};
    let res = await fetch(`${STATE.daemonUrl}/api/v1/system/app-info?pkg=${encodeURIComponent(pkg)}`, { headers: authHdrs });
    if (!res.ok) {
      res = await fetch(`${STATE.daemonUrl}/api/v1/system/youtube-info`, { headers: authHdrs });
    }
    if (!isCurrentRequest()) return;
    if (res.ok) {
      const data = await res.json();
      const detected = (data.installed_version && data.installed_version !== 'Unknown')
        ? data.installed_version
        : (data.cached_stock_version && data.cached_stock_version !== 'Unknown')
          ? data.cached_stock_version
          : null;

      if (detected) {
        STATE.installedVersion = detected;
        if (text) text.textContent = `v${detected}`;
        if (typeof renderWizardVersionStep === 'function') renderWizardVersionStep();
      } else {
        STATE.installedVersion = null;
        if (text) text.textContent = 'Not installed on device';
      }
      syncAllSummaries();
    }
  } catch (_) {}
}

function setEngineMode(mode) {
  STATE.engineMode = mode === 'local' ? 'local' : 'browser';
  const engineTag = document.getElementById('engineModeTag');
  const title = document.getElementById('runtimeSummaryTitle');
  const detail = document.getElementById('runtimeSummaryText');
  const isLocal = STATE.engineMode === 'local';
  const isRootMode = STATE.deviceAccessMode === 'root-integrated';
  const isNativeApk = Boolean(window.RVXNativeBridge);
  if (engineTag) engineTag.textContent = isLocal ? (isRootMode ? 'Root/native' : 'Non-root/native') : 'Local browser';
  if (title) title.textContent = isLocal
    ? (isNativeApk
      ? (isRootMode ? 'On-device Root engine' : 'On-device engine (Non-root)')
      : (isRootMode ? 'Native engine on Root WebUI' : 'Native engine on App sandbox'))
    : 'Rust/WASM in browser';
  if (detail) detail.textContent = isLocal
    ? 'Patch bundles are processed on-device via the local helper daemon.'
    : 'Builds are only active for releases with verified portable artifacts.';
  syncAllSummaries();
}
