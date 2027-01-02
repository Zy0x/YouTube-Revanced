/**
 * YouTube RVX — Setup Wizard & Returning Dashboard Orchestrator
 * Version: 2.1.15
 */

let silentDevClicks = 0;
let silentDevTimer = null;
let wizardOverlayReturnFocus = null;
let wizardVersionTab = 'recommended';
let otherVersionsSearchTimer = null;
let pendingExternalVersion = '';
let wizardRefreshInFlight = false;

function resetWizardSelections() {
  STATE.currentApp = null;
  STATE.currentSource = null;
  STATE.patchTag = '';
  STATE.selectedRelease = null;
  STATE.patchReleases = [];
  STATE.channelLoading = false;
  STATE.channelLoadToken += 1;
  STATE.currentVersion = '';
  resetBrowserPatchState();
  STATE.showAllVersions = false;
  STATE.sourceVersions = [];
  wizardVersionTab = 'recommended';
  resetOtherVersionCatalog();
  STATE.targetMode = null;
  STATE.modeEditorExpanded = true;
  STATE.patches = [];
  STATE.allManifestPatches = [];
  STATE.selectedPatches.clear();
  STATE.selectedOptions = {};
  STATE.selectedOptionsByPatch = {};
  STATE.patchSearchQuery = '';
  STATE.patchListFilter = 'all';
  STATE.patchGroup = '';
  STATE.activePreset = '';
  STATE.stockApkMode = 'auto';
  STATE.customStockApk = null;
  STATE.forceRedownloadStock = false;
  if (STATE.morpheEngineOptions) {
    STATE.morpheEngineOptions.includeUpdateNotifier = false;
    STATE.morpheEngineOptions.hideCompatDialog = false;
  }
}

function updateWizardNavigationState() {
  const source = STATE.sources.find(item => item.id === STATE.currentSource);
  const sourceReady = Boolean(
    source
    && STATE.currentApp
    && isSourceCompatibleWithApp(source.id, STATE.currentApp.packageName)
    && source.bundleStatus === 'ready'
    && !STATE.channelLoading
  );
  const states = [
    ['btnWizStep1Next', Boolean(STATE.currentApp), 'Select an app first'],
    ['btnWizStep2Next', sourceReady && Boolean(STATE.patchTag), STATE.channelLoading ? 'Verifying selected source metadata' : 'Select a source and release channel first'],
    ['btnWizStep3Next', Boolean(STATE.currentVersion), 'Select an APK version first'],
    ['btnWizStep4Next', Boolean(STATE.targetMode), 'Select an installation method first'],
    ['btnWizStep5Next', STATE.selectedPatches.size > 0, 'Select at least one patch feature first'],
    ['btnWizStep7Next', Boolean(STATE.wizardStorageDraft?.workspace && STATE.wizardStorageDraft?.output), 'Select Workspace and Output folders first']
  ];
  states.forEach(([id, enabled, hint]) => {
    const button = document.getElementById(id);
    if (!button) return;
    button.disabled = !enabled;
    button.title = enabled ? '' : hint;
    const step = id.match(/Step(\d)/)?.[1];
    setText(`wizardStep${step}Hint`, enabled ? (step === '1' ? `Selected: ${STATE.currentApp?.name}` : '') : hint);
    if (step) button.setAttribute('aria-describedby', `wizardStep${step}Hint`);
  });
}

function initWizardOrDashboard() {
  const wizardScreen = document.getElementById('screenWizard');
  const homeScreen = document.getElementById('screenHome');

  if (STATE.setupCompleted) {
    if (wizardScreen) wizardScreen.classList.remove('active');
    if (homeScreen) homeScreen.classList.add('active');
    renderAppCardsWithConfigStatus();
    switchScreen('home');
    updatePreflightDoctor();
  } else {
    resetWizardSelections();
    goToWizardStep(1);
    switchScreen('wizard');
  }
}

function mountWizardPatchSelectionPages() {
  const pane = document.getElementById('wizardStep2');
  if (!pane) return;
  let host = pane.querySelector('.wizard-patch-subpages');
  if (!host) {
    host = document.createElement('div');
    host.className = 'wizard-patch-subpages';
    pane.appendChild(host);
  }
  [
    ['modalWizardSourcePicker', 'wizard-source-subpage'],
    ['modalPatchTagPicker', 'wizard-release-subpage']
  ].forEach(([id, pageClass]) => {
    const page = document.getElementById(id);
    if (!page) return;
    page.classList.remove('modal-overlay', 'wizard-full-page-overlay', 'wizard-release-page-overlay');
    page.classList.add('wizard-patch-subpage', pageClass, 'hidden');
    page.removeAttribute('aria-modal');
    page.setAttribute('role', 'region');
    host.appendChild(page);
  });
}

function goToWizardStep(step, options = {}) {
  if (step < 1 || step > 8) return;
  const previousStep = STATE.wizardStep;
  if ((previousStep === 5 || step >= 6) && STATE.selectedPatches?.size > 0 && typeof savePatchSelectionDraft === 'function') {
    savePatchSelectionDraft();
  }
  if (step === 2) mountWizardPatchSelectionPages();
  if (step !== 2) {
    document.getElementById('modalWizardSourcePicker')?.classList.add('hidden');
    document.getElementById('modalPatchTagPicker')?.classList.add('hidden');
  }
  if (STATE.wizardStep === 8 && step !== 8) invalidateWizardReview();
  STATE.wizardStep = step;

  // Present eight internal decisions as four clear stages.
  const stageStarts = [1, 2, 7, 8];
  const currentStage = step >= 8 ? 4 : step >= 7 ? 3 : step >= 2 ? 2 : 1;
  const nodes = document.querySelectorAll('.wizard-step-node');
  nodes.forEach((node, idx) => {
    const stageIndex = idx + 1;
    const nodeStep = Number(node.dataset.step) || stageStarts[idx];
    node.classList.toggle('active', stageIndex === currentStage);
    node.classList.toggle('completed', stageIndex < currentStage);
    if (stageIndex === currentStage) node.setAttribute('aria-current', 'step');
    else node.removeAttribute('aria-current');
    node.disabled = stageIndex > currentStage;
  });

  const progressLine = document.getElementById('wizardStepperProgress');
  if (progressLine) {
    const pct = ((step - 1) / 7) * 100;
    progressLine.style.width = `${pct}%`;
  }

  // M3 Minimalist Stepper Update
  const m3Bar = document.getElementById('wizardProgressBar');
  if (m3Bar) {
    m3Bar.style.width = `${currentStage / 4 * 100}%`;
  }
  const refreshButton = document.getElementById('btnWizardStepRefresh');
  refreshButton?.classList.toggle('hidden', ![1, 2, 3, 5].includes(step));
  const appSearchToggle = document.getElementById('wizardAppSearchToggle');
  if (appSearchToggle && ![1, 2, 3, 5].includes(step)) appSearchToggle.hidden = true;
  if (typeof clearWizardBackToTopTimer === 'function') {
    [1, 3, 4, 5, 6, 7, 8, 'sources', 'releases'].forEach(key => { if (key !== step) clearWizardBackToTopTimer(key); });
  }
  if (typeof registerWizardBackToTop === 'function' && [3, 4, 6, 7, 8].includes(step)) {
    const pane = document.getElementById(`wizardStep${step}`);
    registerWizardBackToTop({
      step,
      scrollable: pane?.querySelector('.wizard-pane-scrollable'),
      fab: document.getElementById(`btnWizardStep${step}BackToTop`),
      onScrollSync: step === 3 && typeof syncWizardVersionSearchToggle === 'function'
        ? () => syncWizardVersionSearchToggle()
        : null
    })?.sync(false);
  }
  const detailLabels = ['app', 'patch source', 'APK version', 'install method', 'patch features', 'advanced settings', 'storage location', 'review choices'];
  if (refreshButton) {
    refreshButton.setAttribute('aria-label', `Refresh ${detailLabels[step - 1]}`);
    refreshButton.title = `Refresh ${detailLabels[step - 1]}`;
  }

  // Switch Active Step Pane
  for (let i = 1; i <= 8; i++) {
    const pane = document.getElementById(`wizardStep${i}`);
    if (pane) pane.classList.toggle('active', i === step);
  }

  // Render content for target step
  switch (step) {
    case 1:
      renderWizardAppStep();
      break;
    case 2:
      renderWizardSourceStep();
      if (!options.skipAutoOpenPicker) {
        requestAnimationFrame(() => {
          if (STATE.wizardStep !== 2) return;
          if (previousStep === 3 && STATE.currentSource && STATE.patchTag) openPatchTagPickerModal();
          else document.getElementById('btnOpenWizardSourcePicker')?.click();
        });
      }
      break;
    case 3:
      renderWizardVersionStep();
      break;
    case 4:
      renderWizardModeAndPatchesStep();
      break;
    case 5:
      if (!STATE.selectedPatches.size && STATE.patches?.length) {
        const restored = typeof restorePatchSelectionDraft === 'function' && restorePatchSelectionDraft();
        if (!restored && typeof applyCuratedPreset === 'function') {
          applyCuratedPreset('balanced');
        }
      }
      renderWizardModeAndPatchesStep();
      break;
    case 6:
      renderMorpheEnginePanel(document.getElementById('viewCurateEngine'));
      break;
    case 7:
      renderWizardStorageStep();
      break;
    case 8:
      renderWizardBuildStep();
      prepareWizardReview();
      break;
  }

  updateWizardNavigationState();
  updateWizardRefreshStatus();

  window.scrollTo({ top: 0, behavior: 'instant' });
  requestAnimationFrame(() => document.querySelector(`#wizardStep${step} .wizard-pane-title`)?.focus({ preventScroll: true }));
  renderRuntimeAvailability();
}

function updateWizardRefreshStatus(message = '') {
  const status = document.getElementById('wizardRefreshStatus');
  if (!status) return;
  if (message) {
    status.textContent = message;
    status.dataset.short = (message.startsWith('Updating') || message.startsWith('Checking')) ? 'Loading'
      : message.startsWith('Failed') ? 'Failed' : message.startsWith('Partial') ? 'Limit' : '';
    status.title = message;
    status.classList.add('is-visible');
    return;
  }
  const entry = STATE.stepRefreshState[STATE.wizardStep];
  if (!entry?.updatedAt) {
    status.textContent = '';
    status.title = '';
    status.dataset.short = '';
    status.classList.remove('is-visible');
    return;
  }
  const updatedAt = new Date(entry.updatedAt);
  const time = `${String(updatedAt.getHours()).padStart(2, '0')}:${String(updatedAt.getMinutes()).padStart(2, '0')}`;
  status.textContent = entry.ok === false ? 'Failed' : entry.partial ? 'Cached' : `Updated ${time}`;
  status.dataset.short = entry.ok === false ? 'Failed' : entry.partial ? 'Cached' : time;
  status.title = entry.ok === false
    ? `Update failed: ${entry.error || 'unknown error'}. Previous data is still used.`
    : entry.partial ? `Using cached metadata (${time}); some sources are rate-limited.` : `Metadata last updated ${time}`;
  status.classList.add('is-visible');
}

async function settleWizardRefreshIcon(button) {
  const icon = button.querySelector('svg');
  if (!icon) {
    button.classList.remove('is-loading');
    return;
  }

  const transform = getComputedStyle(icon).transform;
  let angle = 0;
  try {
    if (transform && transform !== 'none') {
      const matrix = new DOMMatrixReadOnly(transform);
      angle = (Math.atan2(matrix.b, matrix.a) * 180 / Math.PI + 360) % 360;
    }
  } catch { /* Older WebViews fall back to stopping the CSS animation. */ }

  button.classList.remove('is-loading');
  const remainingDegrees = (360 - angle) % 360;
  if (remainingDegrees < 1 || typeof icon.animate !== 'function') return;

  // Finish the current revolution at its natural orientation instead of
  // snapping the arrows back to zero degrees when the request resolves.
  const settleAnimation = icon.animate([
    { transform: `rotate(${angle}deg)` },
    { transform: 'rotate(360deg)' }
  ], { duration: remainingDegrees, easing: 'linear', fill: 'forwards' });
  try { await settleAnimation.finished; } catch { /* The view may be closed. */ }
  settleAnimation.cancel();
}

function sourceHasSelectedTag(source, tag) {
  const releases = STATE.sourceReleases[source?.id] || [];
  if (tag === 'latest') return releases.some(item => !item.prerelease && !item.draft);
  if (tag === 'dev' || tag === 'prerelease') return releases.some(item => item.prerelease && !item.draft);
  return releases.some(item => (item.tag_name || item.name) === tag && !item.draft);
}

async function refreshWizardStep() {
  const step = STATE.wizardStep;
  const button = document.getElementById('btnWizardStepRefresh');
  if (!button || button.disabled || wizardRefreshInFlight) return;
  wizardRefreshInFlight = true;
  button.disabled = true;
  button.classList.add('is-loading');
  button.setAttribute('aria-busy', 'true');
  updateWizardRefreshStatus('Refreshing…');

  const snapshot = {
    source: STATE.currentSource,
    tag: STATE.patchTag,
    appPackage: STATE.currentApp?.packageName || '',
    version: STATE.currentVersion,
    external: STATE.selectedExternalVersion ? { ...STATE.selectedExternalVersion } : null,
    patches: new Set(STATE.selectedPatches),
    options: { ...STATE.selectedOptions },
    optionsByPatch: JSON.parse(JSON.stringify(STATE.selectedOptionsByPatch || {})),
    includeUpdateNotifier: Boolean(STATE.morpheEngineOptions?.includeUpdateNotifier),
    updateNotifierTag: String(STATE.morpheEngineOptions?.updateNotifierTag || '').trim(),
    hideCompatDialog: Boolean(STATE.morpheEngineOptions?.hideCompatDialog),
    targetMode: STATE.targetMode,
    allManifestPatches: STATE.allManifestPatches,
    patchList: STATE.patches,
    sourceVersions: STATE.sourceVersions,
    availableVersions: STATE.availableVersions,
    otherVersions: STATE.otherVersions,
    otherVersionsTotal: STATE.otherVersionsTotal,
    otherVersionsNextOffset: STATE.otherVersionsNextOffset,
    otherVersionsQuery: STATE.otherVersionsQuery,
    otherVersionsChannel: STATE.otherVersionsChannel,
    releases: STATE.patchReleases
  };
  const contextIsCurrent = () => STATE.wizardStep === step
    && STATE.currentApp?.packageName === snapshot.appPackage
    && STATE.currentSource === snapshot.source;

  let ok = true;
  let refreshPartial = false;
  try {
    if (step === 1) {
      const results = await Promise.all([
        refreshRegistryCatalogNow({ render: false, refreshAppMetadata: false }),
        refreshRegistryAppMetadata(true, { render: false })
      ]);
      ok = results.some(Boolean);
      refreshPartial = results.some(result => !result);
      STATE.availableApps = getAllSupportedApps();
      if (STATE.currentApp && !STATE.availableApps.some(app => app.packageName === STATE.currentApp.packageName)) {
        resetWizardSelections();
      }
      renderWizardAppStep();
      updateWizardNavigationState();
    } else if (step === 2) {
      if (typeof refreshWizardStep2 === 'function') {
        const result = await refreshWizardStep2({ snapshot, contextIsCurrent });
        ok = result.ok;
        refreshPartial = Boolean(result.partial);
      } else {
        const source = STATE.sources.find(item => item.id === snapshot.source);
        if (!source) throw new Error('Selected source is no longer available');
        await loadSourceReleaseList(source, true);
        renderWizardSourceStep();
      }
    } else {
      if (!snapshot.source || !snapshot.tag) throw new Error('Source or release not selected');
      ok = await fetchAndRenderPatches(snapshot.source, true);
      if (!ok) throw new Error('Active source metadata could not be updated');

      const sourceVersionStillValid = STATE.sourceVersions.some(item => item.version === snapshot.version);
      STATE.selectedExternalVersion = sourceVersionStillValid ? null : snapshot.external;
      STATE.currentVersion = sourceVersionStillValid || snapshot.external?.version === snapshot.version
        ? snapshot.version
        : '';

      if (step >= 4) {
        if (!contextIsCurrent()) return;
        STATE.optionPreviewCache = {};
        STATE.forceOptionPreviewRefresh = true;
        const names = new Set(STATE.patches.map(patch => patch.name));
        STATE.selectedPatches = new Set([...snapshot.patches].filter(name => names.has(name)));
        const optionKeys = new Set(STATE.patches.flatMap(patch => (patch.options || []).map(option => option.key).filter(Boolean)));
        STATE.selectedOptions = Object.fromEntries(Object.entries(snapshot.options).filter(([key]) => optionKeys.has(key)));
        const nextByPatch = {};
        Object.entries(snapshot.optionsByPatch || {}).forEach(([scope, bucket]) => {
          const matchedPatch = STATE.patches.find(patch => (patch.id || patch.name) === scope || patch.name === scope);
          if (!matchedPatch || !bucket || typeof bucket !== 'object') return;
          const validKeys = new Set((matchedPatch.options || []).map(option => option.key).filter(Boolean));
          const filtered = Object.fromEntries(Object.entries(bucket).filter(([key]) => validKeys.has(key)));
          if (Object.keys(filtered).length) nextByPatch[matchedPatch.id || matchedPatch.name] = filtered;
        });
        STATE.selectedOptionsByPatch = nextByPatch;
        if (STATE.morpheEngineOptions) {
          STATE.morpheEngineOptions.includeUpdateNotifier = snapshot.includeUpdateNotifier;
          STATE.morpheEngineOptions.updateNotifierTag = snapshot.updateNotifierTag || '';
          STATE.morpheEngineOptions.hideCompatDialog = snapshot.hideCompatDialog;
        }
        STATE.targetMode = snapshot.targetMode;
      }

      if (snapshot.otherVersions.length) {
        await fetchKnownAppVersions({
          offset: 0,
          q: snapshot.otherVersionsQuery,
          channel: snapshot.otherVersionsChannel,
          refresh: true
        });
      }
      if (step === 3) renderWizardVersionStep();
      if (step === 4) renderWizardModeAndPatchesStep();
      if (step === 5) renderWizardModeAndPatchesStep();
      if (step === 6) renderMorpheEnginePanel(document.getElementById('viewCurateEngine'));
      if (step === 7) renderWizardStorageStep();
      if (step === 8) {
        renderWizardBuildStep();
        prepareWizardReview();
        const valid = Boolean(STATE.currentVersion && STATE.targetMode && STATE.selectedPatches.size);
        if (!valid) {
          updateWizardBuildValidation('Some selections are no longer available after the update.');
          throw new Error('Some selections are no longer available. Go back to the relevant step.');
        }
      }
    }
    if (!ok) throw new Error('Update failed');
    STATE.stepRefreshState[step] = { updatedAt: Date.now(), ok: true, partial: refreshPartial };
    updateWizardRefreshStatus();
  } catch (error) {
    if (contextIsCurrent() && step > 1) {
      STATE.currentSource = snapshot.source;
      STATE.patchTag = snapshot.tag;
      STATE.allManifestPatches = snapshot.allManifestPatches;
      STATE.patches = snapshot.patchList;
      STATE.sourceVersions = snapshot.sourceVersions;
      STATE.availableVersions = snapshot.availableVersions;
      STATE.otherVersions = snapshot.otherVersions;
      STATE.otherVersionsTotal = snapshot.otherVersionsTotal;
      STATE.otherVersionsNextOffset = snapshot.otherVersionsNextOffset;
      STATE.otherVersionsQuery = snapshot.otherVersionsQuery;
      STATE.otherVersionsChannel = snapshot.otherVersionsChannel;
      STATE.patchReleases = snapshot.releases;
      STATE.currentVersion = snapshot.version;
      STATE.selectedExternalVersion = snapshot.external;
      STATE.selectedPatches = snapshot.patches;
      STATE.selectedOptions = snapshot.options;
      STATE.selectedOptionsByPatch = snapshot.optionsByPatch || {};
      STATE.targetMode = snapshot.targetMode;
      if (step === 2) renderWizardSourceStep();
      if (step === 3) renderWizardVersionStep();
      if (step === 4) renderWizardModeAndPatchesStep();
      if (step === 5) renderWizardModeAndPatchesStep();
      if (step === 8) {
        renderWizardBuildStep();
        if (!STATE.currentVersion || !STATE.targetMode || STATE.selectedPatches.size === 0) {
          updateWizardBuildValidation(error.message);
        }
      }
    }
    STATE.stepRefreshState[step] = { updatedAt: Date.now(), ok: false, error: error.message };
    if (STATE.wizardStep === step) updateWizardRefreshStatus();
  } finally {
    await settleWizardRefreshIcon(button);
    wizardRefreshInFlight = false;
    button.disabled = false;
    button.removeAttribute('aria-busy');
    button.blur();
    updateWizardNavigationState();
    if (STATE.wizardStep !== step) updateWizardRefreshStatus();
  }
}



function selectWizardVersionTab(tab) {
  wizardVersionTab = tab === 'all' ? 'all' : 'recommended';
  if (wizardVersionTab !== 'all') resetHeaderSearchPin?.(3);
  const scrollEl = document.getElementById('wizardStep3Scroll');
  if (scrollEl) scrollEl.scrollTop = 0;
  document.getElementById('externalVersionWarning')?.classList.add('hidden');
  if (wizardVersionTab === 'all' && STATE.otherVersions.length === 0 && !STATE.otherVersionsLoading && !STATE.otherVersionsRefreshedAt) {
    loadOtherVersions({ reset: true });
  } else {
    renderWizardVersionStep();
  }
}

function resetWizardVersionTab() {
  wizardVersionTab = 'recommended';
  const errEl = document.getElementById('manualVersionError');
  if (errEl) {
    errEl.textContent = '';
    errEl.classList.add('hidden');
  }
  const drawer = document.getElementById('drawerManualVersion');
  const icon = document.getElementById('manualVersionToggleIcon');
  if (drawer && !drawer.classList.contains('hidden')) drawer.classList.add('hidden');
  if (icon) icon.textContent = '▾';
}

function setVersionSelectionInPlace(selectedVersion) {
  document.querySelectorAll('#wizardVersionList .version-choice-row').forEach(row => {
    const selected = row.dataset.version === selectedVersion;
    row.classList.toggle('active', selected);
    row.setAttribute('aria-checked', selected ? 'true' : 'false');
    const radio = row.querySelector('.version-choice-radio');
    if (radio) radio.innerHTML = selected ? SVG_CHECK : '';
  });
}

function renderWizardVersionStep({ preserveScroll = false } = {}) {
  const scrollEl = document.getElementById('wizardStep3Scroll');
  const preservedScrollTop = preserveScroll && scrollEl ? scrollEl.scrollTop : 0;
  const appNameEl = document.getElementById('wizardVersionAppName');
  if (appNameEl && STATE.currentApp) {
    appNameEl.textContent = STATE.currentApp.name || 'YouTube';
  }

  const isAllTab = wizardVersionTab === 'all';
  document.getElementById('btnVersionTabRecommended')?.classList.toggle('active', !isAllTab);
  document.getElementById('btnVersionTabRecommended')?.setAttribute('aria-selected', String(!isAllTab));
  document.getElementById('btnVersionTabAll')?.classList.toggle('active', isAllTab);
  document.getElementById('btnVersionTabAll')?.setAttribute('aria-selected', String(isAllTab));
  document.getElementById('versionChannelFilterBar')?.classList.toggle('hidden', !isAllTab);
  document.getElementById('wizardVersionSearchAnchor')?.classList.toggle('hidden', !isAllTab);
  document.getElementById('otherVersionsCatalogSection')?.classList.toggle('hidden', !isAllTab);
  document.getElementById('wizardManualVersionAccordion')?.classList.toggle('hidden', !isAllTab);
  const searchInput = document.getElementById('inputOtherVersionSearch');
  const expectedQuery = STATE.otherVersionsQuery || '';
  if (searchInput && searchInput.value !== expectedQuery) {
    searchInput.value = expectedQuery;
  }

  const container = document.getElementById('wizardVersionList');
  if (!container) return;
  container.innerHTML = '';

  const sourceVersions = (STATE.sourceVersions || STATE.availableVersions || [])
    .filter(item => Number(item.supportedPatchCount || 0) > 0);
  const totalVersions = sourceVersions.length;
  const totalPatches = STATE.patches.length;

  const installedVer = STATE.installedVersion ? String(STATE.installedVersion).trim() : null;
  let versions = [...sourceVersions];
  if (installedVer) {
    const installedIdx = versions.findIndex(item => item.version === installedVer);
    if (installedIdx >= 0) {
      const [item] = versions.splice(installedIdx, 1);
      item.isInstalled = true;
      versions.unshift(item);
    }
  }
  const activeQuery = typeof normalizeVersionSearchQuery === 'function'
    ? normalizeVersionSearchQuery(STATE.otherVersionsQuery)
    : String(STATE.otherVersionsQuery || '').trim().replace(/^v(?=\d)/i, '').toLowerCase();
  if (isAllTab) {
    const channel = STATE.otherVersionsChannel || 'all';
    versions = versions.filter(item => {
      const isBeta = Boolean(item.isBeta);
      const channelOk = channel === 'all' || (channel === 'beta' ? isBeta : !isBeta);
      return channelOk && (!activeQuery || String(item.version || '').toLowerCase().includes(activeQuery));
    });
  }

  const inlineMeta = document.getElementById('wizardVersionInlineMeta');
  if (inlineMeta) {
    const sourceName = getSourceDisplayName(STATE.currentSource);
    const releases = STATE.patchReleases || [];
    const selectedRelease = STATE.patchTag === 'latest'
      ? releases.find(release => !release.prerelease && !release.draft)
      : STATE.patchTag === 'dev' || STATE.patchTag === 'prerelease'
        ? releases.find(release => release.prerelease && !release.draft)
        : releases.find(release => (release.tag_name || release.name) === STATE.patchTag);
    const rawReleaseLabel = selectedRelease?.tag_name || selectedRelease?.name || STATE.patchTag;
    const releaseLabel = typeof formatReleaseDisplayTag === 'function'
      ? formatReleaseDisplayTag(selectedRelease, rawReleaseLabel)
      : rawReleaseLabel;
    const extraCount = Number(STATE.otherVersionsTotal || STATE.otherVersions.length || 0);
    const allCount = versions.length + extraCount;
    inlineMeta.textContent = isAllTab && (activeQuery || allCount > versions.length)
      ? `${allCount} ${activeQuery ? 'matching' : 'known'} versions · ${totalPatches} ${totalPatches === 1 ? 'patch' : 'patches'}`
      : `${sourceName}${releaseLabel && releaseLabel !== '—' ? ` · ${releaseLabel}` : ''} · ${totalPatches} ${totalPatches === 1 ? 'patch' : 'patches'}`;
  }

  if (versions.length === 0 && !isAllTab) {
    const manifestState = STATE.sourceManifestStatus[STATE.currentSource] || {};
    if (STATE.channelLoading) {
      container.innerHTML = '<div class="version-empty-state">Loading patch metadata and supported APK versions…</div>';
    } else if (manifestState.status === 'error') {
      container.innerHTML = `<div class="version-empty-state">${escapeHtml(manifestState.error || 'Source metadata failed to load.')} Tap refresh in the top right to try again.</div>`;
    } else {
      const quickInstalledBtn = installedVer
        ? `<button type="button" class="morphe-pill-btn morphe-pill-sky btn-sm" id="btnUseInstalledEmptyVer">Use installed (v${escapeHtml(installedVer)})</button>`
        : '';
      container.innerHTML = `<div class="version-empty-state"><span>${escapeHtml(getSourceDisplayName(STATE.currentSource))} does not list app-specific APK versions here.</span><div class="version-empty-actions">${quickInstalledBtn}<button type="button" class="morphe-pill-btn morphe-pill-outline btn-sm" id="btnJumpToCatalogTab">Open APK Catalog</button></div></div>`;
      container.querySelector('#btnJumpToCatalogTab')?.addEventListener('click', () => selectWizardVersionTab('all'));
      container.querySelector('#btnUseInstalledEmptyVer')?.addEventListener('click', () => {
        if (typeof showExternalVersionWarning === 'function') showExternalVersionWarning(installedVer);
      });
    }
  }

  versions.forEach(item => {
    const ver = item.version;
    const displayVersion = /^v/i.test(ver) ? ver : `v${ver}`;
    const isSelected = ver === STATE.currentVersion && !STATE.selectedExternalVersion;
    const isInstalled = Boolean(item.isInstalled) || (installedVer && ver === installedVer);
    const supported = Number(item.supportedPatchCount || 0);
    const total = Number(item.totalPatchCount || totalPatches);
    const fullySupported = total > 0 && supported === total;
    const unsupported = supported === 0;
    const supportClass = fullySupported ? 'full' : unsupported ? 'none' : 'partial';
    const supportLabel = fullySupported ? 'Full support' : unsupported ? 'Unsupported' : 'Partial support';
    const releaseKind = item.isBeta ? 'Pre-release' : 'Stable';

    const row = document.createElement('div');
    row.className = `version-choice-row ${isSelected ? 'active' : ''} ${unsupported ? 'unsupported' : ''}`;
    row.dataset.version = ver;
    row.setAttribute('role', 'radio');
    row.setAttribute('aria-checked', isSelected ? 'true' : 'false');
    row.setAttribute('aria-disabled', unsupported ? 'true' : 'false');
    row.setAttribute('tabindex', unsupported ? '-1' : '0');
    row.setAttribute('aria-label', `${displayVersion}, ${supportLabel}, ${supported} of ${total} patches`);

    row.innerHTML = `
      <div class="version-choice-main">
        <span class="version-choice-radio" aria-hidden="true">${isSelected ? SVG_CHECK : ''}</span>
        <div class="version-choice-copy">
          <div class="version-choice-top">
            <span class="version-choice-number">${escapeHtml(displayVersion)}</span>
            ${isInstalled ? '<span class="version-best-label is-installed">Installed on device</span>' : item.isRecommended ? '<span class="version-best-label">Recommended</span>' : ''}
            <span class="version-support-badge ${supportClass}">${supportLabel}</span>
          </div>
          <span class="version-support-count">${supported} of ${total} verified patches · ${releaseKind}</span>
        </div>
      </div>
    `;

    const selectVersion = () => {
      if (unsupported) return;
      const hadExternal = Boolean(STATE.selectedExternalVersion);
      STATE.currentVersion = ver;
      STATE.selectedExternalVersion = null;
      setVersionSelectionInPlace(ver);
      if (hadExternal) document.getElementById('wizardExternalVersionCard')?.classList.add('hidden');
      syncAllSummaries();
      updateWizardNavigationState();
      row.focus({ preventScroll: true });
    };
    row.addEventListener('click', selectVersion);
    row.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        selectVersion();
      }
    });

    container.appendChild(row);
  });

  const externalCard = document.getElementById('wizardExternalVersionCard');
  if (externalCard) {
    const external = STATE.selectedExternalVersion;
    externalCard.classList.toggle('hidden', !external);
    if (external) {
      const display = /^v/i.test(external.version) ? external.version : `v${external.version}`;
      externalCard.innerHTML = `
        <span class="external-version-mark" aria-hidden="true">!</span>
        <span class="external-version-copy"><strong>${escapeHtml(display)}</strong><small>Compatibility unverified</small></span>
        <span class="external-version-badge">Outside source recommendations</span>
      `;
    }
  }

  const visibleCount = document.getElementById('wizardVersionVisibleCount');
  if (visibleCount) {
    visibleCount.textContent = isAllTab
      ? `${versions.length + STATE.otherVersions.length} versions shown`
      : `${totalVersions} source-recommended versions`;
  }
  if (isAllTab) renderOtherVersionsList({ recommendedMatchesCount: versions.length });
  if (preserveScroll && scrollEl) scrollEl.scrollTop = preservedScrollTop;
  syncWizardVersionSearchToggle();
  updateWizardNavigationState();
}

function bindOtherVersionsEvents() {
  document.querySelectorAll('[data-version-tab]').forEach(button => {
    button.addEventListener('click', () => selectWizardVersionTab(button.dataset.versionTab));
  });
  const toggleManualBtn = document.getElementById('btnToggleManualVersion');
  const drawerManual = document.getElementById('drawerManualVersion');
  const manualIcon = document.getElementById('manualVersionToggleIcon');
  toggleManualBtn?.addEventListener('click', () => {
    const isHidden = drawerManual?.classList.toggle('hidden');
    if (manualIcon) manualIcon.textContent = isHidden ? '▾' : '▴';
  });
  document.getElementById('inputManualVersion')?.addEventListener('input', () => {
    const errEl = document.getElementById('manualVersionError');
    if (errEl) {
      errEl.textContent = '';
      errEl.classList.add('hidden');
    }
  });
  document.getElementById('inputOtherVersionSearch')?.addEventListener('input', event => {
    STATE.otherVersionsQuery = event.target.value.trim();
    const scrollEl = document.getElementById('wizardStep3Scroll');
    if (scrollEl) scrollEl.scrollTop = 0;
    syncWizardVersionSearchToggle(event.target.value);
    if (wizardVersionTab === 'all') renderWizardVersionStep();
    clearTimeout(otherVersionsSearchTimer);
    otherVersionsSearchTimer = setTimeout(() => loadOtherVersions({ reset: true }), 120);
  });
  document.querySelectorAll('[data-other-version-filter]').forEach(button => {
    button.addEventListener('click', () => {
      STATE.otherVersionsChannel = button.dataset.otherVersionFilter || 'all';
      document.querySelectorAll('[data-other-version-filter]').forEach(other => {
        const active = other === button;
        other.classList.toggle('active', active);
        other.setAttribute('aria-pressed', String(active));
      });
      const scrollEl = document.getElementById('wizardStep3Scroll');
      if (scrollEl) scrollEl.scrollTop = 0;
      loadOtherVersions({ reset: true });
    });
  });
  document.getElementById('btnLoadMoreVersions')?.addEventListener('click', () => loadOtherVersions());
  document.getElementById('btnUseManualVersion')?.addEventListener('click', () => {
    const input = document.getElementById('inputManualVersion');
    showExternalVersionWarning(input?.value || '');
  });
  document.getElementById('inputManualVersion')?.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      showExternalVersionWarning(event.currentTarget.value);
    }
  });
  document.getElementById('btnCancelExternalVersion')?.addEventListener('click', () => {
    pendingExternalVersion = '';
    document.getElementById('externalVersionWarning')?.classList.add('hidden');
  });
  document.getElementById('btnConfirmExternalVersion')?.addEventListener('click', confirmExternalVersionSelection);
}

/* ==========================================================================
   STEP 4: TARGET MODE & PATCH CURATION
   ========================================================================== */
function renderWizardModeAndPatchesStep() {
  const searchInput = document.getElementById('inputWizPatchSearch');
  if (searchInput) searchInput.value = STATE.patchSearchQuery || '';
  updateModeSwitcherUI();
  const group = document.getElementById('wizardPatchGroup');
  if (group) group.value = STATE.patchGroup || '';
  renderModeWorkspaceState();
  bindModeSwitcherEvents();

  renderMorphePatchList('wizardPatchCategoriesContainer');
  updateWizardPatchStats();
  updateWizardNavigationState();
  updatePresetPresentation();
  if (typeof registerWizardBackToTop === 'function') {
    const patchesScroll = document.getElementById('wizardPatchesScroll');
    const patchesCtrl = registerWizardBackToTop({
      step: 5,
      scrollable: patchesScroll,
      fab: document.getElementById('btnWizardPatchesBackToTop'),
      onScrollSync: typeof syncHeaderSearchToggleForStep === 'function'
        ? () => syncHeaderSearchToggleForStep({
            step: 5,
            scrollable: patchesScroll,
            anchor: document.querySelector('#wizardStep5 .patch-search-field'),
            searchInput: document.getElementById('inputWizPatchSearch'),
            query: STATE.patchSearchQuery
          })
        : null
    });
    patchesCtrl?.sync(false);
  }
}

function bindModeSwitcherEvents() {
  const cardRoot = document.getElementById('modeCardRoot');
  const cardNonRoot = document.getElementById('modeCardNonRoot');
  if (cardRoot) cardRoot.onclick = () => setTargetMode('root');
  if (cardNonRoot) cardNonRoot.onclick = () => setTargetMode('non-root');
  [cardRoot, cardNonRoot].filter(Boolean).forEach(card => {
    card.onkeydown = event => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
        event.preventDefault();
        const mode = card.id === 'modeCardRoot' ? 'non-root' : 'root';
        setTargetMode(mode);
        (mode === 'root' ? cardRoot : cardNonRoot)?.focus({ preventScroll: true });
        return;
      }
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      setTargetMode(card.id === 'modeCardRoot' ? 'root' : 'non-root');
    };
  });
}

function renderModeWorkspaceState() {
  const hasMode = STATE.targetMode === 'root' || STATE.targetMode === 'non-root';
  const isRoot = STATE.targetMode === 'root';
  const isYoutube = STATE.currentApp?.packageName === 'com.google.android.youtube';
  const hasSelectedGms = STATE.selectedPatches.size > 0
    ? STATE.patches.some(patch => RVX_UI.isGms(patch.name) && STATE.selectedPatches.has(patch.name))
    : STATE.patches.some(patch => RVX_UI.isGms(patch.name));
  const needsGms = STATE.targetMode === 'non-root' && isYoutube && hasSelectedGms;
  document.getElementById('wizardModeHelp')?.classList.toggle('hidden', !hasMode);
  document.getElementById('btnCheckModeMicrog')?.classList.toggle('hidden', !needsGms);
  const nativeCaps = typeof window !== 'undefined' && typeof window.RVXNativeBridge?.getInstallCapabilities === 'function'
    ? (() => { try { return JSON.parse(window.RVXNativeBridge.getInstallCapabilities('') || '{}'); } catch (_) { return {}; } })()
    : {};
  const shizukuReadyNote = nativeCaps.shizukuRunning
    ? (nativeCaps.shizukuPermissionGranted ? ' (Shizuku active for instant install)' : ' (Shizuku detected)')
    : '';
  setText('wizardModeHelpText', needsGms
    ? `GmsCore is required so patched YouTube can sign in to Google. The APK installs as a separate app without root access${shizukuReadyNote}.`
    : isRoot
      ? (STATE.daemonStatus?.is_android && STATE.daemonStatus.root_available !== true && STATE.daemonStatus.root_installer_available !== true
          ? 'Root access was not detected on this device. You can still export a module for Magisk, KernelSU, or APatch.'
          : 'Output can be mounted directly or exported as a module for Magisk, KernelSU, or APatch. Direct install requires root access.')
      : isYoutube
        ? `Without the GmsCore patch, Google sign-in is unavailable. The app can still install without root access${shizukuReadyNote}.`
        : `The APK installs as a standalone app via Android installer without extra modules${shizukuReadyNote}.`);
}

function updateModeSwitcherUI() {
  const isRoot = STATE.targetMode === 'root';
  const isNonRoot = STATE.targetMode === 'non-root';
  const cardRoot = document.getElementById('modeCardRoot');
  const cardNonRoot = document.getElementById('modeCardNonRoot');
  const rootDescription = cardRoot?.querySelector('small');
  const nonRootDescription = cardNonRoot?.querySelector('small');
  if (rootDescription) {
    rootDescription.textContent = STATE.daemonStatus?.is_android && STATE.daemonStatus.root_available !== true && STATE.daemonStatus.root_installer_available !== true
      ? 'Root access not detected; ZIP module export still works.'
      : 'Mount via Magisk, KernelSU, or APatch. Root access required.';
  }
  if (nonRootDescription) {
    nonRootDescription.textContent = STATE.currentApp?.packageName === 'com.google.android.youtube'
      ? 'Standalone APK. GmsCore required for Google sign-in.'
      : 'Standalone APK installed via Android. No root access required.';
  }

  if (cardRoot && cardNonRoot) {
    cardRoot.classList.toggle('active', isRoot);
    cardNonRoot.classList.toggle('active', isNonRoot);
    cardRoot.setAttribute('aria-checked', isRoot ? 'true' : 'false');
    cardNonRoot.setAttribute('aria-checked', isNonRoot ? 'true' : 'false');

    const status = document.getElementById('wizardModeStatus');
    if (status) {
      status.textContent = isRoot ? 'Root selected' : isNonRoot ? 'Non-root selected' : 'Not selected';
      status.classList.toggle('is-ready', isRoot || isNonRoot);
    }
  }
}

function setTargetMode(mode) {
  STATE.targetMode = mode === 'non-root' ? 'non-root' : 'root';
  STATE.modeEditorExpanded = false;
  RVX_STORAGE.local.setItem('rvx_target_mode', STATE.targetMode);
  updateModeSwitcherUI();
  adjustMicrogForMode(STATE.targetMode);
  if (typeof enforceNonRootGmsCore === 'function') enforceNonRootGmsCore();
  if (!STATE.selectedPatches.size && STATE.activePreset) {
    STATE.selectedPatches = RVX_UI.preset(STATE.patches, STATE.activePreset, STATE.targetMode);
  }
  if (STATE.selectedPatches.size > 0 && typeof savePatchSelectionDraft === 'function') {
    savePatchSelectionDraft();
  }
  renderModeWorkspaceState();

  if (STATE.wizardStep === 5) {
    renderMorphePatchList('wizardPatchCategoriesContainer');
    updateWizardPatchStats();
  }
  syncAllSummaries();
  updateWizardNavigationState();
  if (typeof updatePreflightDoctor === 'function') updatePreflightDoctor();

  const activeCardId = STATE.targetMode === 'non-root' ? 'modeCardNonRoot' : 'modeCardRoot';
  document.getElementById(activeCardId)?.focus({ preventScroll: true });
}

function updateWizardPatchStats(visibleCount = null) {
  const patchNames = new Set(STATE.patches.map(patch => patch.name));
  const selectedCount = [...STATE.selectedPatches].filter(name => patchNames.has(name)).length;
  const totalCount = STATE.patches.length;
  const selectedEl = document.getElementById('wizardSelectedPatchCount');
  const tabBadgeEl = document.getElementById('tabBadgePatchCount');
  const totalEl = document.getElementById('wizardTotalPatchCount');
  const visibleEl = document.getElementById('wizardVisiblePatchCount');
  if (selectedEl) selectedEl.textContent = String(selectedCount);
  if (tabBadgeEl) tabBadgeEl.textContent = String(selectedCount);
  if (totalEl) totalEl.textContent = String(totalCount);
  if (visibleEl) {
    const shown = visibleCount === null
      ? document.querySelectorAll('#wizardPatchCategoriesContainer .wizard-patch-row').length
      : visibleCount;
    visibleEl.textContent = `${shown} shown`;
  }

  document.querySelectorAll('[data-patch-filter]').forEach(button => {
    const active = button.dataset.patchFilter === (STATE.patchListFilter || 'all');
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });

  const next = document.getElementById('btnWizStep5Next');
  updatePresetPresentation();
  if (next) {
    const destination = next.querySelector('.wizard-next-destination');
    if (destination) destination.textContent = 'Advanced settings';
    else next.textContent = 'Next: advanced settings';
  }
}

/* ==========================================================================
   STEP 5: BUILD & FINISH EXECUTION
   ========================================================================== */
function renderWizardBuildStep() {
  setText('summaryAppName', STATE.currentApp?.name || '—');
  setText('summaryVersion', STATE.currentVersion ? `v${STATE.currentVersion}` : '—');
  setText('summarySource', getSourceDisplayName(STATE.currentSource));
  const release = getSelectedSourceRelease();
  const rawReleaseLabel = typeof formatReleaseDisplayTag === 'function'
    ? formatReleaseDisplayTag(release, STATE.patchTag)
    : (release?.tag_name || STATE.patchTag || '—');
  const releaseLabel = release?.isLocalBundle
    ? rawReleaseLabel.replace(/\s*\(Local\)$/i, '')
    : rawReleaseLabel;
  const releaseChannelText = release
    ? release.isLocalBundle ? ' · Local bundle' : release.prerelease ? ' · Pre-release' : ' · Stable'
    : '';
  setText('summaryRelease', `${releaseLabel}${releaseChannelText}`);
  setText('summaryMode', STATE.targetMode === 'root'
    ? 'Root · Magisk / KernelSU / APatch'
    : STATE.targetMode === 'non-root' ? 'Non-root · Standalone APK' : '—');
  const customOptCount = typeof patchHasCustomizedOptions === 'function'
    ? (STATE.patches || []).filter(p => STATE.selectedPatches.has(p.name) && patchHasCustomizedOptions(p)).length
    : 0;
  setText('summaryPatchesCount', `${STATE.selectedPatches.size} active${customOptCount ? ` · ${customOptCount} ${customOptCount === 1 ? 'option' : 'options'} set` : ''}`);
  const isReseamEngine = typeof getActivePatchEngine === 'function' && getActivePatchEngine() === 'reseam';
  setText('summaryEngineLabel', isReseamEngine ? 'Reseam Engine' : 'Morphe Engine');
  if (typeof getMorpheEngineSummaryText === 'function') {
    setText('summaryEngineConfig', getMorpheEngineSummaryText());
  }

  // Adapt completion buttons
  const btnRoot = document.getElementById('btnWizardRootInstall');
  if (btnRoot) {
    btnRoot.classList.toggle('hidden', STATE.targetMode !== 'root');
  }
  updateWizardBuildValidation();
  renderBuildResult();
}

function updateWizardBuildValidation(message = '') {
  const notice = document.getElementById('wizardValidationNotice');
  const buildButton = document.getElementById('btnWizardStartBuild');
  const missingVersion = !STATE.currentVersion;
  const missingPatchSetup = !STATE.targetMode || STATE.selectedPatches.size === 0;
  const source = STATE.sources.find(item => item.id === STATE.currentSource);
  const configValid = Boolean(STATE.currentApp && source && source.bundleStatus === 'ready' && !STATE.channelLoading && STATE.patchTag && !missingVersion && !missingPatchSetup && [...STATE.selectedPatches].every(name => STATE.patches.some(patch => patch.name === name)));
  const availability = getBuildAvailability();
  const valid = configValid && availability.ready && isWizardReviewReady() && STATE.buildSession.status !== 'running';
  if (buildButton) {
    buildButton.disabled = !valid;
    buildButton.title = valid ? '' : !availability.ready ? availability.message : 'Review configuration selections.';
    buildButton.setAttribute('aria-describedby', 'wizardValidationNotice');
    buildButton.classList.toggle('hidden', !availability.ready);
    const destEl = buildButton.querySelector('.wizard-next-destination');
    const needsConsent = Number(STATE.pendingDownloadPlan?.unknownSizeCount) > 0 && !document.getElementById('checkUnknownSizeConsent')?.checked;
    document.getElementById('unknownSizeConsent')?.classList.toggle('is-needs-consent', Boolean(configValid && availability.ready && !STATE.wizardReviewLoading && needsConsent));
    if (destEl) {
      const plan = STATE.pendingDownloadPlan;
      const needsDl = !plan || Number(plan.knownDownloadBytes || 0) > 0 || Number(plan.unknownSizeCount || 0) > 0;
      destEl.textContent = valid
        ? (needsDl ? 'Download & build APK' : 'Build APK from cache')
        : needsConsent
          ? 'Agree to download notice above first'
          : STATE.wizardReviewLoading
            ? 'Checking resources…'
            : 'Review notice above first';
    }
  }
  if (!notice) return valid;
  const onlyNeedsUnknownConsent = configValid && availability.ready && !STATE.wizardReviewLoading && !STATE.wizardReviewError
    && Number(STATE.pendingDownloadPlan?.unknownSizeCount) > 0 && !document.getElementById('checkUnknownSizeConsent')?.checked;
  notice.classList.toggle('hidden', (valid || onlyNeedsUnknownConsent) && !message);
  const save = document.getElementById('btnWizardFinish');
  if (save) {
    save.disabled = !configValid;
    save.textContent = availability.ready ? 'Save only' : 'Save configuration';
    save.classList.toggle('morphe-pill-sky', !availability.ready);
    save.classList.toggle('btn-next', !availability.ready);
    save.classList.toggle('morphe-pill-outline', availability.ready);
  }
  if (!valid || message) {
    if (configValid && !availability.ready) {
      notice.textContent = availability.message;
      return valid;
    }
    if (STATE.buildSession.status === 'running') { notice.textContent = 'A patch process is still running. Wait for it to finish.'; return false; }
    if (configValid && availability.ready) { notice.textContent = message || getWizardReviewHint(); return valid; }
    const targetStep = missingVersion ? 3 : missingPatchSetup ? (!STATE.targetMode ? 4 : 5) : 2;
    const label = targetStep === 3 ? 'Check APK version' : targetStep === 4 ? 'Check install method' : targetStep === 5 ? 'Check patch features' : 'Check patch source';
    notice.innerHTML = `<span>${escapeHtml(message || 'Some configuration items need review.')}</span><button type="button">${label}</button>`;
    notice.querySelector('button')?.addEventListener('click', () => goToWizardStep(targetStep));
  }
  return valid;
}

function persistWizardConfiguration() {
  const pkg = STATE.currentApp?.packageName;
  if (!pkg || !STATE.currentSource || !STATE.patchTag || !STATE.currentVersion || !STATE.targetMode || !STATE.selectedPatches.size) return false;
  saveAppConfig(pkg, {
    appName: STATE.currentApp?.name || 'YouTube',
    targetVersion: STATE.currentVersion,
    source: STATE.currentSource,
    patchTag: STATE.patchTag,
    mode: STATE.targetMode,
    selectedPatches: Array.from(STATE.selectedPatches),
    selectedOptions: STATE.selectedOptions,
    selectedOptionsByPatch: STATE.selectedOptionsByPatch || {},
    storageFolders: STATE.wizardStorageDraft,
    engineOptions: STATE.morpheEngineOptions
  });

  STATE.setupCompleted = true;
  RVX_STORAGE.local.setItem('rvx_setup_completed', 'true');
  return true;
}

function completeWizardAndEnterDashboard() {
  if (!persistWizardConfiguration()) return;
  initWizardOrDashboard();
}

