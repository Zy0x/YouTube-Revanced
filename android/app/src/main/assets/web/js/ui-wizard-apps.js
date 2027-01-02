let wizardAppSearchQuery = '';
let wizardAppSearchEventsBound = false;
let wizardAppSearchToggleBound = false;
let wizardAppSearchTimer = null;
let wizardAppListObserver = null;
let appIconObserver = null;
let homeAppListObserver = null;
const WIZARD_APP_BATCH_SIZE = 32;
const WIZARD_BACK_TO_TOP_IDLE_MS = 1800;
const WIZARD_BACK_TO_TOP_SHOW_DOWN = 440;
const WIZARD_BACK_TO_TOP_SHOW_UP = 280;
const WIZARD_BACK_TO_TOP_HIDE_TOP = 200;
const wizardBackToTopControllers = new Map();
const headerSearchPinnedSteps = new Set();
const headerSearchStepConfigs = new Map();

function resetHeaderSearchPin(step) {
  if (step === undefined) headerSearchPinnedSteps.clear();
  else headerSearchPinnedSteps.delete(step);
}

function syncHeaderSearchToggleForStep({ step, scrollable, anchor, searchInput, query = '', clearButton = null, onClear = null, isActive = null }) {
  const searchToggle = document.getElementById('wizardAppSearchToggle');
  if (!searchToggle) return;
  const activeStep = typeof isActive === 'function' ? isActive() : STATE.wizardStep === step;
  const active = Boolean(activeStep && scrollable && anchor);
  const resolvedClear = clearButton || anchor?.querySelector('.wizard-search-clear-btn');
  const toolsParent = anchor?.closest?.('.patch-curation-tools') || null;
  if (!active) {
    searchToggle.hidden = true;
    searchToggle.classList.remove('has-active-query', 'is-pinned');
    searchToggle.setAttribute('aria-pressed', 'false');
    anchor?.classList.remove('is-search-pinned');
    toolsParent?.classList.remove('is-search-pinned');
    return;
  }
  const config = { step, scrollable, anchor, searchInput, query, clearButton: resolvedClear, onClear, isActive };
  headerSearchStepConfigs.set(step, config);
  if (searchInput && !searchInput.dataset.headerSearchBound) {
    searchInput.dataset.headerSearchBound = '1';
    searchInput.addEventListener('input', () => {
      const latest = headerSearchStepConfigs.get(step);
      if (latest) syncHeaderSearchToggleForStep({ ...latest, query: searchInput.value });
    });
  }
  if (!anchor.classList.contains('is-search-pinned')) {
    anchor.dataset.staticOffsetTop = String(anchor.offsetTop || 0);
  }
  const baseOffset = Number(anchor.dataset.staticOffsetTop ?? anchor.offsetTop ?? 0);
  const threshold = baseOffset + Math.max(40, Math.round((anchor.offsetHeight || 64) * 0.65));
  const restoreThreshold = Math.max(12, threshold - 24);
  const scrollTop = scrollable.scrollTop;
  const pinned = headerSearchPinnedSteps.has(step);
  const hasQuery = Boolean(String(query || searchInput?.value || '').trim());
  const wasVisible = !searchToggle.hidden;
  const shouldShow = pinned || (wasVisible ? scrollTop > restoreThreshold : scrollTop >= threshold);
  anchor.classList.toggle('is-search-pinned', pinned);
  toolsParent?.classList.toggle('is-search-pinned', pinned);
  searchToggle.hidden = !shouldShow;
  searchToggle.classList.toggle('is-pinned', pinned);
  searchToggle.classList.toggle('has-active-query', shouldShow && (pinned || hasQuery));
  searchToggle.setAttribute('aria-pressed', String(pinned));
  if (resolvedClear) {
    resolvedClear.hidden = !(pinned || hasQuery);
    resolvedClear.onclick = event => {
      event.preventDefault();
      event.stopPropagation();
      headerSearchPinnedSteps.delete(step);
      if (searchInput) {
        searchInput.value = '';
        searchInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (typeof onClear === 'function') onClear();
      syncHeaderSearchToggleForStep({ ...config, query: '' });
    };
  }
  searchToggle.onclick = () => {
    headerSearchPinnedSteps.add(step);
    syncHeaderSearchToggleForStep(config);
    requestAnimationFrame(() => searchInput?.focus({ preventScroll: true }));
  };
}

function setWizardBackToTopVisible(fab, visible) {
  if (!fab) return;
  fab.classList.toggle('is-visible', visible);
  fab.setAttribute('aria-hidden', String(!visible));
  fab.tabIndex = visible ? 0 : -1;
  if (!visible && document.activeElement === fab) fab.blur();
}

function clearWizardBackToTopTimer(step) {
  if (step === undefined) {
    wizardBackToTopControllers.forEach(ctrl => {
      if (ctrl.idleTimer) {
        clearTimeout(ctrl.idleTimer);
        ctrl.idleTimer = null;
      }
      ctrl.scrollingToTop = false;
      setWizardBackToTopVisible(ctrl.fab, false);
    });
    return;
  }
  const ctrl = wizardBackToTopControllers.get(step);
  if (!ctrl) return;
  if (ctrl.idleTimer) {
    clearTimeout(ctrl.idleTimer);
    ctrl.idleTimer = null;
  }
  ctrl.scrollingToTop = false;
  setWizardBackToTopVisible(ctrl.fab, false);
}

function scheduleWizardBackToTopIdleHide(ctrl) {
  if (ctrl.idleTimer) {
    clearTimeout(ctrl.idleTimer);
    ctrl.idleTimer = null;
  }
  if (!ctrl.fab) return;
  ctrl.idleTimer = setTimeout(() => {
    ctrl.idleTimer = null;
    if (ctrl.pointerActive || document.activeElement === ctrl.fab) {
      scheduleWizardBackToTopIdleHide(ctrl);
      return;
    }
    setWizardBackToTopVisible(ctrl.fab, false);
  }, WIZARD_BACK_TO_TOP_IDLE_MS);
}

function registerWizardBackToTop({ step, scrollable, fab, onScrollSync = null, isActive = null }) {
  if (!scrollable || !fab) return null;
  let ctrl = wizardBackToTopControllers.get(step);
  if (!ctrl) {
    ctrl = {
      step,
      scrollable,
      fab,
      idleTimer: null,
      pointerActive: false,
      scrollingToTop: false,
      lastScrollTop: scrollable.scrollTop || 0,
      onScrollSync,
      isActive
    };
    wizardBackToTopControllers.set(step, ctrl);

    const sync = (fromScroll = false) => {
      const onTargetStep = typeof ctrl.isActive === 'function' ? ctrl.isActive() : STATE.wizardStep === step;
      if (ctrl.onScrollSync) ctrl.onScrollSync(onTargetStep);
      if (!onTargetStep) {
        clearWizardBackToTopTimer(step);
        ctrl.lastScrollTop = 0;
        return;
      }
      const scrollTop = scrollable.scrollTop;
      const delta = scrollTop - ctrl.lastScrollTop;
      ctrl.lastScrollTop = scrollTop;
      if (scrollTop <= WIZARD_BACK_TO_TOP_HIDE_TOP) {
        clearWizardBackToTopTimer(step);
      } else if (fromScroll && !ctrl.scrollingToTop && delta !== 0) {
        const triggerByUpFlick = delta < -3 && scrollTop >= WIZARD_BACK_TO_TOP_SHOW_UP;
        const triggerByDeepScroll = delta > 0 && scrollTop >= WIZARD_BACK_TO_TOP_SHOW_DOWN;
        if (triggerByUpFlick || triggerByDeepScroll) {
          setWizardBackToTopVisible(fab, true);
          scheduleWizardBackToTopIdleHide(ctrl);
        }
      }
    };
    ctrl.sync = sync;

    scrollable.addEventListener('scroll', () => sync(true), { passive: true });
    fab.addEventListener('pointerdown', () => {
      ctrl.pointerActive = true;
      if (ctrl.idleTimer) { clearTimeout(ctrl.idleTimer); ctrl.idleTimer = null; }
    });
    const releasePointer = () => { ctrl.pointerActive = false; };
    fab.addEventListener('pointerup', releasePointer);
    fab.addEventListener('pointercancel', releasePointer);
    fab.addEventListener('focus', () => {
      if (ctrl.idleTimer) { clearTimeout(ctrl.idleTimer); ctrl.idleTimer = null; }
    });
    fab.addEventListener('blur', () => {
      if (fab.classList.contains('is-visible') && scrollable.scrollTop > WIZARD_BACK_TO_TOP_HIDE_TOP) {
        scheduleWizardBackToTopIdleHide(ctrl);
      }
    });
    fab.addEventListener('click', () => {
      ctrl.pointerActive = false;
      ctrl.scrollingToTop = true;
      clearWizardBackToTopTimer(step);
      ctrl.scrollingToTop = true;
      const reducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
      if (typeof scrollable.scrollTo === 'function') {
        scrollable.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
      } else {
        scrollable.scrollTop = 0;
      }
      setTimeout(() => { ctrl.scrollingToTop = false; }, 650);
    });
  } else {
    ctrl.scrollable = scrollable;
    ctrl.fab = fab;
    if (onScrollSync) ctrl.onScrollSync = onScrollSync;
    if (isActive !== undefined) ctrl.isActive = isActive;
  }
  return ctrl;
}

function renderAppIcon(app) {
  const packageName = String(app?.packageName || '').trim();
  const iconUrl = app?.iconUrl || `${STATE.daemonUrl}/api/v1/apps/icon?package=${encodeURIComponent(packageName)}`;
  return `
    <div class="yt-card-icon app-icon-shell" style="background:${app?.accentColor || '#273244'};">
      <span class="app-icon-fallback" aria-hidden="true">${app?.iconSvg || GENERIC_APP_SVG}</span>
      <img class="app-icon-image" data-app-icon data-src="${escapeHtml(iconUrl)}" alt="" loading="lazy" decoding="async">
    </div>
  `;
}

function formatAppCoverage(app) {
  const sourceCount = app?.sourcesCount || 1;
  if (app?.catalogCoverageUnknown) return `${sourceCount} patch sources`;
  return `${app?.patchCount || 0} patches • ${sourceCount} sources`;
}

function hydrateAppIcons(root) {
  if (!appIconObserver && 'IntersectionObserver' in window) {
    appIconObserver = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        const image = entry.target;
        appIconObserver.unobserve(image);
        if (image.dataset.src) {
          image.src = image.dataset.src;
          delete image.dataset.src;
        }
      });
    }, { rootMargin: '120px 0px' });
  }

  root.querySelectorAll('img[data-app-icon][data-src]').forEach(image => {
    const settle = () => {
      if (image.complete && image.naturalWidth > 0) {
        image.closest('.app-icon-shell')?.classList.add('has-image');
      } else if (image.complete) {
        image.remove();
      }
    };
    image.addEventListener('load', settle, { once: true });
    image.addEventListener('error', () => image.remove(), { once: true });
    if (appIconObserver) {
      appIconObserver.observe(image);
    } else {
      image.src = image.dataset.src;
      delete image.dataset.src;
    }
  });
}

function createWizardAppCard(app) {
  const appGrid = document.getElementById('wizardAppsGrid');
  const isSelected = STATE.currentApp && STATE.currentApp.packageName === app.packageName;
  const isConfigured = isAppConfigured(app.packageName);
  const card = document.createElement('div');
  card.className = `morphe-app-card ${isSelected ? 'active-app' : ''}`;
  card.setAttribute('role', 'radio');
  card.dataset.packageName = app.packageName;
  card.setAttribute('aria-checked', isSelected ? 'true' : 'false');
  card.setAttribute('aria-label', app.name);
  card.tabIndex = 0;

  card.innerHTML = `
    ${renderAppIcon(app)}
    <div class="yt-card-text">
      <div style="display: flex; align-items: center; gap: 8px;">
        <h3 class="yt-card-title">${escapeHtml(app.name)}</h3>
        ${isConfigured ? '<span class="badge-configured">Configured</span>' : ''}
      </div>
      <p class="yt-card-sub">${formatAppCoverage(app)}</p>
    </div>
    <span class="app-card-selection" aria-hidden="true"></span>
  `;

  card.addEventListener('click', async () => {
    if (STATE.currentApp?.packageName === app.packageName) return;
    clearTimeout(wizardAppSearchTimer);
    wizardAppSearchTimer = null;
    STATE.currentSource = null;
    STATE.patchTag = '';
    STATE.patchReleases = [];
    STATE.channelLoading = false;
    STATE.channelLoadToken += 1;
    STATE.currentVersion = '';
    STATE.targetMode = null;
    STATE.modeEditorExpanded = true;
    STATE.selectedPatches.clear();
    STATE.selectedOptions = {};
    STATE.selectedOptionsByPatch = {};
    STATE.activePreset = '';
    selectApp(app.packageName, { renderLegacy: false });
    appGrid?.querySelectorAll('.morphe-app-card[role="radio"]').forEach(appCard => {
      const selected = appCard.dataset.packageName === app.packageName;
      appCard.classList.toggle('active-app', selected);
      appCard.setAttribute('aria-checked', String(selected));
    });
    updateWizardNavigationState();
    card.focus({ preventScroll: true });
  });

  card.addEventListener('keydown', event => {
    if (!['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    card.click();
  });
  return card;
}

function appendWizardAppBatch(container, apps) {
  container.querySelector('.wizard-app-load-more')?.remove();
  if (wizardAppListObserver) {
    wizardAppListObserver.disconnect();
    wizardAppListObserver = null;
  }

  const start = Number(container.dataset.renderedApps || 0);
  const end = Math.min(start + WIZARD_APP_BATCH_SIZE, apps.length);
  const fragment = document.createDocumentFragment();
  apps.slice(start, end).forEach(app => fragment.appendChild(createWizardAppCard(app)));
  container.appendChild(fragment);
  hydrateAppIcons(container);
  container.dataset.renderedApps = String(end);

  if (end >= apps.length) return;

  const loadMore = document.createElement('button');
  loadMore.type = 'button';
  loadMore.className = 'wizard-app-load-more';
  loadMore.textContent = `Load more · ${apps.length - end} remaining`;
  const appendNext = () => appendWizardAppBatch(container, apps);
  loadMore.addEventListener('click', appendNext, { once: true });
  container.appendChild(loadMore);

  if ('IntersectionObserver' in window) {
    wizardAppListObserver = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) appendNext();
    }, {
      root: container.closest('.wizard-pane-scrollable'),
      rootMargin: '240px 0px'
    });
    wizardAppListObserver.observe(loadMore);
  }
}

/* ==========================================================================
   STEP 2: TARGET APPLICATION SELECTION
   ========================================================================== */

function renderWizardAppStep() {
  const container = document.getElementById('wizardAppsGrid');
  if (!container) return;
  const scrollable = document.getElementById('wizardAppsScroll');
  const toolbar = document.getElementById('wizardAppToolbar');
  const searchInput = document.getElementById('wizardAppSearch');
  const backToTopFab = document.getElementById('btnWizardAppsBackToTop');
  const syncHeaderSearchVisibility = () => syncHeaderSearchToggleForStep({
    step: 1,
    scrollable,
    anchor: toolbar,
    searchInput,
    query: wizardAppSearchQuery
  });
  const backToTopCtrl = registerWizardBackToTop({
    step: 1,
    scrollable,
    fab: backToTopFab,
    onScrollSync: syncHeaderSearchVisibility
  });
  if (backToTopCtrl) {
    backToTopCtrl.sync(false);
  } else {
    syncHeaderSearchVisibility();
  }
  if (wizardAppListObserver) {
    wizardAppListObserver.disconnect();
    wizardAppListObserver = null;
  }
  container.innerHTML = '';
  container.dataset.renderedApps = '0';

  const notice = document.getElementById('wizardCatalogNotice');
  const failedManifestSources = STATE.sources.filter(source => STATE.sourceManifestStatus[source.id]?.status === 'error');
  const unverifiedBundleSources = STATE.sources.filter(source => source.bundleStatus === 'unverified');
  const missingBundleSources = STATE.sources.filter(source => source.bundleStatus === 'missing');
  const failedSources = [...new Map([...failedManifestSources, ...unverifiedBundleSources].map(source => [source.id, source])).values()];
  const noticeIssues = [
    failedManifestSources.length ? `${failedManifestSources.length} ${failedManifestSources.length === 1 ? 'manifest' : 'manifests'} failed to load` : '',
    unverifiedBundleSources.length ? `${unverifiedBundleSources.length} ${unverifiedBundleSources.length === 1 ? 'release' : 'releases'} could not be verified yet` : '',
    missingBundleSources.length ? `${missingBundleSources.length} ${missingBundleSources.length === 1 ? 'source provides' : 'sources provide'} no usable .mpp bundle` : ''
  ].filter(Boolean).join(' · ');
  if (notice) {
    notice.hidden = !noticeIssues;
    notice.innerHTML = noticeIssues ? `
      <div class="catalog-health-copy">
        <strong>App catalog follows source manifests</strong>
        <span>${noticeIssues}. Displayed apps only come from valid manifests.</span>
      </div>
      ${failedManifestSources.length || unverifiedBundleSources.length ? '<button type="button" class="catalog-health-retry">Retry</button>' : ''}
    ` : '';
    const retry = notice.querySelector('.catalog-health-retry');
    retry?.addEventListener('click', async () => {
      retry.disabled = true;
      retry.textContent = 'Loading…';
      await Promise.all(failedSources.flatMap(source => [
        loadSourceManifest(source, true),
        loadSourceReleaseList(source, true)
      ]));
      failedSources.forEach(source => refreshSourceBundleAvailability(source));
      STATE.availableApps = getAllSupportedApps();
      renderWizardAppStep();
    });
  }

  const apps = STATE.availableApps || [];
  const count = document.getElementById('wizardAppCount');
  const number = new Intl.NumberFormat('en-US');

  if (apps.length === 0) {
    if (count) count.textContent = '0 apps';
    container.innerHTML = failedSources.length
      ? '<div class="morphe-ver-row"><span class="morphe-muted-hint">No verifiable apps yet. Check source status above, then try reloading.</span></div>'
      : '<div class="morphe-ver-row"><span class="morphe-muted-hint">Loading supported apps...</span></div>';
    return;
  }

  if (searchInput) {
    searchInput.value = wizardAppSearchQuery;
    if (!wizardAppSearchEventsBound) {
      searchInput.addEventListener('input', () => {
        wizardAppSearchQuery = searchInput.value.trim().toLowerCase();
        clearTimeout(wizardAppSearchTimer);
        wizardAppSearchTimer = setTimeout(renderWizardAppStep, 80);
      });
      wizardAppSearchEventsBound = true;
    }
  }
  const filteredApps = apps.filter(app => `${app.name} ${app.packageName}`.toLowerCase().includes(wizardAppSearchQuery));
  if (count) {
    count.textContent = wizardAppSearchQuery
      ? `${number.format(filteredApps.length)} results of ${number.format(apps.length)}`
      : `${number.format(apps.length)} apps`;
  }
  if (filteredApps.length === 0) {
    container.innerHTML = '<div class="morphe-ver-row"><span class="morphe-muted-hint">No apps match your search.</span></div>';
    return;
  }

  appendWizardAppBatch(container, filteredApps);
  requestAnimationFrame(() => {
    if (backToTopCtrl) backToTopCtrl.sync(false);
    else syncHeaderSearchVisibility(STATE.wizardStep === 1);
  });
}

function syncWizardVersionSearchToggle(queryText = null) {
  if (typeof syncHeaderSearchToggleForStep !== 'function') return;
  syncHeaderSearchToggleForStep({
    step: 3,
    scrollable: document.getElementById('wizardStep3Scroll'),
    anchor: document.getElementById('wizardVersionSearchAnchor'),
    searchInput: document.getElementById('inputOtherVersionSearch'),
    query: queryText ?? STATE.otherVersionsQuery ?? '',
    clearButton: document.getElementById('btnClearWizardVersionSearch'),
    onClear: () => {
      STATE.otherVersionsQuery = '';
      loadOtherVersions({ reset: true });
    },
    isActive: () => STATE.wizardStep === 3 && wizardVersionTab === 'all'
  });
}

function renderOtherVersionsList({ recommendedMatchesCount = 0 } = {}) {
  const list = document.getElementById('otherVersionsList');
  const status = document.getElementById('otherVersionsStatus');
  const loadMore = document.getElementById('btnLoadMoreVersions');
  if (!list || !status || !loadMore) return;
  list.innerHTML = '';

  const query = typeof normalizeVersionSearchQuery === 'function'
    ? normalizeVersionSearchQuery(STATE.otherVersionsQuery)
    : String(STATE.otherVersionsQuery || '').trim().replace(/^v(?=\d)/i, '').toLowerCase();
  const channel = STATE.otherVersionsChannel || 'all';
  const sourceVersionSet = new Set((STATE.sourceVersions || []).map(item => String(item.version)));

  // Show immediate matches from cached registryApps when a query or first load is still in flight.
  let items = Array.isArray(STATE.otherVersions) ? STATE.otherVersions : [];
  if (items.length === 0 && STATE.currentApp?.packageName && Array.isArray(STATE.registryApps)) {
    const rec = STATE.registryApps.find(app => app.packageName === STATE.currentApp.packageName);
    if (Array.isArray(rec?.versions) && rec.versions.length) {
      items = rec.versions
        .map(v => ({ version: String(v), isBeta: /alpha|beta|rc|dev|pre/i.test(String(v)), origin: 'registry-v2' }))
        .filter(item => !sourceVersionSet.has(item.version))
        .filter(item => !query || item.version.toLowerCase().includes(query))
        .filter(item => channel === 'all' || (channel === 'beta' ? item.isBeta : !item.isBeta))
        .sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true, sensitivity: 'base' }))
        .slice(0, 30);
    }
  }

  if (STATE.otherVersionsLoading && items.length === 0) {
    status.textContent = 'Loading known versions…';
  } else if (items.length === 0) {
    if (recommendedMatchesCount > 0) {
      status.textContent = STATE.otherVersionsNextOffset !== null
        ? 'Initial results are already shown in the recommended list above.'
        : '';
    } else {
      status.textContent = query
        ? 'No matching catalog versions.'
        : 'No additional versions loaded yet.';
    }
  } else {
    status.textContent = STATE.otherVersionsTotal > items.length
      ? `${items.length} of ${STATE.otherVersionsTotal} additional versions`
      : `${items.length} additional versions`;
  }

  items.forEach(item => {
    const version = String(item.version);
    const display = /^v/i.test(version) ? version : `v${version}`;
    const selected = STATE.selectedExternalVersion?.version === version;
    const row = document.createElement('button');
    row.type = 'button';
    row.className = `other-version-row ${selected ? 'active' : ''}`;
    row.setAttribute('role', 'radio');
    row.setAttribute('aria-checked', String(selected));
    const originLabel = item.origin === 'patch-registry' ? 'Registry patch' : item.origin === 'local-youtube-catalog' ? 'Local catalog' : 'Registry catalog';
    row.innerHTML = `
      <span class="version-choice-radio" aria-hidden="true">${selected ? SVG_CHECK : ''}</span>
      <span class="other-version-main"><strong>${escapeHtml(display)}</strong><small>${item.isBeta ? 'Beta / pre-release' : 'Stable'} · ${originLabel}</small></span>
      <span class="external-version-badge">Outside recommended</span>
    `;
    row.addEventListener('click', () => showExternalVersionWarning(version));
    list.appendChild(row);
  });

  const hasMore = STATE.otherVersionsNextOffset !== null && STATE.otherVersionsNextOffset !== undefined;
  loadMore.classList.toggle('hidden', !hasMore);
  loadMore.disabled = STATE.otherVersionsLoading;
  loadMore.textContent = STATE.otherVersionsLoading ? 'Loading…' : 'Load more';
}

async function loadOtherVersions({ reset = false, refresh = false } = {}) {
  if (reset) {
    STATE.otherVersions = [];
    STATE.otherVersionsNextOffset = 0;
  }
  if (wizardVersionTab === 'all') renderWizardVersionStep();
  const result = await fetchKnownAppVersions({
    offset: reset ? 0 : Number(STATE.otherVersionsNextOffset || 0),
    q: STATE.otherVersionsQuery,
    channel: STATE.otherVersionsChannel,
    refresh,
    append: !reset
  });
  if (result?.stale) return;
  if (wizardVersionTab === 'all') renderWizardVersionStep({ preserveScroll: !reset });
  if (!result.ok) {
    const status = document.getElementById('otherVersionsStatus');
    if (status) status.textContent = `Catalog could not be updated. ${STATE.otherVersions.length ? 'Showing cached data.' : result.error}`;
  }
}

function showExternalVersionWarning(version) {
  const errEl = document.getElementById('manualVersionError');
  const candidate = String(version || '').trim().replace(/^v/i, '');
  if (!candidate || !/^[0-9A-Za-z][0-9A-Za-z._+-]{0,63}$/.test(candidate)) {
    pendingExternalVersion = '';
    if (errEl) {
      errEl.textContent = 'Enter a valid APK version number (example: 20.14.43).';
      errEl.classList.remove('hidden');
    }
    document.getElementById('inputManualVersion')?.focus();
    return;
  }
  if (errEl) {
    errEl.textContent = '';
    errEl.classList.add('hidden');
  }
  pendingExternalVersion = candidate;
  const warning = document.getElementById('externalVersionWarning');
  const title = document.getElementById('externalVersionWarningTitle');
  if (title) title.textContent = `v${pendingExternalVersion} is outside source recommendations`;
  warning?.classList.remove('hidden');
  requestAnimationFrame(() => document.getElementById('btnConfirmExternalVersion')?.focus());
}

function confirmExternalVersionSelection() {
  if (!pendingExternalVersion) return;
  const known = STATE.otherVersions.find(item => String(item.version) === pendingExternalVersion);
  STATE.selectedExternalVersion = {
    version: pendingExternalVersion,
    origin: known?.origin || 'manual',
    isBeta: Boolean(known?.isBeta)
  };
  STATE.currentVersion = pendingExternalVersion;
  pendingExternalVersion = '';
  document.getElementById('externalVersionWarning')?.classList.add('hidden');
  const input = document.getElementById('inputManualVersion');
  if (input && input.value.trim().replace(/^v/i, '') === STATE.currentVersion) {
    input.value = '';
    document.getElementById('drawerManualVersion')?.classList.add('hidden');
    const icon = document.getElementById('manualVersionToggleIcon');
    if (icon) icon.textContent = '▾';
  }
  renderWizardVersionStep({ preserveScroll: true });
  syncAllSummaries();
}
