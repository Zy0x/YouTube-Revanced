let wizardSourcePickerFilter = 'compatible';
let wizardSourceReleaseFilter = 'all';
let wizardSourcePickerSort = 'latest';
let wizardSourcePickerSearch = '';
let wizardSourcePendingSelection = null;
let wizardSourcePickerPreserveNextOpen = false;
let wizardSourcePickerScrollTop = 0;
let wizardSourcePickerEventsBound = false;
let wizardSourcePickerOrderIds = [];

function renderWizardSourceStep(options = {}) {
  const targetPkg = STATE.currentApp?.packageName || '';
  const targetAppName = STATE.currentApp?.name || 'Not selected';
  const appLabel = document.getElementById('step2TargetAppName');
  if (appLabel) appLabel.textContent = targetAppName;

  const pickerModal = document.getElementById('modalWizardSourcePicker');
  const pickerOpen = Boolean(pickerModal && !pickerModal.classList.contains('hidden'));
  renderWizardActiveSource();
  renderWizardSourcePickerList({ preserveOrder: options.preserveOrder ?? pickerOpen });
  bindWizardSourceToolbar();
  renderStep2ChannelSection();
}

function renderWizardActiveSource() {
  const activeSrc = STATE.sources.find(s => s.id === STATE.currentSource);
  const targetPkg = STATE.currentApp?.packageName || '';
  const avatar = document.getElementById('step2SourceAvatar');
  const name = document.getElementById('step2SourceName');
  const repo = document.getElementById('step2SourceRepo');
  const status = document.getElementById('step2SourceStatus');
  const pickerSub = document.getElementById('modalWizardSourceSub');

  if (!activeSrc) {
    if (avatar) {
      avatar.textContent = '—';
      avatar.style.background = '#2b2824';
    }
    if (name) name.textContent = 'Select source';
    if (repo) repo.textContent = 'No source selected';
    if (status) status.textContent = '';
    const compatibleCount = STATE.sources.filter(source => isSourceCompatibleWithApp(source.id, targetPkg)).length;
    if (pickerSub) pickerSub.textContent = `${compatibleCount} compatible sources • ${targetPkg}`;
    updateWizardNavigationState();
    return;
  }

  const displayName = activeSrc.name || getSourceDisplayName(activeSrc.id);
  const repoText = activeSrc.repository || (activeSrc.isLocalBundle ? (activeSrc.fileName || 'Local bundle') : (activeSrc.manifestUrl ? 'Manifest URL' : `${activeSrc.id}/patches`));

  if (avatar) {
    avatar.textContent = activeSrc.avatarText || displayName.charAt(0).toUpperCase();
    avatar.style.background = 'var(--rvx-panel)';
  }
  if (name) name.textContent = displayName;
  if (repo) repo.textContent = repoText;
  const verified = STATE.sourceManifestStatus[activeSrc.id]?.status === 'ready';
  const manifestCompatible = isSourceCompatibleWithApp(activeSrc.id, targetPkg);
  const bundleReady = activeSrc.bundleStatus === 'ready';
  const isUsable = manifestCompatible && bundleReady;
  const sourceStatus = STATE.sourceManifestStatus[activeSrc.id]?.status;
  const statusText = isUsable ? 'Compatible'
    : manifestCompatible && activeSrc.bundleStatus === 'unverified' ? 'Match · release unverified'
      : manifestCompatible && activeSrc.bundleStatus === 'missing' ? 'Match · no bundle'
    : activeSrc.bundleStatus === 'unsupported' ? 'Unsupported patch format'
      : activeSrc.bundleStatus === 'unverified' ? 'Release not verifiable yet'
        : activeSrc.bundleStatus === 'missing' ? 'Patch bundle unavailable'
        : verified ? 'Incompatible' : sourceStatus === 'error' ? 'Manifest failed to load' : 'Unverified';
  if (status) status.textContent = `${statusText}${activeSrc.isPreinstalled === false ? ' · Custom' : ''}`;
  const compatibleCount = STATE.sources.filter(source => isSourceCompatibleWithApp(source.id, targetPkg)).length;
  if (pickerSub) pickerSub.textContent = `${STATE.currentApp?.name || targetPkg} · ${compatibleCount} compatible ${compatibleCount === 1 ? 'source' : 'sources'}`;
  const nextButton = document.getElementById('btnWizStep2Next');
  if (nextButton) {
    const canContinue = isUsable && Boolean(STATE.patchTag) && !STATE.channelLoading;
    nextButton.disabled = !canContinue;
    nextButton.title = canContinue ? '' : STATE.channelLoading
      ? 'Verifying selected source metadata'
      : 'Select a compatible source and release channel first';
  }
}

function renderWizardSourcePickerList(options = {}) {
  const container = document.getElementById('wizardSourcesGrid');
  if (!container) return;

  const preserveOrder = Boolean(options.preserveOrder);
  const targetPkg = STATE.currentApp?.packageName || '';
  const normalizedSearch = wizardSourcePickerSearch.toLowerCase();
  const matchingSources = STATE.sources.filter(src => {
    const verification = STATE.sourceManifestStatus[src.id]?.status;
    const isVerified = verification === 'ready';
    const manifestCompatible = isVerified && isSourceCompatibleWithApp(src.id, targetPkg);
    const isCustom = !src.isPreinstalled && !src.isDefault;
    const releases = getKnownSourceReleases(src);
    const hasStableRelease = releases.some(release => !release.prerelease);
    const hasDevRelease = releases.some(release => release.prerelease);
    if (wizardSourcePickerFilter === 'compatible' && !manifestCompatible) return false;
    if (wizardSourcePickerFilter === 'custom' && !isCustom) return false;
    if (wizardSourceReleaseFilter === 'stable' && !hasStableRelease) return false;
    if (wizardSourceReleaseFilter === 'dev' && !hasDevRelease) return false;
    return !normalizedSearch || getSourceSearchScore(src, normalizedSearch) > 0;
  });

  const pickerBody = document.querySelector('#modalWizardSourcePicker .wizard-picker-body');
  const preservedScrollTop = pickerBody?.scrollTop || 0;

  const compareSources = (a, b) => {
    if (normalizedSearch) {
      const scoreDiff = getSourceSearchScore(b, normalizedSearch) - getSourceSearchScore(a, normalizedSearch);
      if (scoreDiff !== 0) return scoreDiff;
    }
    if (wizardSourcePickerSort === 'name') return (a.name || a.id).localeCompare(b.name || b.id, 'id', { sensitivity: 'base' });
    const releaseA = getKnownLatestSourceRelease(a);
    const releaseB = getKnownLatestSourceRelease(b);
    const dateA = new Date(releaseA?.published_at || releaseA?.created_at || 0).getTime() || 0;
    const dateB = new Date(releaseB?.published_at || releaseB?.created_at || 0).getTime() || 0;
    if (dateA !== dateB) return dateB - dateA;
    const readyA = a.bundleStatus === 'ready' && isSourceCompatibleWithApp(a.id, targetPkg);
    const readyB = b.bundleStatus === 'ready' && isSourceCompatibleWithApp(b.id, targetPkg);
    if (readyA !== readyB) return Number(readyB) - Number(readyA);
    const defaultDiff = Number(Boolean(b.isDefault)) - Number(Boolean(a.isDefault));
    if (defaultDiff !== 0) return defaultDiff;
    return (a.name || a.id).localeCompare(b.name || b.id, 'id', { sensitivity: 'base' });
  };

  if (preserveOrder && wizardSourcePickerOrderIds.length > 0) {
    const orderIndex = new Map(wizardSourcePickerOrderIds.map((id, idx) => [id, idx]));
    matchingSources.sort((a, b) => {
      const idxA = orderIndex.has(a.id) ? orderIndex.get(a.id) : Number.MAX_SAFE_INTEGER;
      const idxB = orderIndex.has(b.id) ? orderIndex.get(b.id) : Number.MAX_SAFE_INTEGER;
      if (idxA !== idxB) return idxA - idxB;
      return compareSources(a, b);
    });
  } else {
    matchingSources.sort(compareSources);
    wizardSourcePickerOrderIds = matchingSources.map(src => src.id);
  }

  container.innerHTML = '';
  if (matchingSources.length === 0) {
    const emptyMessage = wizardSourceReleaseFilter === 'stable'
      ? 'No sources with stable releases found.'
      : wizardSourceReleaseFilter === 'dev'
        ? 'No sources with dev or pre-releases found.'
        : wizardSourcePickerFilter === 'compatible'
          ? 'No verified compatible sources found for this app.'
          : 'No sources match your search.';
    container.innerHTML = `<div class="wizard-source-empty">${emptyMessage}</div>`;
    if (pickerBody) pickerBody.scrollTop = 0;
    return;
  }

  matchingSources.forEach(src => {
    const verification = STATE.sourceManifestStatus[src.id]?.status;
    const isVerified = verification === 'ready';
    const manifestCompatible = isVerified && isSourceCompatibleWithApp(src.id, targetPkg);
    const isCompatible = manifestCompatible && src.bundleStatus === 'ready';
    const isActive = src.id === wizardSourcePendingSelection;
    const isCustom = !src.isPreinstalled && !src.isDefault;
    const localOverrideCount = typeof getLocalBundlesForSource === 'function' ? getLocalBundlesForSource(src.id).length : 0;
    const displayName = src.name || getSourceDisplayName(src.id);
    const repoText = src.repository || (src.isLocalBundle ? (src.fileName || 'Local bundle') : (src.manifestUrl || ''));
    const sourcePatches = filterPatchesForApp(STATE.sourceManifestCache[src.id] || [], targetPkg);
    const descriptions = { 'anddea/revanced-patches': 'YouTube and YouTube Music patches with RVX customizations.', 'MorpheApp/morphe-patches': 'Patch bundle from the Morphe team.' };
    const sourceDescription = descriptions[src.repository] || String(src.description || '').replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF\uFE0F]/gu, '').trim() || (sourcePatches.length ? `${sourcePatches.length} patches for ${STATE.currentApp?.name || 'this app'}` : 'Feature list follows source metadata');
    const showCompatibilityTag = !isCompatible;
    const compatibilityLabel = isCompatible
      ? 'Compatible'
      : manifestCompatible && src.bundleStatus === 'unverified' ? 'Match · release unverified'
        : manifestCompatible && src.bundleStatus === 'missing' ? 'Match · no bundle'
        : src.bundleStatus === 'unsupported' ? 'Unsupported format'
        : src.bundleStatus === 'unverified' ? 'Release unverified'
        : src.bundleStatus === 'missing' ? 'Bundle unavailable'
          : isVerified ? 'Incompatible' : verification === 'error' ? 'Manifest failed to load' : 'Checking…';
    const item = document.createElement('div');
    item.className = `wizard-source-item ${isActive ? 'active' : ''} ${!isCompatible ? 'incompatible' : ''}`;
    item.setAttribute('role', 'presentation');

    const choose = document.createElement('button');
    choose.type = 'button';
    choose.className = 'wizard-source-select';
    choose.setAttribute('role', 'radio');
    choose.setAttribute('aria-checked', String(isActive));
    item.dataset.sourceId = src.id;
    choose.disabled = !isCompatible;
    choose.setAttribute('aria-label', `${displayName}, ${compatibilityLabel.toLowerCase()} with this app`);
    if (verification === 'error') choose.title = STATE.sourceManifestStatus[src.id]?.error || 'Source manifest could not be loaded';
    choose.innerHTML = `
      <span class="source-item-radio" aria-hidden="true">${isActive ? '<span class="source-radio-dot"></span>' : ''}</span>
      <span class="source-item-main">
        <span class="source-item-title-row">
          <span class="source-item-name">${escapeHtml(displayName)}</span>
          ${showCompatibilityTag ? `<span class="source-item-tag ${isCompatible ? 'tag-rec' : manifestCompatible ? 'tag-unverified' : isVerified ? 'tag-incompatible' : 'tag-unverified'}">${compatibilityLabel}</span>` : ''}
          ${isCustom ? `<span class="source-item-tag tag-custom">${src.isLocalBundle ? 'Local' : 'Custom'}</span>` : ''}
          ${!src.isLocalBundle && localOverrideCount > 0 ? `<span class="source-item-tag tag-custom">${localOverrideCount === 1 ? 'Local override' : `${localOverrideCount} Local`}</span>` : ''}
        </span>
        <span class="source-item-description">${escapeHtml(sourceDescription)}</span>
        <span class="source-item-repo">${escapeHtml(repoText)}</span>
        ${renderSourceLatestRelease(src)}
      </span>
    `;
    choose.addEventListener('click', async () => {
      if (!isCompatible) return;
      setWizardSourcePendingSelection(src.id);
    });
    item.appendChild(choose);

    const infoButton = document.createElement('button');
    infoButton.type = 'button';
    infoButton.className = 'wizard-source-info';
    infoButton.title = `View info and patch list for ${displayName}`;
    infoButton.setAttribute('aria-label', `Full info for source ${displayName}`);
    infoButton.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>';
    infoButton.addEventListener('click', () => openWizardSourceDetails(src, infoButton));
    item.appendChild(infoButton);

    if (isCustom) {
      const deleteButton = document.createElement('button');
      deleteButton.type = 'button';
      deleteButton.className = 'btn-delete-custom-src';
      deleteButton.title = `Remove source ${displayName}`;
      deleteButton.setAttribute('aria-label', `Remove source ${displayName}`);
      deleteButton.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>';
      deleteButton.addEventListener('click', async () => {
        if (deleteButton.dataset.confirmDelete !== 'true') {
          deleteButton.dataset.confirmDelete = 'true';
          deleteButton.classList.add('is-confirming');
          deleteButton.title = `Tap again to remove ${displayName}`;
          deleteButton.setAttribute('aria-label', `Confirm removing source ${displayName}`);
          setText('wizardSourcePendingStatus', `Tap the delete icon again to remove "${displayName}".`);
          clearTimeout(Number(deleteButton.dataset.confirmTimer || 0));
          deleteButton.dataset.confirmTimer = String(setTimeout(() => {
            delete deleteButton.dataset.confirmDelete;
            deleteButton.classList.remove('is-confirming');
            deleteButton.title = `Remove source ${displayName}`;
            deleteButton.setAttribute('aria-label', `Remove source ${displayName}`);
          }, 4000));
          return;
        }
        clearTimeout(Number(deleteButton.dataset.confirmTimer || 0));
        deleteCustomSource(src.id);
        await cleanupOrphanedLocalBundlesOnDaemon();
        if (STATE.currentSource) await selectPatchSource(STATE.currentSource);
        renderWizardSourceStep();
      });
      item.appendChild(deleteButton);
    }

    container.appendChild(item);
  });
  if (pickerBody) pickerBody.scrollTop = preservedScrollTop;
}

function setWizardSourcePendingSelection(sourceId) {
  const source = STATE.sources.find(entry => entry.id === sourceId);
  if (!source) {
    wizardSourcePendingSelection = null;
    document.querySelectorAll('#wizardSourcesGrid .wizard-source-item').forEach(item => {
      item.classList.remove('active');
      const button = item.querySelector('.wizard-source-select');
      button?.setAttribute('aria-checked', 'false');
      const radio = button?.querySelector('.source-item-radio');
      if (radio) radio.replaceChildren();
    });
    const status = document.getElementById('wizardSourcePendingStatus');
    const confirm = document.getElementById('btnConfirmWizardSource');
    if (status) status.textContent = 'Not selected';
    if (confirm) {
      confirm.disabled = true;
      const label = confirm.querySelector('span');
      if (label) label.textContent = 'Continue to releases';
    }
    return;
  }
  wizardSourcePendingSelection = sourceId;
  document.querySelectorAll('#wizardSourcesGrid .wizard-source-item').forEach(item => {
    const selected = item.dataset.sourceId === sourceId;
    item.classList.toggle('active', selected);
    const button = item.querySelector('.wizard-source-select');
    if (button) {
      button.setAttribute('aria-checked', String(selected));
      const radio = button.querySelector('.source-item-radio');
      if (radio) radio.innerHTML = selected ? '<span class="source-radio-dot"></span>' : '';
    }
  });
  const status = document.getElementById('wizardSourcePendingStatus');
  const confirm = document.getElementById('btnConfirmWizardSource');
  if (status) status.textContent = 'Source selected';
  if (confirm) confirm.disabled = source.bundleStatus !== 'ready' || !isSourceCompatibleWithApp(source.id, STATE.currentApp?.packageName || '');
}

function resetWizardSourcePickerView() {
  document.querySelector('.wizard-picker-card')?.classList.remove('is-adding-source');
  document.getElementById('wizardSourceConfirmRow')?.classList.remove('hidden');
  const drawer = document.getElementById('wizAddSourceDrawer');
  drawer?.classList.add('hidden');
  const title = document.getElementById('modalWizardSourceTitle');
  const subtitle = document.getElementById('modalWizardSourceSub');
  if (title) title.textContent = `Source · ${STATE.currentApp?.name || 'App'}`;
  const status = document.getElementById('wizardAddSourceStatus');
  if (status) status.textContent = '';
}

function bindWizardSourceToolbar() {
  const drawer = document.getElementById('wizAddSourceDrawer');
  const btnClose = document.getElementById('btnWizCloseAddSource');
  const btnCancel = document.getElementById('btnWizCancelAddSource');
  const btnSave = document.getElementById('btnWizSaveCustomSource');
  const localInput = document.getElementById('inputWizImportLocalBundle');
  const btnInspectLocal = document.getElementById('btnWizInspectLocalBundle');
  const btnReset = document.getElementById('btnWizResetSources');
  const btnConfirmReset = document.getElementById('btnWizConfirmResetSources');
  const btnCancelReset = document.getElementById('btnWizCancelResetSources');
  const resetConfirm = document.getElementById('wizardSourceResetConfirm');
  const sourceToolbar = document.getElementById('wizardSourceToolbar');
  const resetStatus = document.getElementById('wizardSourceResetStatus');
  const modal = document.getElementById('modalWizardSourcePicker');
  const openButton = document.getElementById('btnOpenWizardSourcePicker');
  const backButton = document.getElementById('btnBackWizardSourceFooter');
  const fab = document.getElementById('btnWizToggleAddSource');
  const pickerCard = document.querySelector('#modalWizardSourcePicker .wizard-picker-card');
  const pickerBody = document.querySelector('#modalWizardSourcePicker .wizard-picker-body');
  const detailsModal = document.getElementById('modalWizardSourceDetails');
  const closeDetailsButton = document.getElementById('btnCloseWizardSourceDetails');
  const syncSourcesUi = () => {
    const active = STATE.wizardStep === 2 && modal && !modal.classList.contains('hidden')
      && !pickerCard?.classList.contains('is-adding-source') && Boolean(resetConfirm?.classList.contains('hidden'));
    const sourcesCtrl = typeof registerWizardBackToTop === 'function' ? registerWizardBackToTop({
      step: 'sources',
      scrollable: pickerBody,
      fab: document.getElementById('btnWizardSourcesBackToTop'),
      isActive: () => STATE.wizardStep === 2 && !modal.classList.contains('hidden')
        && !pickerCard?.classList.contains('is-adding-source') && Boolean(resetConfirm?.classList.contains('hidden')),
      onScrollSync: typeof syncHeaderSearchToggleForStep === 'function'
        ? () => syncHeaderSearchToggleForStep({
            step: 2,
            scrollable: pickerBody,
            anchor: document.getElementById('wizardSourceSearchAnchor'),
            searchInput: document.getElementById('inputSearchWizardSource'),
            query: wizardSourcePickerSearch,
            isActive: () => STATE.wizardStep === 2 && !modal.classList.contains('hidden')
              && !pickerCard?.classList.contains('is-adding-source') && Boolean(resetConfirm?.classList.contains('hidden'))
          })
        : null
    }) : null;
    if (!active) clearWizardBackToTopTimer?.('sources');
    sourcesCtrl?.sync(false);
  };

  if (openButton && modal) {
    openButton.onclick = () => {
      wizardOverlayReturnFocus = document.querySelector('#wizardStep2 .wizard-pane-title') || openButton;
      const preservePickerState = wizardSourcePickerPreserveNextOpen;
      wizardSourcePickerPreserveNextOpen = false;
      if (!preservePickerState) {
        wizardSourcePickerFilter = 'compatible';
        wizardSourceReleaseFilter = 'all';
        wizardSourcePickerSort = 'latest';
        wizardSourcePickerSearch = '';
        wizardSourcePickerScrollTop = 0;
        if (typeof resetHeaderSearchPin === 'function') resetHeaderSearchPin(2);
      }
      wizardSourcePendingSelection = STATE.currentSource || null;
      resetWizardSourcePickerView();
      pickerCard?.classList.remove('is-resetting');
      const confirmLabel = document.querySelector('#btnConfirmWizardSource span');
      if (confirmLabel) confirmLabel.textContent = 'Continue to releases';
      if (confirmSelection) confirmSelection.disabled = !wizardSourcePendingSelection;
      const input = document.getElementById('inputSearchWizardSource');
      if (input && !preservePickerState) input.value = '';
      const sortSelect = document.getElementById('wizardSourceSort');
      if (sortSelect) sortSelect.value = wizardSourcePickerSort;
      resetStatus && (resetStatus.textContent = '');
      resetConfirm?.classList.add('hidden');
      document.getElementById('wizardSourceConfirmRow')?.classList.remove('hidden');
      sourceToolbar?.classList.remove('hidden');
      btnReset?.setAttribute('aria-expanded', 'false');
      document.querySelectorAll('.source-filter-pill').forEach(pill => {
        const selected = pill.dataset.filter === wizardSourcePickerFilter;
        pill.classList.toggle('active', selected);
        pill.setAttribute('aria-selected', String(selected));
      });
      document.querySelectorAll('.wizard-source-release-pill').forEach(pill => {
        const selected = pill.dataset.releaseFilter === wizardSourceReleaseFilter;
        pill.classList.toggle('active', selected);
        pill.setAttribute('aria-selected', String(selected));
      });
      renderWizardSourcePickerList();
      setWizardSourcePendingSelection(wizardSourcePendingSelection);
      modal.classList.remove('hidden');
      const body = document.querySelector('.wizard-picker-body');
      if (body) body.scrollTop = wizardSourcePickerScrollTop;
      syncSourcesUi();
      requestAnimationFrame(() => document.getElementById('modalWizardSourceTitle')?.focus());
      if (typeof scheduleWizardSourcePickerAutoRefresh === 'function') scheduleWizardSourcePickerAutoRefresh();
    };
  }
  const closePicker = () => {
    modal?.classList.add('hidden');
    pickerCard?.classList.remove('is-resetting');
    wizardSourcePendingSelection = STATE.currentSource || null;
    resetWizardSourcePickerView();
    syncSourcesUi();
    if (STATE.activeScreen === 'wizard' && STATE.wizardStep === 2) goToWizardStep(1);
    else requestAnimationFrame(() => wizardOverlayReturnFocus?.focus());
  };
  if (backButton && modal) backButton.onclick = closePicker;
  const closeDetails = () => {
    if (!detailsModal || detailsModal.classList.contains('hidden')) return;
    detailsModal.classList.add('hidden');
    wizardSourceDetailsRequestId += 1;
    const returnId = detailsModal.dataset.returnFocus;
    requestAnimationFrame(() => document.getElementById(returnId)?.focus());
  };
  if (closeDetailsButton) closeDetailsButton.onclick = closeDetails;
  if (detailsModal) {
    detailsModal.onclick = event => {
      if (event.target === detailsModal) closeDetails();
    };
  }
  if (modal) {
    modal.onclick = event => {
      if (event.target === modal) closePicker();
    };
  }

  if (!wizardSourcePickerEventsBound) {
    wizardSourcePickerEventsBound = true;
    document.getElementById('inputSearchWizardSource')?.addEventListener('input', event => {
      wizardSourcePickerSearch = event.target.value.trim();
      renderWizardSourcePickerList();
      if (wizardSourcePickerSearch && typeof refreshSearchMatchedSources === 'function') {
        refreshSearchMatchedSources(wizardSourcePickerSearch);
      }
    });
    document.querySelectorAll('.source-filter-pill').forEach(pill => {
      pill.addEventListener('click', () => {
        wizardSourcePickerFilter = pill.dataset.filter || 'compatible';
        document.querySelectorAll('.source-filter-pill').forEach(other => {
          const selected = other === pill;
          other.classList.toggle('active', selected);
          other.setAttribute('aria-selected', String(selected));
        });
        renderWizardSourcePickerList();
      });
    });
    document.querySelectorAll('.wizard-source-release-pill').forEach(pill => {
      pill.addEventListener('click', () => {
        wizardSourceReleaseFilter = pill.dataset.releaseFilter || 'all';
        document.querySelectorAll('.wizard-source-release-pill').forEach(other => {
          const selected = other === pill;
          other.classList.toggle('active', selected);
          other.setAttribute('aria-selected', String(selected));
        });
        renderWizardSourcePickerList();
        setWizardSourcePendingSelection(wizardSourcePendingSelection);
      });
    });
    document.getElementById('wizardSourceSort')?.addEventListener('change', event => {
      wizardSourcePickerSort = event.target.value === 'name' ? 'name' : 'latest';
      renderWizardSourcePickerList();
      setWizardSourcePendingSelection(wizardSourcePendingSelection);
    });
  }

  if (fab && drawer) fab.onclick = () => enterAddSourceMode();
  const enterAddSourceMode = () => {
    document.querySelector('.wizard-picker-card')?.classList.add('is-adding-source');
    drawer?.classList.remove('hidden');
    const title = document.getElementById('modalWizardSourceTitle');
    const subtitle = document.getElementById('modalWizardSourceSub');
    if (title) title.textContent = 'Add source';
    if (subtitle) subtitle.textContent = 'Enter the patch repository you want to add.';
    const status = document.getElementById('wizardAddSourceStatus');
    if (status) status.textContent = '';
    const body = document.querySelector('.wizard-picker-body');
    if (body) body.scrollTop = 0;
    syncSourcesUi();
    requestAnimationFrame(() => title?.focus());
  };
  const exitAddSource = () => {
    resetWizardSourcePickerView();
    syncSourcesUi();
    requestAnimationFrame(() => fab?.focus());
  };
  if (btnClose && drawer) {
    btnClose.onclick = exitAddSource;
  }
  if (btnCancel && drawer) {
    btnCancel.onclick = exitAddSource;
  }

  if (btnSave && drawer) {
    btnSave.onclick = async () => {
      const nameInput = document.getElementById('inputWizSourceName');
      const repoInput = document.getElementById('inputWizSourceRepo');
      const name = nameInput ? nameInput.value.trim() : '';
      const repo = repoInput ? repoInput.value.trim() : '';
      const status = document.getElementById('wizardAddSourceStatus');

      if (!repo) {
        if (status) status.textContent = 'Enter a GitHub repository or manifest URL first.';
        repoInput?.focus();
        return;
      }
      const repoValue = repo.replace(/^https?:\/\/github\.com\//i, '').replace(/\.git\/?$/i, '').replace(/\/$/, '');
      const isRepo = /^[\w.-]+\/[\w.-]+$/.test(repoValue);
      let validManifestUrl = false;
      try {
        const parsed = new URL(repo);
        validManifestUrl = ['https:', 'http:'].includes(parsed.protocol) && /\.json(?:$|[?#])/i.test(parsed.href);
      } catch (_) {}
      if (!isRepo && !validManifestUrl) {
        if (status) status.textContent = 'Use owner/repo format or an HTTP(S) URL to a .json manifest.';
        repoInput?.focus();
        return;
      }

      const added = addCustomSource({
        name: name || repo,
        repository: isRepo ? repoValue : '',
        manifestUrl: isRepo ? '' : repo,
        defaultReleaseType: 'latest'
      });

      if (added) {
        btnSave.disabled = true;
        const saveLabel = btnSave.querySelector('span');
        if (saveLabel) saveLabel.textContent = 'Checking source…';
        if (status) status.textContent = 'Source saved. Checking patch list and bundle…';
        const results = await Promise.allSettled([
          loadSourceManifest(added, true, ''),
          added.repository ? loadSourceReleaseList(added, true) : Promise.resolve([])
        ]);
        refreshSourceBundleAvailability(added);
        if (nameInput) nameInput.value = '';
        if (repoInput) repoInput.value = '';
        wizardSourcePickerFilter = 'all';
        wizardSourceReleaseFilter = 'all';
        wizardSourcePickerSearch = '';
        const searchInput = document.getElementById('inputSearchWizardSource');
        if (searchInput) searchInput.value = '';
        document.querySelectorAll('.source-filter-pill').forEach(pill => {
          const selected = pill.dataset.filter === 'all';
          pill.classList.toggle('active', selected);
          pill.setAttribute('aria-selected', String(selected));
        });
        document.querySelectorAll('.wizard-source-release-pill').forEach(pill => {
          const selected = pill.dataset.releaseFilter === 'all';
          pill.classList.toggle('active', selected);
          pill.setAttribute('aria-selected', String(selected));
        });
        wizardSourcePendingSelection = added.id;
        resetWizardSourcePickerView();
        renderWizardSourcePickerList();
        setWizardSourcePendingSelection(added.id);
        syncSourcesUi();
        const manifestReady = results[0].status === 'fulfilled' && Array.isArray(results[0].value);
        const pendingStatus = document.getElementById('wizardSourcePendingStatus');
        if (pendingStatus) pendingStatus.textContent = manifestReady
          ? `Source added · ${added.name}. Confirm to use it.`
          : `Source saved, but patch metadata could not be verified yet · ${added.name}.`;
        btnSave.disabled = false;
        if (saveLabel) saveLabel.textContent = 'Add source';
      }
    };
  }

  if (localInput && !localInput.dataset.boundLocalBundle) {
    localInput.dataset.boundLocalBundle = 'true';
    localInput.addEventListener('change', async event => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;
      const status = document.getElementById('wizardAddSourceStatus');
      const nameInput = document.getElementById('inputWizSourceName');
      const btnLabel = document.querySelector('#btnWizImportLocalBundle span');
      await handleLocalBundleImport(file, {
        displayName: nameInput ? nameInput.value.trim() : '',
        statusEl: status,
        buttonLabelEl: btnLabel,
        inspectBtn: btnInspectLocal,
        onImported: added => {
          if (nameInput) nameInput.value = '';
          wizardSourcePickerFilter = 'all';
          wizardSourceReleaseFilter = 'all';
          wizardSourcePickerSearch = '';
          const searchInput = document.getElementById('inputSearchWizardSource');
          if (searchInput) searchInput.value = '';
          document.querySelectorAll('.source-filter-pill').forEach(pill => {
            const selected = pill.dataset.filter === 'all';
            pill.classList.toggle('active', selected);
            pill.setAttribute('aria-selected', String(selected));
          });
          document.querySelectorAll('.wizard-source-release-pill').forEach(pill => {
            const selected = pill.dataset.releaseFilter === 'all';
            pill.classList.toggle('active', selected);
            pill.setAttribute('aria-selected', String(selected));
          });
          wizardSourcePendingSelection = added.id;
          if (STATE.sourceManifestStatus[added.id]?.status === 'ready') {
            resetWizardSourcePickerView();
            renderWizardSourcePickerList();
            setWizardSourcePendingSelection(added.id);
            syncSourcesUi();
            setText('wizardSourcePendingStatus', `Local bundle added · ${added.name}. Confirm to use it.`);
          } else {
            renderWizardSourcePickerList();
            syncSourcesUi();
          }
        }
      });
    });
  }

  if (btnInspectLocal && !btnInspectLocal.dataset.boundLocalInspect) {
    btnInspectLocal.dataset.boundLocalInspect = 'true';
    btnInspectLocal.addEventListener('click', async () => {
      const sourceId = btnInspectLocal.dataset.sourceId;
      const sourceObj = STATE.sources.find(s => s.id === sourceId);
      const status = document.getElementById('wizardAddSourceStatus');
      if (!sourceObj?.bundleUrl) return;
      btnInspectLocal.disabled = true;
      btnInspectLocal.textContent = 'Preparing runtime & reading patches…';
      if (status) status.textContent = 'Preparing engine runtime to inspect local bundle…';
      try {
        const data = await inspectLocalBundleWithRuntime(sourceObj.bundleUrl, true);
        if (!data.inspected || !Array.isArray(data.patches) || !data.patches.length) {
          throw new Error(data.message || 'Could not read patch list from this bundle.');
        }
        addLocalBundleSource({
          id: sourceObj.id.replace(/^local_/, ''),
          bundleUrl: sourceObj.bundleUrl,
          format: sourceObj.bundleFormat,
          name: sourceObj.name,
          fileName: sourceObj.fileName,
          size: sourceObj.bundleSize,
          sha256: sourceObj.sha256,
          publicKey: data.publicKey || sourceObj.reseamPublicKey || '',
          bundleVersion: data.bundleVersion || sourceObj.bundleVersion || '',
          patches: data.patches,
          message: data.message
        });
        btnInspectLocal.classList.add('hidden');
        wizardSourcePendingSelection = sourceObj.id;
        resetWizardSourcePickerView();
        renderWizardSourcePickerList();
        setWizardSourcePendingSelection(sourceObj.id);
        syncSourcesUi();
        setText('wizardSourcePendingStatus', `Local bundle ready · ${data.patches.length} patches found.`);
      } catch (err) {
        if (status) status.textContent = err.message || 'Failed to inspect local bundle.';
      } finally {
        btnInspectLocal.disabled = false;
        btnInspectLocal.textContent = 'Load patch list (prepare runtime)';
      }
    });
  }

  const confirmSelection = document.getElementById('btnConfirmWizardSource');
  if (confirmSelection) {
    confirmSelection.onclick = async () => {
      const sourceId = wizardSourcePendingSelection;
      if (!sourceId || confirmSelection.disabled) return;
      const previousSourceId = STATE.currentSource;
      const keepCurrentRelease = sourceId === STATE.currentSource && Boolean(STATE.patchTag);
      const pendingStatus = document.getElementById('wizardSourcePendingStatus');
      const selectedSrc = STATE.sources.find(entry => entry.id === sourceId);
      const hasKnownBundleReleases = Boolean(selectedSrc && getKnownSourceReleases(selectedSrc).some(rel => sourceReleaseBundleAsset(selectedSrc, rel)));
      const sourceScrollTop = document.querySelector('.wizard-picker-body')?.scrollTop || 0;
      if (!keepCurrentRelease && !hasKnownBundleReleases) {
        confirmSelection.disabled = true;
        confirmSelection.querySelector('span').textContent = 'Checking source…';
        if (pendingStatus) pendingStatus.textContent = 'Checking releases for the selected source…';
      }
      const ready = keepCurrentRelease
        ? true
        : await selectPatchSource(sourceId, { awaitFullReleases: !hasKnownBundleReleases, skipSourceListRender: true });
      if (ready) {
        wizardSourcePickerScrollTop = sourceScrollTop;
        modal?.classList.add('hidden');
        wizardSourcePendingSelection = sourceId;
        resetWizardSourcePickerView();
        syncSourcesUi();
        const confirmLabel = confirmSelection.querySelector('span');
        if (confirmLabel) confirmLabel.textContent = 'Continue to releases';
        requestAnimationFrame(() => openPatchTagPickerModal());
      } else {
        if (previousSourceId && previousSourceId !== sourceId) await selectPatchSource(previousSourceId, { awaitFullReleases: false, skipSourceListRender: true });
        confirmSelection.querySelector('span').textContent = 'Continue to releases';
        if (pendingStatus) pendingStatus.textContent = 'Source not ready yet. Check releases and patch bundle, then try again.';
        setWizardSourcePendingSelection(sourceId);
      }
    };
  }

  if (btnReset) {
    btnReset.onclick = () => {
      pickerCard?.classList.add('is-resetting');
      resetStatus && (resetStatus.textContent = '');
      document.getElementById('wizardSourceConfirmRow')?.classList.add('hidden');
      sourceToolbar?.classList.add('hidden');
      resetConfirm?.classList.remove('hidden');
      syncSourcesUi();
      btnReset.setAttribute('aria-expanded', 'true');
      requestAnimationFrame(() => btnCancelReset?.focus());
    };
  }
  if (btnCancelReset) {
    btnCancelReset.onclick = () => {
      pickerCard?.classList.remove('is-resetting');
      resetConfirm?.classList.add('hidden');
      document.getElementById('wizardSourceConfirmRow')?.classList.remove('hidden');
      sourceToolbar?.classList.remove('hidden');
      syncSourcesUi();
      btnReset?.setAttribute('aria-expanded', 'false');
      btnReset?.focus();
    };
  }
  if (btnConfirmReset) {
    btnConfirmReset.onclick = async () => {
      pickerCard?.classList.remove('is-resetting');
      resetSourcesToDefault();
      await cleanupOrphanedLocalBundlesOnDaemon();
      wizardSourcePendingSelection = null;
      wizardSourcePickerFilter = 'compatible';
      document.querySelectorAll('.source-filter-pill').forEach(pill => {
        const selected = pill.dataset.filter === 'compatible';
        pill.classList.toggle('active', selected);
        pill.setAttribute('aria-selected', String(selected));
      });
      resetConfirm?.classList.add('hidden');
      document.getElementById('wizardSourceConfirmRow')?.classList.remove('hidden');
      sourceToolbar?.classList.remove('hidden');
      syncSourcesUi();
      btnReset?.setAttribute('aria-expanded', 'false');
      if (resetStatus) resetStatus.textContent = 'Default sources restored. Re-select a source to continue.';
      renderWizardSourcePickerList();
      setWizardSourcePendingSelection(null);
      renderWizardSourceStep();
      requestAnimationFrame(() => btnReset?.focus());
    };
  }
}

function renderStep2ChannelSection() {
  const releases = STATE.patchReleases || [];
  const currentTag = STATE.patchTag || '';
  const hasSource = Boolean(STATE.currentSource);

  const picker = document.getElementById('btnChannelPicker');
  const title = document.getElementById('channelChoiceTitle');
  const subtitle = document.getElementById('channelChoiceSubtitle');
  const badge = document.getElementById('channelChoiceBadge');
  const loadStatus = document.getElementById('channelLoadStatus');
  const loadTitle = document.getElementById('channelLoadTitle');
  const loadDetail = document.getElementById('channelLoadDetail');
  const latestStable = releases.find(r => !r.prerelease && !r.draft);
  const latestPre = releases.find(r => r.prerelease && !r.draft);
  const newestRelease = releases.find(r => !r.draft);
  const selectedRelease = currentTag === 'latest'
    ? latestStable
    : currentTag === 'dev' || currentTag === 'prerelease'
      ? latestPre
      : releases.find(r => (r.tag_name || r.name) === currentTag);
  const selectedTag = selectedRelease?.tag_name || selectedRelease?.name || currentTag;
  const selectedDate = selectedRelease?.published_at ? formatCompactReleaseDate(selectedRelease.published_at) : '';
  const newestTag = newestRelease?.tag_name || newestRelease?.name || '';
  const stableTag = (releases.find(release => !release.prerelease && !release.draft)?.tag_name) || '';
  const isLatest = Boolean(selectedTag && newestTag && selectedTag === newestTag);

  if (title) title.textContent = !hasSource
    ? 'Select a source first'
    : !currentTag
      ? 'Select release channel'
      : selectedRelease?.isLocalBundle
        ? `Local · ${selectedRelease.name || selectedRelease.localBundleFileName || 'bundle'}`
        : `Release · ${selectedTag}`;
  if (subtitle) {
    const activeEngine = typeof getReleaseEngineFormat === 'function' ? getReleaseEngineFormat(null, selectedRelease) : 'morphe';
    subtitle.textContent = !hasSource
      ? 'Channel is available after selecting a source'
      : !currentTag
        ? 'No channel selected yet'
        : selectedRelease?.isLocalBundle
          ? `Local file · ${activeEngine === 'reseam' ? 'Reseam' : 'Morphe'}${selectedRelease.localBundleFileName ? ` · ${selectedRelease.localBundleFileName}` : ''}`
          : `${selectedRelease?.prerelease ? 'Pre-release' : 'Stable'} · ${activeEngine === 'reseam' ? 'Reseam' : 'Morphe'}${selectedDate ? ` · ${selectedDate}` : ''}`;
  }
  if (badge) badge.classList.toggle('hidden', !isLatest);
  if (loadStatus) {
    const hasVerifiedMetadata = Boolean(currentTag && STATE.patches.length > 0 && !STATE.channelLoading);
    const manifestState = STATE.sourceManifestStatus[STATE.currentSource] || {};
    const metadataError = manifestState.error || manifestState.metadataError || '';
    loadStatus.classList.toggle('hidden', !currentTag);
    loadStatus.classList.toggle('is-loading', STATE.channelLoading);
    loadStatus.classList.toggle('is-ready', hasVerifiedMetadata);
    loadStatus.classList.toggle('is-error', Boolean(currentTag && !STATE.channelLoading && !hasVerifiedMetadata));
    if (loadTitle) loadTitle.textContent = STATE.channelLoading
      ? 'Checking release metadata…'
      : hasVerifiedMetadata ? 'Release metadata ready' : 'Release metadata unavailable';
    if (loadDetail) loadDetail.textContent = STATE.channelLoading
      ? 'Compatibility metadata only. Patch bundle is not downloaded yet.'
      : hasVerifiedMetadata
        ? `${STATE.patches.length} verified patches · bundle not downloaded yet`
        : metadataError || 'No bundle downloaded. Re-select a release or try again.';
  }
  if (picker) {
    picker.disabled = !hasSource;
    picker.onclick = hasSource ? () => openPatchTagPickerModal() : null;
  }

  if (typeof renderPrereleaseWarning === 'function') {
    renderPrereleaseWarning(loadStatus || picker);
  }

  bindPatchTagPickerModalEvents();
  updateWizardNavigationState();
}

let tagPickerFilter = 'all';
let tagPickerSearch = '';
let tagPickerEventsBound = false;
let tagPickerPendingTag = '';

function bindPatchTagPickerModalEvents() {
  if (tagPickerEventsBound) return;
  tagPickerEventsBound = true;

  const modal = document.getElementById('modalPatchTagPicker');
  const btnBackToSource = document.getElementById('btnBackTagPicker');
  const btnApplyManual = document.getElementById('btnApplyManualTag');
  const btnConfirmTag = document.getElementById('btnConfirmPatchTag');
  const inputManual = document.getElementById('inputManualTag');
  const btnToggleManual = document.getElementById('btnToggleManualTag');
  const drawerManual = document.getElementById('drawerManualTag');
  const iconToggleManual = document.getElementById('manualToggleIcon');
  const searchInput = document.getElementById('inputSearchPatchTag');
  const filterPills = modal?.querySelectorAll('.tag-filter-pill') || [];
  const tagLocalInput = document.getElementById('inputTagImportLocalBundle');
  const tagInspectBtn = document.getElementById('btnTagInspectLocalBundle');

  if (tagLocalInput && !tagLocalInput.dataset.boundTagLocal) {
    tagLocalInput.dataset.boundTagLocal = 'true';
    tagLocalInput.addEventListener('change', async event => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;
      const activeSrc = STATE.sources.find(s => s.id === STATE.currentSource);
      if (!activeSrc) return;
      const statusEl = document.getElementById('tagLocalBundleStatus');
      const labelEl = document.getElementById('labelTagImportLocalBundle');
      await handlePerSourceLocalBundleImport(activeSrc, file, {
        statusEl,
        buttonLabelEl: labelEl,
        inspectBtn: tagInspectBtn,
        onAttached: (entry) => {
          tagPickerFilter = 'all';
          tagPickerSearch = '';
          if (searchInput) searchInput.value = '';
          filterPills.forEach(p => p.classList.toggle('active', p.dataset.filter === 'all'));
          tagPickerPendingTag = entry.tag;
          renderFilteredTagsList();
          updatePendingReleaseAction(entry.tag);
          renderWizardSourcePickerList();
          if (typeof renderWizardActiveSource === 'function') renderWizardActiveSource();
        }
      });
    });
  }

  if (tagInspectBtn && !tagInspectBtn.dataset.boundTagInspect) {
    tagInspectBtn.dataset.boundTagInspect = 'true';
    tagInspectBtn.addEventListener('click', async () => {
      const sourceId = tagInspectBtn.dataset.sourceId || STATE.currentSource;
      const bundleUrl = tagInspectBtn.dataset.bundleUrl || '';
      const bundleId = tagInspectBtn.dataset.bundleId || '';
      const statusEl = document.getElementById('tagLocalBundleStatus');
      if (!sourceId || !bundleUrl) return;
      const existing = typeof getLocalBundlesForSource === 'function'
        ? getLocalBundlesForSource(sourceId).find(item => item.bundleUrl === bundleUrl || item.id === bundleId)
        : null;
      tagInspectBtn.disabled = true;
      tagInspectBtn.textContent = 'Preparing runtime & reading patches…';
      if (statusEl) statusEl.textContent = 'Preparing engine runtime to inspect local bundle…';
      try {
        const data = await inspectLocalBundleWithRuntime(bundleUrl, true);
        if (!data.inspected || !Array.isArray(data.patches) || !data.patches.length) {
          throw new Error(data.message || 'Could not read patch list from this bundle.');
        }
        const entry = attachLocalBundleToSource(sourceId, {
          id: existing?.id || bundleId,
          bundleUrl,
          format: data.format || existing?.format,
          name: existing?.name,
          fileName: existing?.fileName,
          size: existing?.size,
          sha256: existing?.sha256,
          publicKey: data.publicKey || existing?.publicKey || '',
          bundleVersion: data.bundleVersion || existing?.bundleVersion || '',
          inspected: true,
          patches: data.patches
        });
        tagInspectBtn.classList.add('hidden');
        if (statusEl) statusEl.textContent = `Loaded ${entry.name} · ${data.patches.length} patches ready.`;
        tagPickerPendingTag = entry.tag;
        renderFilteredTagsList();
        updatePendingReleaseAction(entry.tag);
        renderWizardSourcePickerList();
      } catch (err) {
        if (statusEl) statusEl.textContent = err.message || 'Failed to inspect local bundle.';
      } finally {
        tagInspectBtn.disabled = false;
        tagInspectBtn.textContent = 'Load patch list (prepare runtime)';
      }
    });
  }

  const returnToSource = () => {
    modal?.classList.add('hidden');
    resetHeaderSearchPin?.('releases');
    clearWizardBackToTopTimer?.('releases');
    syncReleasePickerSearchToggle?.();
    if (STATE.activeScreen === 'wizard' && STATE.wizardStep === 2) {
      wizardSourcePickerPreserveNextOpen = true;
      requestAnimationFrame(() => document.getElementById('btnOpenWizardSourcePicker')?.click());
    } else requestAnimationFrame(() => wizardOverlayReturnFocus?.focus());
  };
  if (btnBackToSource && modal) btnBackToSource.onclick = returnToSource;

  if (modal) {
    modal.onclick = (e) => {
      if (e.target === modal) returnToSource();
    };
  }

  if (btnToggleManual && drawerManual) {
    btnToggleManual.onclick = () => {
      const isHidden = drawerManual.classList.toggle('hidden');
      if (iconToggleManual) iconToggleManual.textContent = isHidden ? '▾' : '▴';
    };
  }

  if (btnApplyManual && inputManual) {
    btnApplyManual.onclick = () => {
      const val = inputManual.value.trim();
      if (!val) return;
      tagPickerPendingTag = val;
      renderFilteredTagsList();
      updatePendingReleaseAction(val);
    };
  }
  if (btnConfirmTag) {
    btnConfirmTag.onclick = async () => {
      const tag = tagPickerPendingTag;
      if (!tag || btnConfirmTag.disabled) return;
      const activeSrc = STATE.sources.find(s => s.id === STATE.currentSource);
      const release = (STATE.patchReleases || []).find(item => (item.tag_name || item.name) === tag);
      const alreadyActiveReady = Boolean(
        activeSrc
        && STATE.patchTag === tag
        && activeSrc.bundleStatus === 'ready'
        && Array.isArray(STATE.patches)
        && STATE.patches.length > 0
        && !STATE.channelLoading
      );
      btnConfirmTag.disabled = true;
      let ready = alreadyActiveReady;
      try {
        if (!alreadyActiveReady) {
          ready = await syncReleaseChannelSelection(tag, release ? Boolean(release.prerelease) : null);
        }
        if (activeSrc && activeSrc.bundleStatus === 'missing') {
          if (typeof showRvxToast === 'function') {
            const label = typeof formatReleaseDisplayTag === 'function' ? formatReleaseDisplayTag(release, tag) : tag;
            showRvxToast(`Release "${label}" has no compatible patch bundle asset for ${activeSrc.name || activeSrc.id}. Pick a listed release.`);
          }
          return;
        }
        if (release?.isLocalBundle && !ready) {
          const localUrl = release.assets?.[0]?.browser_download_url || '';
          const tagLocalInspect = document.getElementById('btnTagInspectLocalBundle');
          const tagLocalStatus = document.getElementById('tagLocalBundleStatus');
          if (tagLocalInspect && localUrl) {
            tagLocalInspect.dataset.sourceId = activeSrc?.id || '';
            tagLocalInspect.dataset.bundleId = release.localBundleId || '';
            tagLocalInspect.dataset.bundleUrl = localUrl;
            tagLocalInspect.classList.remove('hidden');
          }
          if (tagLocalStatus) {
            tagLocalStatus.textContent = 'Patch list not loaded yet. Tap "Load patch list (prepare runtime)" to inspect this local bundle.';
          }
          if (typeof showRvxToast === 'function') {
            showRvxToast('Prepare runtime to inspect this local bundle before continuing.');
          }
          return;
        }
      } finally {
        btnConfirmTag.disabled = false;
      }
      if (modal) modal.classList.add('hidden');
      if (inputManual) inputManual.value = '';
      resetHeaderSearchPin?.('releases');
      clearWizardBackToTopTimer?.('releases');
      syncReleasePickerSearchToggle?.();
      goToWizardStep(3);
    };
  }

  if (searchInput) {
    searchInput.oninput = (e) => {
      tagPickerSearch = e.target.value.toLowerCase().trim();
      const scrollBody = document.getElementById('modalTagsScrollBody') || document.getElementById('modalTagsList');
      if (scrollBody) scrollBody.scrollTop = 0;
      renderFilteredTagsList();
      syncReleasePickerSearchToggle?.(e.target.value);
    };
  }

  filterPills.forEach(pill => {
    pill.onclick = () => {
      filterPills.forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      tagPickerFilter = pill.dataset.filter || 'all';
      const scrollBody = document.getElementById('modalTagsScrollBody') || document.getElementById('modalTagsList');
      if (scrollBody) scrollBody.scrollTop = 0;
      renderFilteredTagsList();
      syncReleasePickerSearchToggle?.(tagPickerSearch);
    };
  });
}

function renderFilteredTagsList() {
  const listContainer = document.getElementById('modalTagsList');
  if (!listContainer) return;
  const scrollBody = document.getElementById('modalTagsScrollBody') || listContainer;
  const preservedScrollTop = scrollBody.scrollTop;
  const modal = document.getElementById('modalPatchTagPicker');

  const releases = STATE.patchReleases || [];
  const newestRelease = releases.find(release => !release.draft);
  const newestTag = newestRelease?.tag_name || newestRelease?.name || '';
  const stableTag = (releases.find(release => !release.prerelease && !release.draft)?.tag_name) || '';

  const filtered = releases.filter(rel => {
    const isLocal = Boolean(rel.isLocalBundle);
    const tagName = (rel.tag_name || rel.name || rel.localBundleFileName || '').toLowerCase();
    const isPre = !!rel.prerelease;

    if (tagPickerFilter === 'stable' && isPre) return false;
    if (tagPickerFilter === 'pre' && (isLocal || !isPre)) return false;
    if (tagPickerSearch) {
      const hay = `${tagName} ${String(rel.name || '').toLowerCase()} ${String(rel.localBundleFileName || '').toLowerCase()}`;
      if (!hay.includes(tagPickerSearch)) return false;
    }
    return true;
  });

  const activeSrc = (STATE.sources || []).find(s => s.id === STATE.currentSource);
  listContainer.innerHTML = '';
  if (filtered.length === 0) {
    if (typeof renderEmptyReleasePickerState === 'function') renderEmptyReleasePickerState(listContainer, activeSrc, releases.length);
    else listContainer.innerHTML = '<div class="tag-picker-item" style="justify-content:center;color:#94A3B8;padding:24px 12px;"><span class="morphe-muted-hint">No releases match your filter or search.</span></div>';
    return;
  }

  filtered.forEach(rel => {
    const tagName = rel.tag_name || rel.name;
    const isLocal = Boolean(rel.isLocalBundle);
    const isPre = !!rel.prerelease;
    const isSelected = tagPickerPendingTag === tagName;
    const isLatestRelease = !isLocal && Boolean(newestTag && tagName === newestTag);
    const dateStr = rel.published_at ? formatCompactReleaseDate(rel.published_at) : '';
    const releaseEngine = typeof getReleaseEngineFormat === 'function' ? getReleaseEngineFormat(null, rel) : 'morphe';
    const shortSha = rel.localBundleSha256 ? String(rel.localBundleSha256).slice(0, 8) : '';
    const displayLabel = isLocal ? (rel.name || rel.localBundleFileName || tagName) : tagName;
    const metaLine = isLocal
      ? (rel.localBundlePatchCount
        ? `Local file · ${rel.localBundlePatchCount} ${rel.localBundlePatchCount === 1 ? 'patch' : 'patches'}`
        : rel.localBundleInspected === false
          ? 'Local file · Tap "Load patches" to inspect'
          : (rel.localBundleFileName || 'Local file'))
      : dateStr;

    const row = document.createElement('div');
    row.className = `tag-picker-item ${isSelected ? 'active' : ''}`;
    row.dataset.tagName = tagName;
    row.setAttribute('role', 'radio');
    row.setAttribute('aria-checked', isSelected ? 'true' : 'false');
    row.tabIndex = 0;

    const statusBadge = isLocal
      ? '<span class="tag-simple-badge badge-latest">Local</span>'
      : tagName === stableTag && isLatestRelease
        ? '<span class="tag-simple-badge badge-latest">Latest</span>'
        : tagName === stableTag
          ? '<span class="tag-simple-badge badge-stable">Latest stable</span>'
          : isLatestRelease
            ? '<span class="tag-simple-badge badge-latest">Latest</span>'
            : `<span class="tag-simple-badge ${isPre ? 'badge-pre' : 'badge-stable'}">${isPre ? 'Pre-release' : 'Stable'}</span>`;

    row.innerHTML = `
      <div class="tag-item-radio">
        ${isSelected ? '<span class="source-radio-dot"></span>' : ''}
      </div>
      <div class="tag-item-info">
        <div class="tag-item-name-row">
          <span class="tag-item-name">${escapeHtml(displayLabel)}</span>
          <span class="tag-simple-badge ${releaseEngine === 'reseam' ? 'badge-latest' : 'badge-stable'}">${releaseEngine === 'reseam' ? 'Reseam' : 'Morphe'}</span>
          ${statusBadge}
        </div>
        ${metaLine ? `<span class="tag-item-date">${escapeHtml(metaLine)}</span>` : ''}
      </div>
      ${isLocal ? `
      <div class="tag-local-row-actions">
        ${rel.localBundleInspected === false ? '<button type="button" class="btn-tag-inspect-local" title="Prepare runtime and load patch list">Load patches</button>' : ''}
        <button type="button" class="btn-tag-remove-local" title="Remove local bundle ${escapeHtml(displayLabel)}" aria-label="Remove local bundle ${escapeHtml(displayLabel)}">Remove</button>
      </div>
      ` : `
      <button type="button" class="btn-tag-changelog" title="Release notes for ${escapeHtml(tagName)}">
        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
        <span>Notes</span>
      </button>
      `}
    `;

    row.addEventListener('keydown', event => {
      if (event.target !== row || !['Enter', ' '].includes(event.key)) return;
      event.preventDefault();
      row.click();
    });
    row.addEventListener('click', async (e) => {
      const inspectRowBtn = e.target.closest('.btn-tag-inspect-local');
      if (inspectRowBtn) {
        e.stopPropagation();
        const localUrl = rel.assets?.[0]?.browser_download_url || '';
        const statusEl = document.getElementById('tagLocalBundleStatus');
        if (!localUrl || !activeSrc?.id) return;
        inspectRowBtn.disabled = true;
        inspectRowBtn.textContent = 'Loading…';
        try {
          const data = await inspectLocalBundleWithRuntime(localUrl, true);
          if (!data.inspected || !Array.isArray(data.patches) || !data.patches.length) {
            throw new Error(data.message || 'Could not read patch list from this bundle.');
          }
          const entry = attachLocalBundleToSource(activeSrc.id, {
            id: rel.localBundleId,
            bundleUrl: localUrl,
            format: data.format || rel.localBundleFormat,
            name: rel.name,
            fileName: rel.localBundleFileName,
            size: rel.assets?.[0]?.size || 0,
            sha256: rel.localBundleSha256 || '',
            publicKey: data.publicKey || rel.reseamPublicKey || '',
            bundleVersion: data.bundleVersion || rel.bundleVersion || '',
            inspected: true,
            patches: data.patches
          });
          tagPickerPendingTag = entry.tag;
          if (statusEl) statusEl.textContent = `Loaded ${entry.name} · ${data.patches.length} patches ready.`;
          renderFilteredTagsList();
          updatePendingReleaseAction(entry.tag);
          renderWizardSourcePickerList();
        } catch (err) {
          if (statusEl) statusEl.textContent = err.message || 'Failed to inspect local bundle.';
          inspectRowBtn.disabled = false;
          inspectRowBtn.textContent = 'Load patches';
        }
        return;
      }
      const removeBtn = e.target.closest('.btn-tag-remove-local');
      if (removeBtn) {
        e.stopPropagation();
        if (removeBtn.dataset.confirmDelete !== 'true') {
          removeBtn.dataset.confirmDelete = 'true';
          removeBtn.classList.add('is-confirming');
          removeBtn.textContent = 'Tap again';
          clearTimeout(Number(removeBtn.dataset.confirmTimer || 0));
          removeBtn.dataset.confirmTimer = String(setTimeout(() => {
            delete removeBtn.dataset.confirmDelete;
            removeBtn.classList.remove('is-confirming');
            removeBtn.textContent = 'Remove';
          }, 4000));
          return;
        }
        clearTimeout(Number(removeBtn.dataset.confirmTimer || 0));
        await deletePerSourceLocalBundle(activeSrc?.id, rel.localBundleId);
        if (tagPickerPendingTag === tagName) tagPickerPendingTag = '';
        renderFilteredTagsList();
        updatePendingReleaseAction(tagPickerPendingTag);
        renderWizardSourcePickerList();
        if (typeof renderWizardActiveSource === 'function') renderWizardActiveSource();
        return;
      }
      if (e.target.closest('.btn-tag-changelog')) {
        e.stopPropagation();
        showPatchNotesModal(tagName);
        return;
      }
      tagPickerPendingTag = tagName;
      document.querySelectorAll('#modalTagsList .tag-picker-item').forEach(item => {
        const selected = item.dataset.tagName === tagName;
        item.classList.toggle('active', selected);
        item.setAttribute('aria-checked', String(selected));
        const radio = item.querySelector('.tag-item-radio');
        if (radio) radio.innerHTML = selected ? '<span class="source-radio-dot"></span>' : '';
      });
      updatePendingReleaseAction(tagName);
      if (typeof prefetchSourceManifest === 'function') prefetchSourceManifest(activeSrc, tagName);
    });

    listContainer.appendChild(row);
  });
  if (typeof appendReleaseLoadMoreFooter === 'function') appendReleaseLoadMoreFooter(listContainer, activeSrc, filtered.length);
  scrollBody.scrollTop = preservedScrollTop;
}

function openPatchTagPickerModal() {
  const modal = document.getElementById('modalPatchTagPicker');
  const titleEl = document.getElementById('modalTagPickerTitle');
  const subEl = document.getElementById('modalTagPickerSub');
  const searchInput = document.getElementById('inputSearchPatchTag');

  const activeSrc = STATE.sources.find(s => s.id === STATE.currentSource);
  if (!activeSrc) return;
  wizardOverlayReturnFocus = document.querySelector('#wizardStep2 .wizard-pane-title');
  tagPickerPendingTag = STATE.patchTag || '';
  const sourceName = activeSrc.name || getSourceDisplayName(activeSrc.id);
  if (titleEl) titleEl.textContent = `Releases · ${sourceName}`;
  const tagLocalBar = document.getElementById('tagLocalBundleBar');
  const tagLocalStatus = document.getElementById('tagLocalBundleStatus');
  const tagLocalInspect = document.getElementById('btnTagInspectLocalBundle');
  const tagLocalLabel = document.getElementById('labelTagImportLocalBundle');
  if (tagLocalBar) tagLocalBar.classList.toggle('hidden', Boolean(activeSrc.isLocalBundle));
  if (tagLocalStatus) tagLocalStatus.textContent = '';
  if (tagLocalInspect) tagLocalInspect.classList.add('hidden');
  if (tagLocalLabel) tagLocalLabel.textContent = `Load local bundle for ${sourceName} (.mpp / .reseam)`;
  if (typeof mergeLocalReleasesForSource === 'function' && !activeSrc.isLocalBundle) {
    STATE.sourceReleases[activeSrc.id] = mergeLocalReleasesForSource(activeSrc.id, STATE.sourceReleases[activeSrc.id] || []);
    STATE.patchReleases = STATE.sourceReleases[activeSrc.id].filter(rel => sourceReleaseBundleAsset(activeSrc, rel));
  }

  tagPickerFilter = 'all';
  tagPickerSearch = '';
  resetHeaderSearchPin?.('releases');
  if (searchInput) searchInput.value = '';

  const filterPills = modal?.querySelectorAll('.tag-filter-pill') || [];
  filterPills.forEach(p => p.classList.toggle('active', p.dataset.filter === 'all'));

  bindPatchTagPickerModalEvents();
  const scrollBody = document.getElementById('modalTagsScrollBody') || document.getElementById('modalTagsList');
  if (scrollBody) scrollBody.scrollTop = 0;
  renderFilteredTagsList();
  updatePendingReleaseAction(tagPickerPendingTag);

  if (modal) {
    modal.classList.remove('hidden');
    clearWizardBackToTopTimer?.('sources');
    const relCtrl = typeof registerWizardBackToTop === 'function' ? registerWizardBackToTop({
      step: 'releases',
      scrollable: scrollBody,
      fab: document.getElementById('btnWizardReleasesBackToTop'),
      isActive: () => STATE.wizardStep === 2 && !modal.classList.contains('hidden'),
      onScrollSync: () => syncReleasePickerSearchToggle?.(tagPickerSearch)
    }) : null;
    relCtrl?.sync(false);
    requestAnimationFrame(() => { titleEl?.focus(); syncReleasePickerSearchToggle?.(tagPickerSearch); });
  }

  const newestTag = (STATE.patchReleases || []).find(rel => !rel.draft)?.tag_name || '';
  const prefetchTag = tagPickerPendingTag || newestTag;
  const prefetchRel = (STATE.patchReleases || []).find(rel => (rel.tag_name || rel.name) === prefetchTag);
  if (typeof prefetchSourceManifest === 'function' && prefetchTag && !(prefetchRel?.isLocalBundle && prefetchRel.localBundleInspected === false)) {
    prefetchSourceManifest(activeSrc, prefetchTag);
  }

  // Show cached releases immediately, then upgrade/sync in background without disrupting selection or scroll.
  const needsUpgrade = activeSrc.releaseStatus === 'catalog' || activeSrc.releaseStatus === 'summary';
  const stale = Date.now() - (activeSrc.releaseMeta?.checkedAt || 0) > 120000;
  const shouldRefreshTags = Boolean(activeSrc?.repository)
    && STATE.activeScreen !== 'progress'
    && (needsUpgrade || stale);
  if (shouldRefreshTags) {
    if (subEl) subEl.textContent = needsUpgrade ? `Loading ${sourceName} release history…` : `Checking ${sourceName} updates…`;
    loadSourceReleaseList(activeSrc, false).then(fullReleases => {
      if (STATE.currentSource !== activeSrc.id || STATE.wizardStep !== 2 || modal?.classList.contains('hidden')) return;
      const bundleReleases = fullReleases.filter(release => sourceReleaseBundleAsset(activeSrc, release));
      const mergedBundleReleases = typeof mergeLocalReleasesForSource === 'function'
        ? mergeLocalReleasesForSource(activeSrc.id, bundleReleases)
        : bundleReleases;
      if (mergedBundleReleases.length > 0) STATE.patchReleases = mergedBundleReleases;
      if (subEl) {
        subEl.textContent = activeSrc.releaseMeta?.status === 'rate-limited'
          ? `${sourceName} · Cached data (temporary API limit)`
          : sourceName;
      }
      renderFilteredTagsList();
      const topTag = (STATE.patchReleases || []).find(rel => !rel.draft)?.tag_name || '';
      const nextPrefetchTag = tagPickerPendingTag || topTag;
      const nextPrefetchRel = (STATE.patchReleases || []).find(rel => (rel.tag_name || rel.name) === nextPrefetchTag);
      if (typeof prefetchSourceManifest === 'function' && nextPrefetchTag && !(nextPrefetchRel?.isLocalBundle && nextPrefetchRel.localBundleInspected === false)) {
        prefetchSourceManifest(activeSrc, nextPrefetchTag);
      }
    });
  }
}

function formatCompactReleaseDate(isoStr) {
  const date = new Date(isoStr);
  if (!isoStr || Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

async function inspectLocalBundleWithRuntime(bundleUrl, ensureRuntime = false) {
  if (!STATE.daemonOnline) {
    throw new Error('Local bundle inspection requires the local device daemon.');
  }
  const res = await fetch(`${STATE.daemonUrl}/api/v1/sources/local-bundle/inspect`, {
    method: 'POST',
    headers: { ...daemonAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ bundleUrl, ensureRuntime: Boolean(ensureRuntime) })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

async function cleanupOrphanedLocalBundlesOnDaemon() {
  if (typeof drainOrphanedLocalBundleUrls !== 'function') return;
  const urls = drainOrphanedLocalBundleUrls();
  if (!STATE.daemonOnline || !urls.length) return;
  for (const bundleUrl of urls) {
    try {
      await fetch(`${STATE.daemonUrl}/api/v1/sources/local-bundle/delete`, {
        method: 'POST',
        headers: { ...daemonAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ bundleUrl })
      });
    } catch (_) {}
  }
}

async function deletePerSourceLocalBundle(sourceId, bundleId) {
  const removed = typeof removeLocalBundleFromSource === 'function'
    ? removeLocalBundleFromSource(sourceId, bundleId)
    : null;
  if (!removed) return null;
  if (STATE.daemonOnline && removed.bundleUrl && (typeof isLocalBundleUrlReferenced !== 'function' || !isLocalBundleUrlReferenced(removed.bundleUrl))) {
    try {
      await fetch(`${STATE.daemonUrl}/api/v1/sources/local-bundle/delete`, {
        method: 'POST',
        headers: { ...daemonAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ bundleUrl: removed.bundleUrl })
      });
    } catch (_) {}
  }
  if (typeof showRvxToast === 'function') showRvxToast(`Removed local bundle: ${removed.name}`);
  return removed;
}

async function handlePerSourceLocalBundleImport(sourceObj, file, { statusEl = null, buttonLabelEl = null, inspectBtn = null, onAttached = null } = {}) {
  const origLabel = buttonLabelEl ? buttonLabelEl.textContent : '';
  const name = String(file?.name || '').toLowerCase();
  if (!sourceObj?.id) return null;
  if (!name.endsWith('.mpp') && !name.endsWith('.reseam')) {
    if (statusEl) statusEl.textContent = 'Unsupported file. Select a .mpp or .reseam patch bundle.';
    return null;
  }
  if (!STATE.daemonOnline) {
    if (statusEl) statusEl.textContent = 'Start RVext Patcher on your Android device (local daemon offline) to load local bundles.';
    return null;
  }
  try {
    if (buttonLabelEl) buttonLabelEl.textContent = 'Importing bundle…';
    if (statusEl) statusEl.textContent = `Validating ${file.name}…`;
    if (inspectBtn) inspectBtn.classList.add('hidden');
    const form = new FormData();
    form.append('file', file, file.name);
    const res = await fetch(`${STATE.daemonUrl}/api/v1/sources/import-bundle`, {
      method: 'POST',
      headers: daemonAuthHeaders(),
      body: form
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    const entry = attachLocalBundleToSource(sourceObj.id, data);
    if (!entry) throw new Error('Could not attach local bundle to this source.');
    if (data.inspected && Array.isArray(data.patches) && data.patches.length > 0) {
      if (statusEl) statusEl.textContent = `Loaded ${entry.name} · ${data.patches.length} patches ready (SHA-256 verified).`;
      if (inspectBtn) inspectBtn.classList.add('hidden');
    } else {
      if (statusEl) statusEl.textContent = data.message || `Saved ${entry.name}. Tap "Load patch list" to inspect patches.`;
      if (inspectBtn) {
        inspectBtn.dataset.sourceId = sourceObj.id;
        inspectBtn.dataset.bundleId = entry.id;
        inspectBtn.dataset.bundleUrl = entry.bundleUrl;
        inspectBtn.classList.remove('hidden');
      }
    }
    if (typeof onAttached === 'function') await onAttached(entry, data);
    if (typeof showRvxToast === 'function') showRvxToast(`Loaded into ${sourceObj.name || sourceObj.id}: ${entry.name}`);
    return entry;
  } catch (err) {
    if (statusEl) statusEl.textContent = err.message || 'Failed to import local bundle.';
    if (typeof showRvxToast === 'function') showRvxToast(err.message || 'Failed to import local bundle.');
    return null;
  } finally {
    if (buttonLabelEl) buttonLabelEl.textContent = origLabel || 'Load local bundle (.mpp / .reseam)';
  }
}

async function handleLocalBundleImport(file, { displayName = '', statusEl = null, buttonLabelEl = null, inspectBtn = null, onImported = null } = {}) {
  const origLabel = buttonLabelEl ? buttonLabelEl.textContent : '';
  const name = String(file?.name || '').toLowerCase();
  if (!name.endsWith('.mpp') && !name.endsWith('.reseam')) {
    if (statusEl) statusEl.textContent = 'Unsupported file. Select a .mpp or .reseam patch bundle.';
    return null;
  }
  if (!STATE.daemonOnline) {
    if (statusEl) statusEl.textContent = 'Start RVext Patcher on your Android device (local daemon offline) to import local bundles.';
    return null;
  }
  try {
    if (buttonLabelEl) buttonLabelEl.textContent = 'Importing bundle…';
    if (statusEl) statusEl.textContent = `Validating ${file.name}…`;
    if (inspectBtn) inspectBtn.classList.add('hidden');
    const form = new FormData();
    form.append('file', file, file.name);
    if (displayName) form.append('name', displayName);
    const res = await fetch(`${STATE.daemonUrl}/api/v1/sources/import-bundle`, {
      method: 'POST',
      headers: daemonAuthHeaders(),
      body: form
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    const added = addLocalBundleSource(data);
    if (!added) throw new Error('Could not register imported bundle.');
    if (data.inspected && Array.isArray(data.patches) && data.patches.length > 0) {
      if (statusEl) statusEl.textContent = `Imported ${added.name} · ${data.patches.length} patches loaded (SHA-256 verified).`;
      if (inspectBtn) inspectBtn.classList.add('hidden');
    } else {
      if (statusEl) statusEl.textContent = data.message || `Saved ${added.name}. Tap "Load patch list" to inspect patches.`;
      if (inspectBtn) {
        inspectBtn.dataset.sourceId = added.id;
        inspectBtn.classList.remove('hidden');
      }
    }
    if (typeof onImported === 'function') await onImported(added, data);
    if (typeof showRvxToast === 'function') showRvxToast(`Local bundle imported: ${added.name}`);
    return added;
  } catch (err) {
    if (statusEl) statusEl.textContent = err.message || 'Failed to import local bundle.';
    if (typeof showRvxToast === 'function') showRvxToast(err.message || 'Failed to import local bundle.');
    return null;
  } finally {
    if (buttonLabelEl) buttonLabelEl.textContent = origLabel || 'Pick local bundle (.mpp / .reseam)';
  }
}

/* ==========================================================================
   STEP 3: TARGET APP VERSION SELECTION
   ========================================================================== */
