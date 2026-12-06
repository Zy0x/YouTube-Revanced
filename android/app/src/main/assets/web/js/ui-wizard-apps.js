let wizardAppSearchQuery = '';
let wizardAppSearchEventsBound = false;
let wizardAppSearchToggleBound = false;
let wizardAppBackToTopBound = false;
let wizardAppSearchTimer = null;
let wizardAppListObserver = null;
let appIconObserver = null;
let homeAppListObserver = null;
const WIZARD_APP_BATCH_SIZE = 32;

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
  if (app?.catalogCoverageUnknown) return `${sourceCount} sumber patch`;
  return `${app?.patchCount || 0} patches • ${sourceCount} sumber`;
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
        ${isConfigured ? '<span class="badge-configured">Terkonfigurasi</span>' : ''}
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
  loadMore.textContent = `Muat berikutnya · ${apps.length - end} tersisa`;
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
  const searchToggle = document.getElementById('wizardAppSearchToggle');
  const backToTopFab = document.getElementById('btnWizardAppsBackToTop');
  const syncHeaderSearchVisibility = () => {
    const onStep1 = STATE.wizardStep === 1 && scrollable && toolbar;
    if (searchToggle) {
      if (!onStep1) {
        searchToggle.hidden = true;
        searchToggle.classList.remove('has-active-query');
      } else {
        const toolbarBottomThreshold = toolbar.offsetTop + Math.max(40, Math.round((toolbar.offsetHeight || 64) * 0.65));
        const restoreThreshold = Math.max(12, toolbarBottomThreshold - 24);
        const scrollTop = scrollable.scrollTop;
        const wasVisible = !searchToggle.hidden;
        const shouldShow = wasVisible ? scrollTop > restoreThreshold : scrollTop >= toolbarBottomThreshold;
        searchToggle.hidden = !shouldShow;
        searchToggle.classList.toggle('has-active-query', shouldShow && Boolean(wizardAppSearchQuery));
      }
    }
    if (backToTopFab) {
      const scrollTop = onStep1 ? scrollable.scrollTop : 0;
      const wasVisible = backToTopFab.classList.contains('is-visible');
      const shouldShowFab = Boolean(onStep1) && (wasVisible ? scrollTop > 340 : scrollTop >= 440);
      backToTopFab.classList.toggle('is-visible', shouldShowFab);
      backToTopFab.setAttribute('aria-hidden', String(!shouldShowFab));
      backToTopFab.tabIndex = shouldShowFab ? 0 : -1;
    }
  };
  syncHeaderSearchVisibility();
  if (scrollable && toolbar && scrollable.dataset.searchScrollBound !== 'true') {
    scrollable.addEventListener('scroll', syncHeaderSearchVisibility, { passive: true });
    scrollable.dataset.searchScrollBound = 'true';
  }
  if (toolbar && searchToggle && searchInput && !wizardAppSearchToggleBound) {
    searchToggle.addEventListener('click', () => {
      if (scrollable) scrollable.scrollTop = 0;
      syncHeaderSearchVisibility();
      requestAnimationFrame(() => searchInput.focus({ preventScroll: true }));
    });
    wizardAppSearchToggleBound = true;
  }
  if (scrollable && backToTopFab && !wizardAppBackToTopBound) {
    backToTopFab.addEventListener('click', () => {
      const reducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
      if (typeof scrollable.scrollTo === 'function') {
        scrollable.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
      } else {
        scrollable.scrollTop = 0;
      }
      if (document.activeElement === backToTopFab) backToTopFab.blur();
    });
    wizardAppBackToTopBound = true;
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
    failedManifestSources.length ? `${failedManifestSources.length} manifest gagal dimuat` : '',
    unverifiedBundleSources.length ? `${unverifiedBundleSources.length} rilis belum bisa diverifikasi` : '',
    missingBundleSources.length ? `${missingBundleSources.length} sumber tidak menyediakan bundle .mpp yang bisa dipakai` : ''
  ].filter(Boolean).join(' · ');
  if (notice) {
    notice.hidden = !noticeIssues;
    notice.innerHTML = noticeIssues ? `
      <div class="catalog-health-copy">
        <strong>Katalog aplikasi mengikuti manifest sumber</strong>
        <span>${noticeIssues}. Aplikasi yang tampil hanya berasal dari manifest valid.</span>
      </div>
      ${failedManifestSources.length || unverifiedBundleSources.length ? '<button type="button" class="catalog-health-retry">Coba lagi</button>' : ''}
    ` : '';
    const retry = notice.querySelector('.catalog-health-retry');
    retry?.addEventListener('click', async () => {
      retry.disabled = true;
      retry.textContent = 'Memuat…';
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
  const number = new Intl.NumberFormat('id-ID');

  if (apps.length === 0) {
    if (count) count.textContent = '0 aplikasi';
    container.innerHTML = failedSources.length
      ? '<div class="morphe-ver-row"><span class="morphe-muted-hint">Belum ada aplikasi yang dapat diverifikasi. Periksa status sumber di atas, lalu coba muat ulang.</span></div>'
      : '<div class="morphe-ver-row"><span class="morphe-muted-hint">Memuat aplikasi yang didukung...</span></div>';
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
      ? `${number.format(filteredApps.length)} hasil dari ${number.format(apps.length)}`
      : `${number.format(apps.length)} aplikasi`;
  }
  if (filteredApps.length === 0) {
    container.innerHTML = '<div class="morphe-ver-row"><span class="morphe-muted-hint">Tidak ada aplikasi yang cocok dengan pencarian.</span></div>';
    return;
  }

  appendWizardAppBatch(container, filteredApps);
  requestAnimationFrame(syncHeaderSearchVisibility);
}
