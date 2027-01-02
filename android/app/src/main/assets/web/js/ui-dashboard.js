/* ==========================================================================
   RETURNING USER DASHBOARD
   ========================================================================== */
function renderAppCardsWithConfigStatus() {
  const container = document.getElementById('homeAppsGrid');
  if (!container) return;
  container.innerHTML = '';
  if (homeAppListObserver) {
    homeAppListObserver.disconnect();
    homeAppListObserver = null;
  }

  const allApps = STATE.availableApps || [];
  const configuredCount = allApps.filter(app => isAppConfigured(app.packageName)).length;
  const filterBar = document.getElementById('homeFilterBar');
  const configuredBtn = document.getElementById('homeFilterConfiguredBtn');
  if (filterBar) {
    filterBar.classList.toggle('hidden', configuredCount === 0);
    if (configuredCount === 0) STATE.homeAppFilter = 'all';
  }
  if (configuredBtn) {
    configuredBtn.textContent = configuredCount > 0 ? `Configured · ${configuredCount}` : 'Configured';
  }
  const activeFilter = STATE.homeAppFilter === 'configured' && configuredCount > 0 ? 'configured' : 'all';
  if (filterBar) {
    filterBar.querySelectorAll('[data-home-filter]').forEach(btn => {
      const selected = btn.dataset.homeFilter === activeFilter;
      btn.classList.toggle('active', selected);
      btn.setAttribute('aria-pressed', String(selected));
      if (!btn.dataset.homeFilterBound) {
        btn.dataset.homeFilterBound = 'true';
        btn.addEventListener('click', () => {
          STATE.homeAppFilter = btn.dataset.homeFilter === 'configured' ? 'configured' : 'all';
          renderAppCardsWithConfigStatus();
        });
      }
    });
  }

  const query = STATE.homeAppQuery || '';
  const apps = allApps.filter(app => {
    if (activeFilter === 'configured' && !isAppConfigured(app.packageName)) return false;
    return `${app.name} ${app.packageName}`.toLowerCase().includes(query);
  });
  const count = document.getElementById('homeAppCount');
  if (count) count.textContent = `${apps.length.toLocaleString('en-US')} ${apps.length === 1 ? 'app' : 'apps'}`;
  if (!apps.length) {
    const empty = document.createElement('p');
    empty.className = 'wizard-patch-empty home-app-empty';
    empty.textContent = query
      ? 'No matching apps found. Try another keyword.'
      : activeFilter === 'configured'
        ? 'No configured apps yet.'
        : 'Apps unavailable yet. Check your connection and patch sources, then try again.';
    container.appendChild(empty);
  }
  const createCard = app => {
    const isConfigured = isAppConfigured(app.packageName);
    const savedConfig = getAppConfig(app.packageName);
    const card = document.createElement('div');
    card.className = 'morphe-app-card';
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', `Configure ${app.name}`);

    const statusBadge = isConfigured
      ? `<span class="badge-configured">Configured</span>`
      : `<span class="badge-needs-setup">+ Setup</span>`;

    const versionPrefix = app.recommendedVersion ? `v${app.recommendedVersion} • ` : '';
    const countVal = savedConfig?.selectedPatches?.length || app.patchCount || 0;
    const subText = isConfigured
      ? `v${savedConfig.targetVersion || app.recommendedVersion} · ${savedConfig.mode === 'root' ? 'Root' : 'Non-root'} · ${countVal} ${countVal === 1 ? 'patch' : 'patches'}`
      : `${versionPrefix}${formatAppCoverage(app)}`;

    card.innerHTML = `
      ${renderAppIcon(app)}
      <div class="yt-card-text">
        <div style="display: flex; align-items: center; gap: 8px;">
          <h3 class="yt-card-title">${escapeHtml(app.name)}</h3>
          ${statusBadge}
        </div>
        <p class="yt-card-sub">${escapeHtml(subText)}</p>
      </div>
      ${isConfigured ? `
        <button type="button" class="btn-card-edit" title="Edit this app configuration" aria-label="Edit configuration">⋮</button>
      ` : `
        <div class="app-card-arrow">›</div>
      `}
    `;

    // Click card action
    card.addEventListener('click', (e) => {
      if (e.target.closest('.btn-card-edit')) {
        e.stopPropagation();
        openAppSetupWizard(app.packageName);
        return;
      }

      openAppSetupWizard(app.packageName);
    });

    card.addEventListener('keydown', event => {
      if (event.target !== card || !['Enter', ' '].includes(event.key)) return;
      event.preventDefault();
      openAppSetupWizard(app.packageName);
    });
    return card;
  };

  const appendBatch = () => {
    container.querySelector('.wizard-app-load-more')?.remove();
    if (homeAppListObserver) {
      homeAppListObserver.disconnect();
      homeAppListObserver = null;
    }

    const start = Number(container.dataset.renderedApps || 0);
    const end = Math.min(start + WIZARD_APP_BATCH_SIZE, apps.length);
    const fragment = document.createDocumentFragment();
    apps.slice(start, end).forEach(app => fragment.appendChild(createCard(app)));
    container.appendChild(fragment);
    hydrateAppIcons(container);
    container.dataset.renderedApps = String(end);
    if (end >= apps.length) return;

    const loadMore = document.createElement('button');
    loadMore.type = 'button';
    loadMore.className = 'wizard-app-load-more';
    loadMore.textContent = `Load more · ${apps.length - end} remaining`;
    loadMore.addEventListener('click', appendBatch, { once: true });
    container.appendChild(loadMore);

    if ('IntersectionObserver' in window) {
      homeAppListObserver = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) appendBatch();
      }, { rootMargin: '320px 0px' });
      homeAppListObserver.observe(loadMore);
    }
  };

  container.dataset.renderedApps = '0';
  appendBatch();
}

async function openAppSetupWizard(pkgId) {
  resetWizardSelections();
  selectApp(pkgId, { renderLegacy: false });
  const saved = getAppConfig(pkgId);
  if (!saved) {
    goToWizardStep(2);
    switchScreen('wizard');
    return;
  }
  const step2Pane = document.getElementById('wizardStep2');
  const prevBusy = step2Pane?.getAttribute('aria-busy');
  step2Pane?.setAttribute('aria-busy', 'true');
  step2Pane?.classList.add('is-hydrating-saved');
  goToWizardStep(2, { skipAutoOpenPicker: true });
  switchScreen('wizard');
  try {
    const selected = await selectPatchSource(saved.source);
    if (STATE.currentApp?.packageName !== pkgId) return;
    if (!selected) throw new Error('Source unavailable');
    const ready = await selectPatchChannel(saved.patchTag);
    if (!ready) throw new Error('Release unavailable');
    if (STATE.currentApp?.packageName !== pkgId) return;
    applySavedAppConfig(saved);
    goToWizardStep(8);
  } catch (_) {
    showRvxToast('Review the saved source and release configuration.');
    goToWizardStep(2);
  } finally {
    if (prevBusy === null || prevBusy === undefined) step2Pane?.removeAttribute('aria-busy');
    else step2Pane?.setAttribute('aria-busy', prevBusy);
    step2Pane?.classList.remove('is-hydrating-saved');
  }
}

function applySavedAppConfig(config) {
  if (!config) return;
  if (config.targetVersion) STATE.currentVersion = config.targetVersion;
  if (config.source) STATE.currentSource = config.source;
  if (config.patchTag) STATE.patchTag = config.patchTag;
  if (config.mode) {
    STATE.targetMode = config.mode;
    STATE.modeEditorExpanded = false;
  }
  if (Array.isArray(config.selectedPatches) && config.selectedPatches.length > 0) {
    const available = new Set(STATE.patches.map(patch => patch.name));
    STATE.selectedPatches = new Set(config.selectedPatches.filter(name => available.has(name)));
  }
  if (config.selectedOptions) {
    STATE.selectedOptions = { ...config.selectedOptions };
  }
  if (config.selectedOptionsByPatch && typeof config.selectedOptionsByPatch === 'object') {
    STATE.selectedOptionsByPatch = JSON.parse(JSON.stringify(config.selectedOptionsByPatch));
  } else {
    STATE.selectedOptionsByPatch = {};
  }
  if (config.storageFolders) {
    STATE.wizardStorageDraft = config.storageFolders;
    STATE.wizardStorageValidated = false;
  }
  if (config.engineOptions) {
    const engine = config.engineOptions;
    STATE.morpheEngineOptions = {
      ...STATE.morpheEngineOptions, ...engine, executionPolicyVersion: 2,
      continueOnError: engine.executionPolicyVersion === 2 && engine.continueOnError === true,
      force: engine.executionPolicyVersion === 2 && engine.force === true,
      includeUpdateNotifier: engine.includeUpdateNotifier === true,
      updateNotifierTag: typeof engine.updateNotifierTag === 'string' ? engine.updateNotifierTag.trim() : '',
      hideCompatDialog: engine.hideCompatDialog === true
    };
  }
  syncAllSummaries();
}

/* ==========================================================================
   SILENT DEVELOPER MODE (5 clicks on version in info modal)
   ========================================================================== */
function registerSilentDeveloperListener(versionElement) {
  if (!versionElement) return;

  versionElement.addEventListener('click', () => {
    silentDevClicks++;
    clearTimeout(silentDevTimer);

    if (silentDevClicks >= 5) {
      silentDevClicks = 0;
      openSilentDeveloperModal();
    } else {
      silentDevTimer = setTimeout(() => {
        silentDevClicks = 0;
      }, 2500);
    }
  });
}

function openSilentDeveloperModal() {
  const modal = document.getElementById('silentDevModal');
  if (!modal) return;

  const inputRepo = document.getElementById('inputDevRepo');
  const inputBranch = document.getElementById('inputDevBranch');
  const inputToken = document.getElementById('inputDevToken');

  if (inputRepo) inputRepo.value = 'Zy0x/YouTube-Revanced';
  if (inputBranch) inputBranch.value = 'main';
  if (inputToken) inputToken.value = STATE.authToken || '';

  modal.classList.remove('hidden');
}

/* ==========================================================================
   PREFLIGHT SYSTEM DOCTOR DIAGNOSTIC
   ========================================================================== */
let doctorRequest = 0;
let doctorPromise = null;
function updatePreflightDoctor({ force = false } = {}) {
  if (doctorPromise && !force) return doctorPromise;
  const request = ++doctorRequest;
  const execute = async () => {
  const badge = document.getElementById('doctorBadgeOverall');
  const note = document.getElementById('doctorStatusNote');
  const retry = document.getElementById('btnRetryDiagnostics');
  if (!badge) return;
  badge.textContent = 'Checking…';
  badge.className = 'doctor-badge doctor-badge-checking';
  if (retry) retry.disabled = true;
  if (note) note.textContent = 'Checking capabilities of this environment.';
  const ids = { jre: 'Jre', engine: 'Engine', root: 'Root', storage: 'Storage', microg: 'Microg' };
  const applyRow = (key, row) => {
    setText(`doc${ids[key]}Text`, row.text);
    const dot = document.getElementById(`doc${ids[key]}Dot`);
    if (dot) dot.className = `doc-dot ${{ ready: 'dot-green', attention: 'dot-yellow', neutral: 'dot-gray', unknown: 'dot-gray' }[row.state]}`;
  };
  Object.keys(ids).forEach(key => applyRow(key, { text: 'Checking…', state: 'unknown' }));
  let data = null;
  let error = '';
  try {
    if (window.RVX_RUNTIME?.allowsNativeBridge) {
      const response = await fetch(`${STATE.daemonUrl}/api/v1/system/status`, { headers: daemonAuthHeaders(), signal: rvxTimeoutSignal(4000) });
      if (!response.ok) throw new Error('Device helper is not connected.');
      data = await response.json();
      if (data.web_runtime !== 'local-daemon') throw new Error('Device helper could not be verified.');
      STATE.daemonStatus = data;
      STATE.daemonOnline = true;
    }
  } catch (failure) { error = failure.message; }
  if (request !== doctorRequest) return;
  let nativeRoot = null;
  let nativeMicrog = null;
  try {
    if (window.RVXNativeBridge?.isRootAvailable) nativeRoot = Boolean(window.RVXNativeBridge.isRootAvailable());
    if (window.RVXNativeBridge?.isPackageInstalled) {
      nativeMicrog = Boolean(
        window.RVXNativeBridge.isPackageInstalled('app.revanced.android.gms') ||
        window.RVXNativeBridge.isPackageInstalled('app.morphe.android.gms') ||
        window.RVXNativeBridge.isPackageInstalled('app.reseam.android.gms') ||
        window.RVXNativeBridge.isPackageInstalled('com.mgoogle.android.gms')
      );
    }
  } catch (_) { /* An unavailable bridge is unknown, never ready. */ }
  const engine = typeof getActivePatchEngine === 'function' ? getActivePatchEngine() : 'morphe';
  setText('docEngineLabel', engine === 'reseam' ? 'Reseam Engine' : 'Morphe Engine');
  const report = RVX_UI.diagnostics(data, { mode: STATE.targetMode, packageName: STATE.currentApp?.packageName, nativeRoot, nativeMicrog, engine });
  Object.entries(report.rows).forEach(([key, row]) => applyRow(key, row));
  badge.textContent = report.label;
  badge.className = `doctor-badge doctor-badge-${report.state === 'ready' ? 'ready' : report.state === 'attention' ? 'warning' : 'neutral'}`;
  badge.setAttribute('aria-label', `Readiness status: ${report.label}`);
  if (note) note.textContent = error
    ? `${error} Check the helper connection and try again.`
    : data ? 'Status fetched directly from the device. This check does not start a build.'
    : 'Device checks are only available through the app or module WebUI.';
  if (!data && !window.RVX_RUNTIME?.isRootWebUI && !window.RVX_RUNTIME?.isAppEmbedded) {
    let engine = null;
    try { engine = await RVX_LOCAL_ENGINE.loadManifest(); } catch (_) {}
    if (request !== doctorRequest) return;
    applyRow('jre', { text: 'Not required', state: 'neutral' });
    applyRow('engine', { text: engine?.available === true ? 'Browser engine available' : 'Browser engine unavailable', state: engine?.available === true ? 'ready' : 'attention' });
    badge.textContent = engine?.available === true ? 'Check configuration' : 'Browser build unavailable';
    badge.className = 'doctor-badge doctor-badge-warning';
    if (note) note.textContent = 'Configuration can still be prepared and saved. To build an APK, open the app or module WebUI on a supported device.';
  }
  if (retry) retry.disabled = false;
  };
  const pending = execute();
  const tracked = pending.then(value => {
    if (doctorPromise === tracked) doctorPromise = null;
    return value;
  }, error => {
    if (doctorPromise === tracked) doctorPromise = null;
    throw error;
  });
  doctorPromise = tracked;
  return tracked;
}
