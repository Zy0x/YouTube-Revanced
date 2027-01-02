/**
 * YouTube RVX — Morphe UI Renderers & Pipeline
 * Version: 2.1.15
 */

function renderAppCards() {
  const container = document.getElementById('homeAppsGrid');
  if (!container) return;

  if (STATE.setupCompleted && typeof renderAppCardsWithConfigStatus === 'function') {
    renderAppCardsWithConfigStatus();
    return;
  }

  container.innerHTML = '';

  const apps = STATE.availableApps || [];
  if (apps.length === 0) {
    container.innerHTML = '<div class="morphe-ver-row"><span class="morphe-muted-hint">Loading supported applications...</span></div>';
    return;
  }

  apps.forEach(app => {
    const isSelected = STATE.currentApp && STATE.currentApp.packageName === app.packageName;
    const card = document.createElement('div');
    card.className = `morphe-app-card ${isSelected ? 'active-app' : ''}`;
    card.setAttribute('role', 'radio');
    card.setAttribute('aria-checked', isSelected ? 'true' : 'false');
    card.setAttribute('tabindex', '0');
    card.style.setProperty('--app-bg-gradient', app.gradient);
    const versionText = app.recommendedVersion ? `v${escapeHtml(app.recommendedVersion)} • ` : '';
    const coverageText = app.catalogCoverageUnknown
      ? `${app.sourcesCount || 1} patch sources available`
      : `${app.patchCount} patches available`;

    card.innerHTML = `
      ${renderAppIcon(app)}
      <div class="yt-card-text">
        <h2 class="yt-card-title">${escapeHtml(app.name)}</h2>
        <p class="yt-card-sub">${versionText}${coverageText}</p>
      </div>
      <div class="app-card-arrow" aria-hidden="true">›</div>
    `;

    const handleClick = () => {
      selectApp(app.packageName);
      switchScreen('version');
    };

    card.addEventListener('click', handleClick);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleClick();
      }
    });

    container.appendChild(card);
    hydrateAppIcons(card);
  });
}

function renderSourceCards() {
  const container = document.getElementById('sourceCardsGrid');
  if (!container) return;
  container.innerHTML = '';

  const searchInput = document.getElementById('inputSearchSourcesModal');
  const clearBtn = document.getElementById('btnClearSourcesModalSearch');
  if (searchInput && !searchInput.dataset.sourcesSearchBound) {
    searchInput.dataset.sourcesSearchBound = 'true';
    searchInput.addEventListener('input', () => {
      if (clearBtn) clearBtn.hidden = !searchInput.value.trim();
      renderSourceCards();
    });
  }
  if (clearBtn && !clearBtn.dataset.sourcesClearBound) {
    clearBtn.dataset.sourcesClearBound = 'true';
    clearBtn.addEventListener('click', () => {
      if (searchInput) searchInput.value = '';
      clearBtn.hidden = true;
      renderSourceCards();
      searchInput?.focus({ preventScroll: true });
    });
  }

  const query = String(searchInput?.value || '').trim().toLowerCase();
  if (clearBtn) clearBtn.hidden = !query;
  const totalSources = STATE.sources.length;
  const filteredSources = query
    ? STATE.sources.filter(s => `${s.name || ''} ${s.id || ''} ${s.repository || ''} ${s.description || ''}`.toLowerCase().includes(query))
    : STATE.sources;

  setText(
    'modalSourcesCountSub',
    query
      ? `${filteredSources.length} of ${totalSources} sources`
      : `${totalSources} active ${totalSources === 1 ? 'source' : 'sources'}`
  );

  if (filteredSources.length === 0) {
    container.innerHTML = '<div class="source-empty-msg morphe-muted-hint">No sources match your search.</div>';
    renderActiveSourceDetails();
    return;
  }

  filteredSources.forEach(s => {
    const isActive = s.id === STATE.currentSource;
    const shortTitle = getSourceDisplayName(s.id);
    const repo = s.repository || (s.manifestUrl ? 'Custom source' : `${s.id}/patches`);
    const avatar = s.avatarText || shortTitle.charAt(0).toUpperCase() || 'P';
    const avatarBg = s.avatarColor || '#3182CE';

    const card = document.createElement('div');
    card.className = `source-card ${isActive ? 'active' : ''}`;
    card.setAttribute('role', 'radio');
    card.setAttribute('aria-checked', isActive ? 'true' : 'false');
    card.title = s.description || shortTitle;
    card.innerHTML = `
      <div class="source-card-avatar" style="background: ${avatarBg}">${avatar}</div>
      <div class="source-card-meta">
        <span class="source-card-title">${escapeHtml(shortTitle)}</span>
        <span class="source-card-tag">${s.isPreinstalled !== false ? 'Built-in' : 'Custom'}</span>
      </div>
      <span class="source-card-check">${isActive ? '✓' : ''}</span>
    `;

    card.addEventListener('click', async () => {
      await selectPatchSource(s.id);
    });

    container.appendChild(card);
  });

  renderActiveSourceDetails();
}

function renderActiveSourceDetails() {
  const container = document.getElementById('activeSourceDetailsBox');
  if (!container) return;

  const activeSrc = STATE.sources.find(s => s.id === STATE.currentSource) || STATE.sources[0];
  if (!activeSrc) return;

  const shortTitle = getSourceDisplayName(activeSrc.id);
  const repo = activeSrc.repository || (activeSrc.isLocalBundle ? (activeSrc.fileName || 'Local bundle') : (activeSrc.manifestUrl || ''));
  const avatar = activeSrc.avatarText || shortTitle.charAt(0).toUpperCase() || 'P';
  const avatarBg = activeSrc.avatarColor || '#3182CE';
  const isPre = activeSrc.isPreinstalled !== false;
  const cachedSourcePatches = STATE.sourceManifestCache?.[activeSrc.id];
  const isCurrentActiveSource = activeSrc.id === STATE.currentSource;
  const patchesCountValue = (Array.isArray(cachedSourcePatches) && cachedSourcePatches.length)
    ? cachedSourcePatches.length
    : (isCurrentActiveSource ? (STATE.allManifestPatches.length || STATE.patches.length || 0) : 0);
  const patchesCount = patchesCountValue > 0 ? patchesCountValue.toLocaleString('en-US') : '—';
  const manifestPkgCount = STATE.sourceManifestStatus?.[activeSrc.id]?.packageNames?.size || 0;
  const registryPkgCount = Array.isArray(activeSrc.registryPackages) ? activeSrc.registryPackages.length : 0;
  const appsCount = manifestPkgCount || registryPkgCount || (isCurrentActiveSource ? STATE.availableApps.length : 0);
  const appsCountText = appsCount > 0 ? appsCount.toLocaleString('en-US') : '—';
  const rawActiveTag = activeSrc.isLocalBundle ? 'local' : (STATE.patchTag || (STATE.preReleasePatches ? 'dev' : 'latest'));
  const activeRelease = typeof getSelectedSourceRelease === 'function' ? getSelectedSourceRelease(activeSrc, STATE.patchTag) : null;
  const activeTag = activeSrc.isLocalBundle
    ? 'Local'
    : (typeof formatReleaseDisplayTag === 'function' ? formatReleaseDisplayTag(activeRelease, rawActiveTag) : rawActiveTag);
  const browserUrl = activeSrc.repository
    ? `https://github.com/${activeSrc.repository}`
    : (activeSrc.manifestUrl || '#');

  container.innerHTML = `
    <!-- Top Header matching 01-sources-sheet.jpg -->
    <div class="source-active-header">
      <div class="source-active-avatar" style="background: ${avatarBg}">
        ${avatar}
      </div>
      <div class="source-active-meta">
        <div class="source-active-title">${escapeHtml(activeSrc.name || shortTitle)}</div>
        <div class="source-active-tags">
          <span class="source-badge ${isPre ? '' : 'source-badge-custom'}">${isPre ? 'Pre-installed' : (activeSrc.isLocalBundle ? 'Local' : 'Custom')}</span>
          <span class="source-active-repo">${escapeHtml(repo)}</span>
        </div>
      </div>
    </div>

    <!-- 3 Info Rows matching 01-sources-sheet.jpg -->
    <div class="source-info-rows">
      <div class="source-info-row" id="rowSrcPatches" title="View patches for current app">
        <div class="source-info-label">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
          <span>Patches</span>
        </div>
        <div class="source-info-val">
          <span>${patchesCount}</span>
          <span class="source-chevron">›</span>
        </div>
      </div>

      <div class="source-info-row" id="rowSrcVersion" title="Active release channel">
        <div class="source-info-label">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg>
          <span>Version</span>
        </div>
        <div class="source-info-val">
          <span>${escapeHtml(activeTag)}</span>
          <span class="source-chevron">›</span>
        </div>
      </div>

      <div class="source-info-row" id="rowSrcApps" title="Supported applications in this patch source">
        <div class="source-info-label">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
          <span>Apps</span>
        </div>
        <div class="source-info-val">
          <span>${appsCountText}</span>
          <span class="source-chevron">›</span>
        </div>
      </div>
    </div>

    <!-- Actions Row -->
    <div class="source-active-actions">
      ${activeSrc.isLocalBundle ? '' : `<a href="${browserUrl}" target="_blank" rel="noopener noreferrer" class="morphe-pill-btn morphe-pill-outline btn-block" style="flex: 1;">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
        <span>Open in browser</span>
      </a>`}
      <button type="button" id="btnRefreshActiveSource" class="icon-circle-btn" title="Refresh source manifest" aria-label="Refresh manifest">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg>
      </button>
      ${!isPre ? `
        <button type="button" id="btnDeleteActiveSource" class="source-btn-delete" title="Delete custom source" aria-label="Delete source">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
        <span>Remove</span>
        </button>
      ` : ''}
    </div>

    <!-- Material 3 Switches (1:1 with 01-sources-sheet.jpg) -->
    <div class="morphe-switch-row">
      <div class="morphe-switch-label">
        <span class="morphe-switch-title">Pre-release patches</span>
        <span class="morphe-switch-desc">Show experimental patch versions earlier.</span>
      </div>
      <label class="morphe-switch" aria-label="Show pre-release patches">
        <input type="checkbox" id="togglePreReleasePatches" ${STATE.preReleasePatches ? 'checked' : ''}>
        <span class="morphe-switch-slider"></span>
      </label>
    </div>

    <div class="morphe-switch-row">
      <div class="morphe-switch-label">
        <span class="morphe-switch-title">Experimental app versions</span>
        <span class="morphe-switch-desc">Shows and patches experimental app targets</span>
      </div>
      <label class="morphe-switch" aria-label="Toggle experimental app versions">
        <input type="checkbox" id="toggleExperimentalAppVersions" ${STATE.experimentalAppVersions ? 'checked' : ''}>
        <span class="morphe-switch-slider"></span>
      </label>
    </div>
  `;

  // Attach event handlers
  container.querySelector('#btnRefreshActiveSource')?.addEventListener('click', async () => {
    await selectPatchSource(activeSrc.id);
  });

  container.querySelector('#btnDeleteActiveSource')?.addEventListener('click', async () => {
    if (confirm(`Remove custom patch source "${activeSrc.name || shortTitle}"?`)) {
      deleteCustomSource(activeSrc.id);
      await selectPatchSource(STATE.currentSource);
    }
  });

  container.querySelector('#togglePreReleasePatches')?.addEventListener('change', async (e) => {
    STATE.preReleasePatches = e.target.checked;
    RVX_STORAGE.local.setItem('rvx_pre_release_patches', String(STATE.preReleasePatches));
    await loadPatchReleases(activeSrc);
    renderActiveSourceDetails();
  });

  container.querySelector('#toggleExperimentalAppVersions')?.addEventListener('change', (e) => {
    STATE.experimentalAppVersions = e.target.checked;
    STATE.showAllVersions = e.target.checked;
    RVX_STORAGE.local.setItem('rvx_experimental_app_versions', String(STATE.experimentalAppVersions));
    renderVersionSelector();
  });

  container.querySelector('#rowSrcPatches')?.addEventListener('click', () => {
    document.getElementById('sourcesModal')?.classList.add('hidden');
    switchScreen('patches');
  });

  container.querySelector('#rowSrcApps')?.addEventListener('click', () => {
    document.getElementById('sourcesModal')?.classList.add('hidden');
    switchScreen('home');
  });
}

function renderVersionSelector() {
  const container = document.getElementById('versionListContainer');
  if (!container) return;
  container.innerHTML = '';

  let filtered = STATE.availableVersions || [];
  if (STATE.versionSearch) {
    const q = STATE.versionSearch.toLowerCase();
    filtered = filtered.filter(item => item.version.toLowerCase().includes(q));
  }

  const limit = STATE.showAllVersions ? 25 : (STATE.versionDisplayLimit || 4);
  const displayList = filtered.slice(0, limit);

  if (displayList.length === 0) {
    container.innerHTML = '<div class="morphe-ver-row"><span class="morphe-muted-hint">No matching versions found.</span></div>';
  } else {
    displayList.forEach(item => {
      const ver = item.version;
      const isSelected = ver === STATE.currentVersion;
      const row = document.createElement('div');
      row.className = `morphe-ver-row ${isSelected ? 'active' : ''}`;
      row.setAttribute('role', 'radio');
      row.setAttribute('aria-checked', isSelected ? 'true' : 'false');

      const cls = typeof classifyVersion === 'function' ? classifyVersion(ver) : { label: 'Stable', badgeClass: 'badge-stable' };
      const rightHtml = `
        <div class="version-badges-row">
          <span class="badge-version ${cls.badgeClass}">${cls.label}</span>
          ${item.isRecommended ? `<span class="ver-pill-rec">${SVG_THUMB}<span>Recommended</span></span>` : ''}
        </div>
      `;

      row.innerHTML = `
        <div class="ver-row-left">
          <span class="ver-check-mark">${isSelected ? SVG_CHECK : ''}</span>
          <span class="ver-number-mono">${escapeHtml(ver)}</span>
        </div>
        ${rightHtml}
      `;

      row.addEventListener('click', () => {
        STATE.currentVersion = ver;
        renderVersionSelector();
        syncAllSummaries();
      });

      container.appendChild(row);
    });
  }

  const btnToggleAll = document.getElementById('btnToggleAllVersions');
  if (btnToggleAll) {
    btnToggleAll.textContent = STATE.showAllVersions ? 'Show fewer versions' : 'Show more versions';
  }
}

function sortPatchList(patches) {
  const mode = STATE.patchSortOrder || 'az';
  const compareNames = (a, b) => String(a?.name || '').localeCompare(String(b?.name || ''), undefined, { sensitivity: 'base', numeric: true });
  return [...patches].sort((a, b) => {
    if (mode === 'za') return compareNames(b, a);
    if (mode === 'selected') {
      const aSel = STATE.selectedPatches?.has(a.name) ? 1 : 0;
      const bSel = STATE.selectedPatches?.has(b.name) ? 1 : 0;
      if (aSel !== bSel) return bSel - aSel;
      return compareNames(a, b);
    }
    if (mode === 'options') {
      const aOpt = Array.isArray(a.options) && a.options.length > 0 ? 1 : 0;
      const bOpt = Array.isArray(b.options) && b.options.length > 0 ? 1 : 0;
      if (aOpt !== bOpt) return bOpt - aOpt;
      return compareNames(a, b);
    }
    return compareNames(a, b);
  });
}

function setPatchSortOrder(order) {
  STATE.patchSortOrder = ['az', 'za', 'selected', 'options'].includes(order) ? order : 'az';
  document.querySelectorAll('[data-patch-sort]').forEach(btn => {
    const active = btn.dataset.patchSort === STATE.patchSortOrder;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
  document.getElementById('patchBulkMenu')?.classList.add('hidden');
  document.getElementById('btnPatchBulkMenu')?.setAttribute('aria-expanded', 'false');
  const isWizard = STATE.activeScreen === 'wizard' || Boolean(document.getElementById('screenWizard')?.classList.contains('active'));
  renderMorphePatchList(isWizard ? 'wizardPatchCategoriesContainer' : 'patchCategoriesContainer');
}

if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-patch-sort]').forEach(btn => {
      btn.addEventListener('click', () => setPatchSortOrder(btn.dataset.patchSort));
    });
  });
}

function renderMorphePatchList(containerId = 'patchCategoriesContainer') {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = '';

  const isWizardList = containerId === 'wizardPatchCategoriesContainer';
  if (typeof enforceNonRootGmsCore === 'function') enforceNonRootGmsCore();
  const query = (STATE.patchSearchQuery || '').toLowerCase().trim();
  const enabledOnly = STATE.filterEnabledOnly;
  const viewFilter = isWizardList ? (STATE.patchListFilter || 'all') : 'all';

  const filtered = STATE.patches.filter(patch => {
    const isSelected = STATE.selectedPatches.has(patch.name);
    if (enabledOnly && !isSelected) return false;
    if (viewFilter === 'selected' && !isSelected) return false;
    if (viewFilter === 'options' && !(Array.isArray(patch.options) && patch.options.length > 0)) return false;
    if (isWizardList && STATE.patchGroup && RVX_UI.patchGroup(patch.name) !== STATE.patchGroup) return false;
    if (query) {
      const n = (patch.name || '').toLowerCase();
      const d = (patch.description || '').toLowerCase();
      if (!n.includes(query) && !d.includes(query)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    container.innerHTML = isWizardList
      ? '<div class="wizard-patch-empty"><strong>No matching patches</strong><span>Change your search or filter to view other patches.</span></div>'
      : '<div class="morphe-alert">No matching patches.</div>';
    if (isWizardList && typeof updateWizardPatchStats === 'function') updateWizardPatchStats(0);
    return;
  }

  const patchIndexMap = new Map();
  (STATE.patches || []).forEach((p, idx) => patchIndexMap.set(p, idx));
  const sorted = sortPatchList(filtered);

  sorted.forEach(patch => {
    const isGmsPatch = typeof isGmsCorePatchName === 'function' && isGmsCorePatchName(patch.name);
    const isRequiredNonRootGms = STATE.targetMode === 'non-root' && isGmsPatch;
    const isSelected = isRequiredNonRootGms || STATE.selectedPatches.has(patch.name);
    const hasOptions = Array.isArray(patch.options) && patch.options.length > 0;

    const card = document.createElement('div');
    card.className = `${isWizardList ? 'wizard-patch-row' : 'patch-item'} ${isSelected ? 'selected' : ''} ${isRequiredNonRootGms ? 'is-locked-required' : ''}`;
    card.dataset.patchName = patch.name;
    card.setAttribute('role', isWizardList ? 'checkbox' : 'button');
    card.setAttribute('aria-checked', String(isSelected));
    if (isRequiredNonRootGms) card.setAttribute('aria-disabled', 'true');
    card.setAttribute('tabindex', '0');

    card.innerHTML = isWizardList ? `
      <span class="patch-toggle" aria-hidden="true"><span></span></span>
      <span class="wizard-patch-copy">
      <span class="wizard-patch-title-line">
          <strong>${escapeHtml(patch.name)}</strong>
        ${isRequiredNonRootGms ? '<span class="patch-options-badge is-required-gms">Required Non-root</span>' : ''}
        ${hasOptions && patchHasCustomizedOptions(patch) ? '<span class="patch-options-badge is-customized">Configured</span>' : ''}
        </span>
        <span class="wizard-patch-description">${escapeHtml(patch.description || 'No description from patch source.')}</span>
      </span>
      ${hasOptions ? `<button type="button" id="patchOptBtn-${patchIndexMap.get(patch) ?? 0}" class="morphe-patch-gear-btn wizard-patch-options" title="Configure ${escapeHtml(patch.name)}" aria-label="Configure ${escapeHtml(patch.name)}">${SVG_GEAR}<span>Configure</span></button>` : ''}
    ` : `
      <div class="morphe-circle-check" aria-hidden="true">${SVG_CHECK}</div>
      <div class="patch-info">
        <div class="patch-title">${escapeHtml(patch.name)}${isRequiredNonRootGms ? ' <span class="patch-options-badge is-required-gms">Required Non-root</span>' : ''}</div>
        <div class="patch-desc">${escapeHtml(patch.description || 'No description available')}</div>
      </div>
      ${hasOptions ? `<button type="button" class="morphe-patch-gear-btn" title="Configure ${escapeHtml(patch.name)}" aria-label="Configure ${escapeHtml(patch.name)}">${SVG_GEAR}</button>` : ''}
    `;

    const togglePatch = e => {
      if (e.target.closest('.morphe-patch-gear-btn')) {
        e.stopPropagation();
        openPatchOptionsModal(patch);
        return;
      }
      const willBeChecked = !STATE.selectedPatches.has(patch.name);
      if (isRequiredNonRootGms && !willBeChecked) {
        if (typeof showRvxToast === 'function') {
          showRvxToast('GmsCore patch must stay enabled in Non-root mode for Google sign-in.');
        }
        return;
      }
      if (STATE.targetMode === 'root' && isGmsPatch && willBeChecked && typeof requestRootGmsCoreConfirmation === 'function') {
        requestRootGmsCoreConfirmation(patch.name, () => {
          STATE.activePreset = '';
          setText('presetSelectionStatus', 'Custom selection');
          STATE.selectedPatches.add(patch.name);
          if (typeof savePatchSelectionDraft === 'function') savePatchSelectionDraft();
          if (isWizardList) renderMorphePatchList(containerId);
          else card.classList.add('selected');
          syncAllSummaries();
          if (typeof showRvxToast === 'function') {
            showRvxToast('GmsCore enabled manually in Root mode.');
          }
        });
        return;
      }
      STATE.activePreset = '';
      setText('presetSelectionStatus', 'Custom selection');
      if (STATE.selectedPatches.has(patch.name)) {
        STATE.selectedPatches.delete(patch.name);
        card.classList.remove('selected');
      } else {
        STATE.selectedPatches.add(patch.name);
        card.classList.add('selected');
      }
      if (typeof checkMicrogSmartWarning === 'function') {
        checkMicrogSmartWarning(patch.name, willBeChecked);
      }
      if (typeof savePatchSelectionDraft === 'function') savePatchSelectionDraft();
      if (isWizardList) {
        renderMorphePatchList(containerId);
        [...container.querySelectorAll('[data-patch-name]')].find(row => row.dataset.patchName === patch.name)?.focus({ preventScroll: true });
      }
      syncAllSummaries();
    };
    card.addEventListener('click', togglePatch);
    card.addEventListener('keydown', event => {
      if (event.target !== card) return;
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      togglePatch(event);
    });

    container.appendChild(card);
  });
  if (isWizardList && typeof updateWizardPatchStats === 'function') updateWizardPatchStats(filtered.length);
}


function syncAllSummaries() {
  const total = STATE.patches.length || 0;
  const active = STATE.selectedPatches.size;
  const ver = STATE.currentVersion || '—';
  const srcName = getSourceDisplayName(STATE.currentSource);
  const appName = STATE.currentApp?.name || 'Not selected';
  const statusSuffix = STATE.installedVersion ? 'Installed' : 'Ready to patch';

  setText('homeCardMeta', `v${ver} • ${statusSuffix}`);
  setText('expertAppName', appName);
  setText('versionAppHeading', appName);
  setText('expertHeaderSource', `${srcName} Patches`);
  setText('expertCounterText', `${active}/${total}`);
  setText('progressPatchRatio', `${active} ${active === 1 ? 'patch' : 'patches'}`);
  setText('sourceSheetPatchCount', `${total} ›`);

  const headerEl = document.getElementById('morpheExpertHeader');
  if (headerEl && STATE.currentApp?.gradient) {
    headerEl.style.background = 'var(--rvx-canvas-raised)';
  }
  const headerIconEl = document.getElementById('expertHeaderAppIcon');
  if (headerIconEl && STATE.currentApp?.iconSvg) {
    headerIconEl.innerHTML = STATE.currentApp.iconSvg;
    if (STATE.currentApp.accentColor) {
      headerIconEl.style.background = STATE.currentApp.accentColor;
    }
  }

  setText('infoAppPackage', STATE.currentApp?.packageName || 'Not selected');
  if (!STATE.currentApp?.packageName) setText('installedVerText', 'Not selected');
  setText('infoTargetVersion', STATE.currentVersion ? `v${ver}` : 'Not selected');
  const infoRelease = typeof getSelectedSourceRelease === 'function' ? getSelectedSourceRelease(undefined, STATE.patchTag) : null;
  const infoTagLabel = STATE.patchTag
    ? (typeof formatReleaseDisplayTag === 'function' ? formatReleaseDisplayTag(infoRelease, STATE.patchTag) : STATE.patchTag)
    : '';
  setText('infoActiveSource', STATE.currentSource ? `${srcName}${infoTagLabel && infoTagLabel !== '—' ? ` · ${infoTagLabel}` : ''}` : 'Not selected');
  setText('infoActivePatches', total ? `${active} / ${total}` : 'Not selected');
  const activeEngineLabel = (typeof getActivePatchEngine === 'function' && getActivePatchEngine() === 'reseam') ? 'Reseam Engine' : 'Morphe Engine';
  const isRootMode = STATE.deviceAccessMode === 'root-integrated';
  setText(
    'infoEngineStatus',
    STATE.engineMode === 'local'
      ? `${isRootMode ? 'Root/native' : 'Non-root/native'} · ${activeEngineLabel}`
      : STATE.engineMode === 'browser'
        ? `Local browser · ${window.RVX_RUNTIME?.supportsThreads ? 'multithread' : 'single thread'}`
        : 'Unavailable'
  );
  const accessModeLabels = {
    'root-integrated': 'Integrated root',
    'nonroot-app': 'Non-root app sandbox',
    'local-companion': 'Non-root companion',
    'desktop-local': 'Local desktop',
    'browser-local': 'Local HTML',
    'browser-only': 'Browser only',
    'standalone-browser': 'Local HTML',
    'hosted-browser': 'Local PWA',
    'root-helper-unavailable': 'Root helper unavailable'
  };
  setText('infoDeviceAccessMode', accessModeLabels[STATE.deviceAccessMode] || 'Local browser');

  setText('tuiDialogSubtitle', `${appName} v${ver} • ${srcName} (${active}/${total})`);
  if (typeof updateWizardNavigationState === 'function') updateWizardNavigationState();
  if (typeof renderRuntimeAvailability === 'function') renderRuntimeAvailability();
  if (typeof renderBuildResult === 'function') renderBuildResult();
}

function triggerBuildPipeline() {
  if (STATE.buildSession.status === 'running') return;
  const availability = getBuildAvailability();
  if (!availability.ready) { showRvxToast(availability.message); return; }
  if (STATE.engineMode === 'local' || STATE.engineMode === 'browser') {
    if (STATE.activeScreen === 'wizard' && STATE.wizardStep === 8) startReviewedBuild();
    else openDownloadConsentModal();
  } else {
    triggerCloudBuild();
  }
}

function createLocalPatchPayload() {
  const activeSourceObj = STATE.sources.find(s => s.id === STATE.currentSource);
  const activeRelease = STATE.selectedRelease || getSelectedSourceRelease(activeSourceObj, STATE.patchTag);
  const nativeMpp = activeRelease?.capabilities?.nativeMpp || activeSourceObj?.capabilities?.nativeMpp || {};
  const selectedAsset = getSelectedBundleAsset();
  const bundleUrl = selectedAsset?.browser_download_url || nativeMpp.url || activeSourceObj?.bundleUrl || null;
  const bundleFormat = typeof getReleaseEngineFormat === 'function'
    ? getReleaseEngineFormat(activeSourceObj, activeRelease)
    : (String(bundleUrl || '').toLowerCase().endsWith('.reseam') ? 'reseam' : 'morphe');
  const isLocalRelease = Boolean(activeRelease?.isLocalBundle || String(bundleUrl || '').startsWith('rvx-local://'));
  const reseamPublicKey = isLocalRelease
    ? (activeRelease?.reseamPublicKey || nativeMpp?.publicKey || null)
    : (activeRelease?.reseamPublicKey
      || activeSourceObj?.reseamPublicKey
      || nativeMpp?.publicKey
      || (Array.isArray(STATE.allManifestPatches) ? STATE.allManifestPatches.find(p => p?.publicKey)?.publicKey : null)
      || null);
  const packageName = STATE.currentApp?.packageName;
  const stockMode = STATE.stockApkMode === 'custom' ? 'custom' : 'auto';
  const customMatch = stockMode === 'custom'
    && STATE.customStockApk?.path
    && STATE.customStockApk.packageName === packageName
    && STATE.customStockApk.version === STATE.currentVersion
    ? STATE.customStockApk.path
    : null;
  // Keep user-picked custom stock separate from read-only installed APK hints.
  // The daemon strictly validates installed_apk_path read-only and skips mounted/patched APKs.
  const inputApkPath = customMatch;
  const forceRedownloadStock = stockMode === 'auto' && Boolean(STATE.forceRedownloadStock);
  const installedApkPath = stockMode === 'auto' && !forceRedownloadStock && typeof getCleanInstalledStockPath === 'function'
    ? getCleanInstalledStockPath(packageName, STATE.currentVersion)
    : null;
  const allPatchNames = STATE.patches.map(p => p.name);
  const knownSupportedVersions = (Array.isArray(STATE.sourceVersions) && STATE.sourceVersions.length
    ? STATE.sourceVersions
    : (Array.isArray(STATE.availableVersions) ? STATE.availableVersions : [])
  ).filter(item => Number(item?.supportedPatchCount || 0) > 0 && item?.version);
  const selectedNeedsVersionBypass = Boolean(STATE.selectedExternalVersion)
    || (Boolean(STATE.currentVersion) && knownSupportedVersions.length > 0
      && !knownSupportedVersions.some(item => item.version === STATE.currentVersion))
    || (Boolean(STATE.currentVersion) && typeof getPatchVersionCompatibility === 'function' && Array.isArray(STATE.patches) && STATE.patches.some(patch => {
      if (!STATE.selectedPatches?.has?.(patch.name)) return false;
      const compat = getPatchVersionCompatibility(patch, packageName);
      return Boolean(compat && !compat.unrestricted && compat.versions?.size > 0 && !compat.versions.has(STATE.currentVersion));
    }));
  const includedPatches = bundleFormat === 'reseam'
    ? Array.from(STATE.selectedPatches).map(name => {
      const matched = STATE.patches.find(patch => patch.name === name);
      return matched?.id || name;
    })
    : Array.from(STATE.selectedPatches);
  const reseamOptions = [];
  const morpheOptions = [];
  STATE.patches.forEach(patch => {
    if (!STATE.selectedPatches.has(patch.name) || !Array.isArray(patch.options)) return;
    patch.options.forEach(opt => {
      if (!opt?.key) return;
      const overridden = typeof hasPatchOptionOverride === 'function'
        ? hasPatchOptionOverride(patch, opt)
        : STATE.selectedOptions?.[opt.key] !== undefined;
      if (!overridden) return;
      const value = typeof getPatchOptionValue === 'function'
        ? getPatchOptionValue(patch, opt)
        : STATE.selectedOptions[opt.key];
      if (value === undefined) return;
      if (bundleFormat === 'reseam') {
        reseamOptions.push({
          patch: patch.id || patch.name,
          key: opt.key,
          value
        });
      } else {
        morpheOptions.push({
          patch: patch.name,
          key: opt.key,
          value
        });
      }
    });
  });
  const safeFlatOptions = {};
  if (STATE.selectedOptions && typeof STATE.selectedOptions === 'object') {
    Object.entries(STATE.selectedOptions).forEach(([k, v]) => {
      if (typeof isOptionKeySharedAcrossPatches === 'function' && isOptionKeySharedAcrossPatches(k)) return;
      safeFlatOptions[k] = v;
    });
  }
  if (bundleFormat !== 'reseam' && STATE.selectedOptionsByPatch && typeof STATE.selectedOptionsByPatch === 'object') {
    const selectedPatchList = (STATE.patches || []).filter(p => STATE.selectedPatches.has(p.name));
    selectedPatchList.forEach(patch => {
      const scopeKey = patch.id || patch.name;
      const scoped = STATE.selectedOptionsByPatch[scopeKey] || STATE.selectedOptionsByPatch[patch.name];
      if (!scoped || typeof scoped !== 'object') return;
      Object.entries(scoped).forEach(([k, v]) => {
        if (v !== undefined && safeFlatOptions[k] === undefined) {
          safeFlatOptions[k] = v;
        }
      });
    });
  }
  return {
    package_name: packageName,
    input_apk_path: inputApkPath,
    installed_apk_path: installedApkPath,
    stock_mode: stockMode,
    force_redownload_stock: forceRedownloadStock,
    target_version: STATE.currentVersion,
    patch_source: activeSourceObj?.repository || (activeSourceObj?.isLocalBundle ? (activeSourceObj.name || activeSourceObj.id) : STATE.currentSource),
    patch_tag: STATE.patchTag,
    bundle_format: bundleFormat,
    reseam_public_key: reseamPublicKey,
    patch_bundle_url: bundleUrl,
    patch_bundle_size: Number(selectedAsset?.size) > 0 ? Number(selectedAsset.size) : null,
    patch_bundle_sha256: nativeMpp.sha256 || null,
    source_commit: activeRelease?.sourceCommit || null,
    manifest_sha256: activeRelease?.manifestSha256 || null,
    manifest_bytes: Array.isArray(STATE.allManifestPatches) && STATE.allManifestPatches.length
      ? new Blob([JSON.stringify(STATE.allManifestPatches)]).size
      : null,
    // Compatibility metadata was already verified during release selection.
    // Engine only consumes the downloaded bundle, so do not re-fetch manifest.
    manifest_url: null,
    is_root: STATE.targetMode === 'root',
    included_patches: includedPatches,
    excluded_patches: allPatchNames.filter(name => !STATE.selectedPatches.has(name)),
    options: safeFlatOptions,
    morphe_options: bundleFormat !== 'reseam' ? morpheOptions : null,
    reseam_options: reseamOptions,
    download_plan_id: STATE.pendingDownloadPlan?.planId || null,
    workspace_location_id: STATE.storageSelection?.workspaceId || null,
    output_location_id: STATE.storageSelection?.outputId || null,
    morphe_engine_options: {
      keystore_mode: STATE.morpheEngineOptions?.keystoreMode || 'persistent',
      custom_keystore_path: STATE.morpheEngineOptions?.customKeystorePath || null,
      keystore_password: STATE.morpheEngineOptions?.keystorePassword || null,
      keystore_alias: STATE.morpheEngineOptions?.keystoreAlias || null,
      keystore_entry_password: STATE.morpheEngineOptions?.keystoreEntryPassword || null,
      signer_name: STATE.morpheEngineOptions?.signerName || 'Morphe',
      unsigned: STATE.morpheEngineOptions?.keystoreMode === 'unsigned',
      strip_libs: (() => {
        const opts = STATE.morpheEngineOptions;
        if (!opts?.stripLibs) return [];
        const archs = Array.isArray(opts.selectedArchs)
          ? opts.selectedArchs.map(a => String(a || '').trim()).filter(Boolean)
          : [];
        if (!archs.length) return [];
        const allStandard = ['arm64-v8a', 'armeabi-v7a', 'x86_64', 'x86'];
        return allStandard.every(a => archs.includes(a)) ? [] : archs;
      })(),
      bytecode_mode: STATE.morpheEngineOptions?.bytecodeMode || 'STRIP_FAST',
      continue_on_error: STATE.morpheEngineOptions?.continueOnError === true,
      force: STATE.morpheEngineOptions?.force === true || selectedNeedsVersionBypass,
      disable_purge: STATE.morpheEngineOptions?.disablePurge === true,
      secondary_bundle_path: STATE.morpheEngineOptions?.secondaryBundlePath || null,
      include_update_notifier: STATE.targetMode === 'non-root'
        && STATE.morpheEngineOptions?.includeUpdateNotifier === true,
      update_notifier_tag: (STATE.morpheEngineOptions?.updateNotifierTag || '').trim() || null,
      hide_compat_dialog: STATE.morpheEngineOptions?.hideCompatDialog === true,
      compat_target_sdk: null
    }
  };
}

function formatDownloadBytes(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value < 0) return 'size unavailable';
  if (value === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1);
  const amount = value / (1024 ** index);
  return `${amount >= 10 || index === 0 ? amount.toFixed(0) : amount.toFixed(1)} ${units[index]}`;
}

function getSelectedBundleAsset() {
  const source = STATE.sources.find(item => item.id === STATE.currentSource);
  if (!source) return null;
  const releases = STATE.sourceReleases[source.id] || STATE.patchReleases || [];
  const release = STATE.patchTag === 'latest'
    ? releases.find(item => !item.prerelease && !item.draft)
    : STATE.patchTag === 'dev' || STATE.patchTag === 'prerelease'
      ? releases.find(item => item.prerelease && !item.draft)
      : releases.find(item => (item.tag_name || item.name) === STATE.patchTag);
  return sourceReleaseBundleAsset(source, release);
}

function renderDownloadPlanItem(icon, title, detail, state, stateClass = '') {
  return `<div class="download-plan-item">
    <span class="download-plan-icon" aria-hidden="true">${icon}</span>
    <span class="download-plan-copy"><strong>${escapeHtml(title)}</strong><small>${escapeHtml(detail)}</small></span>
    <span class="download-plan-state ${stateClass}">${escapeHtml(state)}</span>
  </div>`;
}


async function triggerBrowserPatchBuild(plan, apkFile) {
  if (!beginBuildSession()) return;
  const controller = new AbortController();
  STATE.browserPatchAbortController?.abort();
  STATE.browserPatchAbortController = controller;
  switchScreen('progress');
  if (typeof showProgressTerminalAfterResourcesReady === 'function') showProgressTerminalAfterResourcesReady();
  setLocalBuildProgress(1, 'Preparing local processing');
  appendTerminalLog('APK stays on this device.', 'I');
  try {
    const output = await RVX_LOCAL_ENGINE.run({
      plan,
      apkFile,
      signal: controller.signal,
      job: createLocalPatchPayload(),
      onProgress(detail) {
        if (detail.artifact) {
          const total = Number(detail.artifactTotal || detail.total || 0);
          const received = Number(detail.artifactReceived || detail.received || 0);
          const percentage = total > 0 ? Math.min(35, Math.round((received / total) * 35)) : 3;
          setLocalBuildProgress(percentage, detail.artifact === 'engine' ? 'Preparing local engine' : 'Preparing source artifacts');
          return;
        }
        const stageLabels = {
          'validate-input': 'Validating APK',
          prepare: 'Preparing local files',
          decode: 'Reading DEX and resources',
          apply: 'Applying patches',
          rebuild: 'Rebuilding APK',
          sign: 'Signing APK',
          verify: 'Verifying output',
          save: 'Preparing output'
        };
        setLocalBuildProgress(Math.max(36, Math.round(Number(detail.progress || 0) * 100)), stageLabels[detail.stage] || 'Processing locally');
      }
    });
    setLocalBuildProgress(100, 'APK completed and verified');
    finishBuildSession({ blob: output });
    appendTerminalLog('APK finished. Choose Save APK to save the output.', 'I');
  } catch (error) {
    if (error?.name === 'AbortError') failBuildSession('Process cancelled. Your configuration is still preserved.', 'cancelled');
    else {
      failBuildSession(error.message);
      appendTerminalLog(`Browser build stopped: ${error.message}`, 'E');
      setLocalBuildProgress(0, error.message);
    }
  } finally {
    if (STATE.browserPatchAbortController === controller) STATE.browserPatchAbortController = null;
  }
}

function setLocalBuildProgress(percent, label) {
  const safePercent = Math.max(0, Math.min(100, Math.round(percent)));
  setText('progressStatusSub', label);
  setText('progressPercentPill', `${safePercent}%`);
  const barFill = document.getElementById('progressBarFill');
  if (barFill) barFill.style.width = `${safePercent}%`;
  document.getElementById('buildProgressTrack')?.setAttribute('aria-valuenow', String(safePercent));
}

function parseDownloadProgress(line) {
  if (!line.startsWith('DOWNLOAD_PROGRESS|')) return null;
  const [, label, receivedRaw, totalRaw] = line.split('|');
  const received = Number(receivedRaw || 0);
  const total = Number(totalRaw || 0);
  return { label, received, total };
}

async function triggerLocalPatch(payload = createLocalPatchPayload()) {
  const activeSourceObj = STATE.sources.find(s => s.id === STATE.currentSource);
  const packageName = STATE.currentApp?.packageName;
  const bundleUrl = payload?.patch_bundle_url || activeSourceObj?.bundleUrl || '';
  if (!bundleUrl || !packageName) {
    if (typeof showRvxToast === 'function') showRvxToast('Selected patch bundle is missing. Please re-select a release on Step 2.');
    return;
  }
  if (!beginBuildSession()) return;

  if (STATE.uiMode === 'morphe') {
    switchScreen('progress');
  } else {
    STATE.tuiScreen = 'logs';
    renderTuiView();
  }

  const heroCard = document.getElementById('postPatchHeroCard');
  if (heroCard) heroCard.classList.add('hidden');
  setLocalBuildProgress(3, 'Starting local process');
  setText('telemetryCpuVal', '—');
  setText('telemetryIoVal', '—');
  setText('telemetryMemVal', '—');

  const appName = STATE.currentApp?.name || 'App';
  appendTerminalLog(`Starting patch for ${appName} v${STATE.currentVersion}`, 'I');
  window.RVXNativeBridge?.setKeepScreenOn?.(true);

  try {
    if (STATE.eventSource) STATE.eventSource.close();
    const controller = new AbortController();
    let statusPollTimer = null;
    const closeBuildWatchers = () => {
      if (statusPollTimer) {
        clearInterval(statusPollTimer);
        statusPollTimer = null;
      }
      controller.abort();
    };
    const reconcileBuildFromDaemonStatus = async () => {
      if (STATE.buildSession?.status !== 'running') return true;
      try {
        const stRes = await fetch(`${STATE.daemonUrl}/api/v1/system/status`, { headers: daemonAuthHeaders() });
        if (!stRes.ok) return false;
        const st = await stRes.json();
        const lb = st?.last_build;
        if (st?.is_patching === false && lb && lb.status === 'succeeded' && lb.path) {
          if (typeof showProgressTerminalAfterResourcesReady === 'function') showProgressTerminalAfterResourcesReady();
          window.RVXNativeBridge?.setKeepScreenOn?.(false);
          STATE.lastOutputApkPath = lb.path;
          finishBuildSession({ path: lb.path, outputPackage: lb.output_package || '' });
          setLocalBuildProgress(100, 'APK completed and ready to use');
          appendTerminalLog(`Verified final output: ${lb.path}`, 'I');
          closeBuildWatchers();
          return true;
        }
        if (st?.is_patching === false && lb && lb.status === 'failed') {
          window.RVXNativeBridge?.setKeepScreenOn?.(false);
          failBuildSession(lb.error || 'Process failed.');
          setText('progressStatusSub', 'Process failed. Check details below.');
          closeBuildWatchers();
          return true;
        }
      } catch (_) {}
      return false;
    };
    STATE.eventSource = { close: closeBuildWatchers };
    const streamResponse = await fetch(`${STATE.daemonUrl}/api/v1/patch/stream`, {
      headers: daemonAuthHeaders(), signal: controller.signal
    });
    if (!streamResponse.ok || !streamResponse.body) throw new Error(`Log stream HTTP ${streamResponse.status}`);
    const res = await fetch(`${STATE.daemonUrl}/api/v1/patch/start`, {
      method: 'POST',
      headers: daemonAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload)
    });

    if (!res.ok) {
      closeBuildWatchers();
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `HTTP ${res.status}`);
    }

    statusPollTimer = setInterval(() => {
      if (STATE.buildSession?.status !== 'running') {
        if (statusPollTimer) { clearInterval(statusPollTimer); statusPollTimer = null; }
        return;
      }
      reconcileBuildFromDaemonStatus();
    }, 2500);

    consumePatchEventStream(streamResponse.body, line => {
      if (line === 'STREAM_READY') return;
      if (processDependencyEvent(line)) return;
      if (typeof processPatchTelemetryEvent === 'function' && processPatchTelemetryEvent(line)) return;
      const download = parseDownloadProgress(line);
      if (download) {
        if (typeof updateDependencyDownloadProgress === 'function') {
          updateDependencyDownloadProgress(download.label, download.received, download.total);
        }
        const ranges = { apk: [1, 10], jre: [10, 20], cli: [20, 30], bundle: [30, 35] };
        const [start, end] = ranges[download.label] || [1, 10];
        const fraction = download.total > 0 ? download.received / download.total : 0;
        const pctLabel = download.total > 0 ? ` (${Math.min(100, Math.round(fraction * 100))}%)` : '';
        setLocalBuildProgress(start + ((end - start) * fraction), `Downloading ${download.label}${pctLabel} · ${formatDownloadBytes(download.received)}${download.total > 0 ? ` / ${formatDownloadBytes(download.total)}` : ''}`);
        setText('telemetryIoVal', formatDownloadBytes(download.received));
        return;
      }
      if (line.startsWith('OUTPUT_FILE|')) {
        const [, path, sizeRaw, outPkg = ''] = line.split('|');
        const size = Number(sizeRaw || 0);
        STATE.lastOutputApkPath = path;
        if (outPkg && STATE.buildSession) STATE.buildSession.outputPackage = outPkg;
        if (typeof setBuildPhaseStepper === 'function') setBuildPhaseStepper('output');
        setLocalBuildProgress(99, `Output ${formatDownloadBytes(size)} saved to ${path}`);
        appendTerminalLog(`Final output: ${path} (${formatDownloadBytes(size)})`, 'I');

        return;
      }
      const isOk = line.includes('completed successfully') || line.includes('succeeded');
      const isErr = line.toLowerCase().includes('error') || line.toLowerCase().includes('failed');

      appendTerminalLog(line, isErr ? '!' : (isOk ? 'I' : 'I'));

      if (line.includes('Checking Java')) setLocalBuildProgress(5, 'Checking Java Runtime');
      else if (line.includes('Morphe CLI is ready')) setLocalBuildProgress(30, 'Morphe engine ready');
      else if (line.includes('Using cached patch bundle')) setLocalBuildProgress(48, 'Loaded patch bundle from cache');
      else if (line.includes('Resolving patch bundle')) setLocalBuildProgress(32, 'Preparing patch bundle');
      else if (line.includes('Executing Morphe CLI')) setLocalBuildProgress(62, 'Applying patches');
      else if (line.includes('Output APK generated')) {
        if (typeof setBuildPhaseStepper === 'function') setBuildPhaseStepper('output');
        setLocalBuildProgress(96, 'Finalizing patched APK');
      }

      if (line.includes('Patching process completed successfully')) {
        window.RVXNativeBridge?.setKeepScreenOn?.(false);
        finishBuildSession({ path: STATE.lastOutputApkPath, outputPackage: STATE.buildSession?.outputPackage || '' });
        setLocalBuildProgress(100, STATE.buildSession.status === 'succeeded' ? 'APK completed and ready to use' : 'Output could not be verified yet');
        if (STATE.eventSource) STATE.eventSource.close();
      } else if (line.includes('Patching failed') && STATE.buildSession.status === 'running') {
        window.RVXNativeBridge?.setKeepScreenOn?.(false);
        failBuildSession(line);
        setText('progressStatusSub', 'Process failed. Check details below.');
        if (STATE.eventSource) STATE.eventSource.close();
      }
    }).then(async () => {
      if (STATE.buildSession.status === 'running') {
        const reconciled = await reconcileBuildFromDaemonStatus();
        if (!reconciled && STATE.buildSession.status === 'running') {
          failBuildSession('Log connection ended before output was verified. Check running device tasks before retrying.');
        }
      }
      if (statusPollTimer) { clearInterval(statusPollTimer); statusPollTimer = null; }
    }).catch(async error => {
      window.RVXNativeBridge?.setKeepScreenOn?.(false);
      if (statusPollTimer) { clearInterval(statusPollTimer); statusPollTimer = null; }
      if (error.name !== 'AbortError') {
        const reconciled = await reconcileBuildFromDaemonStatus();
        if (!reconciled && STATE.buildSession.status === 'running') {
          failBuildSession(`Connection lost: ${error.message}. On-device processing may still be running.`);
          appendTerminalLog(`Log stream disconnected: ${error.message}`, '!');
        }
      }
    });
  } catch (err) {
    window.RVXNativeBridge?.setKeepScreenOn?.(false);
    STATE.eventSource?.close();
    appendTerminalLog(`Failed to start patching: ${err.message}`, '!');
    failBuildSession(err.message);
    setText('progressStatusSub', 'Failed to start process');
  }
}

function daemonAuthHeaders(extra = {}) {
  const token = RVX_STORAGE.session.getItem('rvx_daemon_token') || '';
  return token ? { ...extra, 'X-RVX-Token': token } : extra;
}

async function consumePatchEventStream(stream, onLine) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
    const frames = buffer.split(/\r?\n\r?\n/);
    buffer = frames.pop() || '';
    frames.forEach(frame => frame.split(/\r?\n/).filter(line => line.startsWith('data:')).forEach(line => onLine(line.slice(5).trimStart())));
    if (done) break;
  }
}

async function triggerCloudBuild() {
  if (!STATE.authToken) {
    document.getElementById('settingsModal')?.classList.remove('hidden');
    return;
  }

  const progressModal = document.getElementById('buildProgressModal');
  const statusMsg = document.getElementById('buildStatusMsg');
  const linksBox = document.getElementById('buildActionLinks');
  const runLink = document.getElementById('linkActionsRun');

  if (progressModal) progressModal.classList.remove('hidden');
  if (linksBox) linksBox.classList.add('hidden');
  if (statusMsg) statusMsg.textContent = 'Connecting to GitHub Actions runner...';

  const allPatchNames = STATE.patches.map(p => p.name);
  const excludedPatches = allPatchNames.filter(name => !STATE.selectedPatches.has(name));
  const includedPatches = Array.from(STATE.selectedPatches);

  try {
    const payload = {
      event_type: 'build-rvx',
      client_payload: {
        package_name: STATE.currentApp?.packageName || 'com.google.android.youtube',
        app_name: STATE.currentApp?.name || 'YouTube',
        target_version: STATE.currentVersion,
        youtube_version: STATE.currentVersion,
        patch_source: STATE.currentSource,
        patch_tag: STATE.patchTag || 'dev',
        arch: 'all',
        build_mode: 'test',
        included_patches: includedPatches,
        excluded_patches: excludedPatches,
        options: STATE.selectedOptions
      }
    };

    const res = await fetch('https://api.github.com/repos/Zy0x/YouTube-Revanced/dispatches', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${STATE.authToken}`,
        'Accept': 'application/vnd.github.v3+json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    if (res.status === 204 || res.ok) {
      if (statusMsg) statusMsg.textContent = `Build Dispatched for YouTube v${STATE.currentVersion}.`;
      if (linksBox) linksBox.classList.remove('hidden');
      if (runLink) runLink.href = 'https://github.com/Zy0x/YouTube-Revanced/actions';
    } else {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.message || `Response code: ${res.status}`);
    }
  } catch (err) {
    if (statusMsg) statusMsg.textContent = `Cloud Build Error: ${err.message}`;
  }
}

function stripAnsiAndControl(text) {
  return String(text || '')
    .replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '')
    .replace(/\uFFFD\[[0-9;?]*m/g, '')
    .replace(/\r/g, '')
    .trimEnd();
}

function processPatchTelemetryEvent(line) {
  if (!line.startsWith('PATCH_PROGRESS|')) return false;
  const parts = line.split('|');
  const kind = parts[1] || '';
  STATE.buildSession ||= {};
  STATE.buildSession.patchStats ||= { applied: 0, skipped: 0, failed: 0, total: 0 };
  const stats = STATE.buildSession.patchStats;

  if (kind === 'phase') {
    const [, , phase = '', label = '', pctRaw = '50'] = parts;
    const pct = Number(pctRaw) || 50;
    setLocalBuildProgress(pct, label || phase);
    if (typeof setBuildPhaseStepper === 'function') {
      if (['LOAD_SIGNING_KEY', 'REWRITE_OUTPUT', 'SIGN_ARTIFACTS'].includes(phase)) {
        setBuildPhaseStepper('sign');
      } else {
        setBuildPhaseStepper('patch');
      }
    }
    return true;
  }

  if (kind === 'patch_start') {
    const [, , id = '', completedRaw = '0', totalRaw = '0'] = parts;
    const shortId = id.includes('.') ? id.split('.').pop() : id;
    const completed = Number(completedRaw) || 0;
    const total = Number(totalRaw) || 0;
    stats.total = Math.max(stats.total, total);
    document.getElementById('progressTelemetryRow')?.classList.remove('hidden');
    setText('telemetryCurrentPatch', `Processing: ${shortId || id}`);
    if (total > 0) setText('progressPatchRatio', `${completed}/${Math.max(total, completed)} patches`);
    return true;
  }

  if (kind === 'patch_done') {
    const [, , id = '', status = '', completedRaw = '0', totalRaw = '0', pctRaw = '60'] = parts;
    const completed = Number(completedRaw) || 0;
    const total = Number(totalRaw) || 0;
    const pct = Number(pctRaw) || 60;
    stats.total = Math.max(stats.total, total);
    if (status === 'applied') stats.applied += 1;
    else if (status === 'failed') stats.failed += 1;
    else stats.skipped += 1;
    document.getElementById('progressTelemetryRow')?.classList.remove('hidden');
    setText('telemetryAppliedCount', String(stats.applied));
    setText('telemetrySkippedCount', String(stats.skipped));
    setText('telemetryFailedCount', String(stats.failed));
    const shortId = id.includes('.') ? id.split('.').pop() : id;
    setText('telemetryCurrentPatch', `${status === 'failed' ? '✗' : (status === 'applied' ? '✓' : '↷')} ${shortId || id}`);
    if (total > 0) setText('progressPatchRatio', `${completed}/${Math.max(total, completed)} patches`);
    setLocalBuildProgress(pct, `Applying patches (${completed}/${Math.max(total, completed)})`);
    return true;
  }

  if (kind === 'summary') {
    const [, , appliedRaw = '0', skippedRaw = '0', failedRaw = '0', durationRaw = '0'] = parts;
    stats.applied = Number(appliedRaw) || stats.applied;
    stats.skipped = Number(skippedRaw) || stats.skipped;
    stats.failed = Number(failedRaw) || stats.failed;
    const sec = ((Number(durationRaw) || 0) / 1000).toFixed(1);
    document.getElementById('progressTelemetryRow')?.classList.remove('hidden');
    setText('telemetryAppliedCount', String(stats.applied));
    setText('telemetrySkippedCount', String(stats.skipped));
    setText('telemetryFailedCount', String(stats.failed));
    setText('telemetryCurrentPatch', `Finished in ${sec}s`);
    setText('progressPatchRatio', `${stats.applied} applied`);
    if (typeof setBuildPhaseStepper === 'function') setBuildPhaseStepper('output');
    setLocalBuildProgress(94, 'Validating and saving final APK');
    return true;
  }
  return false;
}

function appendTerminalLog(rawLine, type = 'I') {
  const line = stripAnsiAndControl(rawLine);
  const trimmed = line.trim();
  if (!trimmed) return;
  if (/^[=\-]{6,}$/.test(trimmed) || /^[🚀🎉]\s*[=]{4,}$/.test(trimmed)) return;
  if (/^\[DEBUG\]/i.test(trimmed)) return;

  STATE.logHistory.push({ type, text: line });
  if (STATE.logHistory.length > 1500) {
    STATE.logHistory.splice(0, STATE.logHistory.length - 1500);
  }

  setText('logLineCountPill', `${STATE.logHistory.length} ${STATE.logHistory.length === 1 ? 'line' : 'lines'}`);

  const list = document.getElementById('morpheStructuredLogs');
  const feed = document.getElementById('terminalBody');
  if (list) {
    let badgeText = type;
    let badgeClass = 'log-badge-info';
    let rowClass = 'morphe-log-row';
    let displayMsg = trimmed;

    if (type === '!' || trimmed.startsWith('✗') || trimmed.startsWith('❌') || /^\[ERROR\]/i.test(trimmed)) {
      badgeText = '!';
      badgeClass = 'log-badge-err';
      rowClass += ' is-err';
      displayMsg = trimmed.replace(/^(?:✗|❌|\[ERROR\])\s*/i, '');
    } else if (trimmed.startsWith('✓') || trimmed.startsWith('✅') || trimmed.includes('completed successfully')) {
      badgeText = '✓';
      badgeClass = 'log-badge-ok';
      rowClass += ' is-ok';
      displayMsg = trimmed.replace(/^(?:✓|✅)\s*/, '');
    } else if (trimmed.startsWith('↷')) {
      badgeText = '↷';
      badgeClass = 'log-badge-skip';
      rowClass += ' is-skip';
      displayMsg = trimmed.replace(/^↷\s*/, '');
    } else if (trimmed.startsWith('⚠') || /^\[WARN(?:ING)?\]/i.test(trimmed)) {
      badgeText = '!';
      badgeClass = 'log-badge-warn';
      rowClass += ' is-warn';
      displayMsg = trimmed.replace(/^(?:⚠️?|\[WARN(?:ING)?\])\s*/i, '');
    } else if (trimmed.startsWith('⚙') || trimmed.startsWith('⚡')) {
      badgeText = '⚙';
      badgeClass = 'log-badge-stage';
      rowClass += ' is-stage';
      displayMsg = trimmed.replace(/^(?:⚙️?|⚡)\s*/, '');
    } else {
      displayMsg = trimmed
        .replace(/^\[INFO\]\s*/i, '')
        .replace(/^(?:📦|🔑|📥|🚀|🎉)\s*/, '');
    }

    const row = document.createElement('div');
    row.className = rowClass;
    row.innerHTML = `
      <span class="log-badge ${badgeClass}">${escapeHtml(badgeText)}</span>
      <span class="log-msg">${escapeHtml(displayMsg)}</span>
    `;
    const nearBottom = !feed || (feed.scrollHeight - feed.scrollTop - feed.clientHeight < 96) || STATE.logHistory.length < 30;
    list.appendChild(row);
    if (list.children.length > 450 && list.firstElementChild) {
      list.firstElementChild.remove();
    }
    if (feed && nearBottom) feed.scrollTop = feed.scrollHeight;
  }

  if (STATE.uiMode === 'tui' && STATE.tuiScreen === 'logs') {
    const tuiBody = document.getElementById('tuiDialogBody');
    if (tuiBody && typeof appendTuiLogEntry === 'function') {
      appendTuiLogEntry(tuiBody, { type, text: line });
    } else if (typeof renderTuiView === 'function') {
      renderTuiView();
    }
  }
}

function showPatchNotesModal(specificTag) {
  const modal = document.getElementById('patchNotesModal');
  const content = document.getElementById('patchNotesContent');
  const title = document.getElementById('modalPatchNotesTitle');
  if (!modal || !content) return;

  const currentTag = (typeof specificTag === 'string' && specificTag) ? specificTag : (STATE.patchTag || 'dev');
  const releases = STATE.patchReleases || [];
  let foundRelease = null;

  if (currentTag === 'dev') {
    foundRelease = releases.find(r => r.prerelease && !r.draft);
  } else if (currentTag === 'latest') {
    foundRelease = releases.find(r => !r.prerelease && !r.draft);
  } else {
    foundRelease = releases.find(r => r.tag_name === currentTag);
  }

  if (foundRelease) {
    const channelTag = foundRelease.isLocalBundle ? 'Local bundle' : foundRelease.prerelease ? 'Dev' : 'Stable';
    const releaseLabel = typeof formatReleaseDisplayTag === 'function'
      ? formatReleaseDisplayTag(foundRelease, foundRelease.tag_name)
      : (foundRelease.name || foundRelease.tag_name);
    if (title) title.textContent = `Release Notes · ${releaseLabel}`;
    content.innerHTML = `<div class="notes-release-tag">${escapeHtml(releaseLabel)} · ${channelTag}</div>${renderReleaseNotesMarkdown(foundRelease.body)}`;
  } else {
    const fallbackLabel = typeof formatReleaseDisplayTag === 'function'
      ? formatReleaseDisplayTag(null, currentTag)
      : currentTag.toUpperCase();
    if (title) title.textContent = `Release Notes (${fallbackLabel})`;
    content.innerHTML = `<p><strong>Active channel:</strong> ${escapeHtml(fallbackLabel)}<br><strong>Source:</strong> ${escapeHtml(getSourceDisplayName(STATE.currentSource))}</p>`;
  }

  modal.classList.remove('hidden');
}

window.addEventListener('rvx:signature_mismatch', () => {
  const alert = document.getElementById('signatureConflictAlert');
  if (alert) {
    alert.classList.remove('hidden');
    alert.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
});
