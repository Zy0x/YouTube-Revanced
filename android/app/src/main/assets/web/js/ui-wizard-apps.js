let wizardAppSearchQuery = '';
let wizardAppSearchEventsBound = false;
let wizardAppSearchToggleBound = false;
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
  const paneHeader = document.querySelector('#wizardStep1 .wizard-pane-header');
  const searchInput = document.getElementById('wizardAppSearch');
  const searchToggle = document.getElementById('wizardAppSearchToggle');
  const syncSearchToggleVisibility = () => {
    const expanded = Boolean(toolbar?.classList.contains('search-open'));
    if (searchToggle) {
      searchToggle.hidden = expanded;
      searchToggle.setAttribute('aria-expanded', String(expanded));
      searchToggle.setAttribute('aria-label', expanded ? 'Tutup pencarian aplikasi' : 'Buka pencarian aplikasi');
    }
    paneHeader?.classList.toggle('search-open', expanded);
  };
  syncSearchToggleVisibility();
  let lastSearchScrollTop = scrollable?.scrollTop || 0;
  const syncSearchDensity = () => {
    if (!scrollable || !toolbar) return;
    const scrollTop = scrollable.scrollTop;
    const currentlyCompact = toolbar.classList.contains('is-compact');

    // Collapse once the app list starts moving. Resetting the short initial
    // offset keeps the first card fully visible after the toolbar disappears.
    const shouldCompact = !currentlyCompact && scrollTop > 32;
    // Keep compact mode while scrolling down; restore search only as the user
    // returns to the top, rather than flickering around one pixel threshold.
    const shouldExpand = currentlyCompact && scrollTop <= 8 && lastSearchScrollTop > scrollTop;

    if (currentlyCompact && toolbar.classList.contains('search-open') && scrollTop > 32) {
      toolbar.classList.remove('search-open');
      syncSearchToggleVisibility();
      if (document.activeElement === searchInput) searchInput.blur();
    }

    if (shouldCompact || shouldExpand) {
      const compact = shouldCompact;
      toolbar.classList.toggle('is-compact', compact);
      paneHeader?.classList.toggle('has-compact-search', compact);
      scrollable.scrollTop = 0;
    }
    lastSearchScrollTop = scrollable.scrollTop;
  };
  if (scrollable && toolbar && scrollable.dataset.searchScrollBound !== 'true') {
    scrollable.addEventListener('scroll', syncSearchDensity, { passive: true });
    scrollable.dataset.searchScrollBound = 'true';
  }
  if (toolbar && searchToggle && searchInput && !wizardAppSearchToggleBound) {
    searchToggle.addEventListener('click', () => {
      const opening = searchToggle.getAttribute('aria-expanded') !== 'true';
      toolbar.classList.toggle('search-open', opening);
      syncSearchToggleVisibility();
      if (opening && scrollable) scrollable.scrollTop = 0;
      if (opening) requestAnimationFrame(() => searchInput.focus({ preventScroll: true }));
    });
    wizardAppSearchToggleBound = true;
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
  requestAnimationFrame(syncSearchDensity);
}
