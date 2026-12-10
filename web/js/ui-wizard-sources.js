let wizardSourcePickerFilter = 'compatible';
let wizardSourceReleaseFilter = 'all';
let wizardSourcePickerSort = 'latest';
let wizardSourcePickerSearch = '';
let wizardSourcePendingSelection = null;
let wizardSourcePickerPreserveNextOpen = false;
let wizardSourcePickerScrollTop = 0;
let wizardSourcePickerEventsBound = false;

function renderWizardSourceStep() {
  const targetPkg = STATE.currentApp?.packageName || '';
  const targetAppName = STATE.currentApp?.name || 'Belum dipilih';
  const appLabel = document.getElementById('step2TargetAppName');
  if (appLabel) appLabel.textContent = targetAppName;

  renderWizardActiveSource();
  renderWizardSourcePickerList();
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
    if (name) name.textContent = 'Pilih sumber';
    if (repo) repo.textContent = 'Belum ada sumber yang dipilih';
    if (status) status.textContent = '';
    const compatibleCount = STATE.sources.filter(source => isSourceCompatibleWithApp(source.id, targetPkg)).length;
    if (pickerSub) pickerSub.textContent = `${compatibleCount} sumber kompatibel • ${targetPkg}`;
    updateWizardNavigationState();
    return;
  }

  const displayName = activeSrc.name || getSourceDisplayName(activeSrc.id);
  const repoText = activeSrc.repository || (activeSrc.manifestUrl ? 'Manifest URL' : `${activeSrc.id}/patches`);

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
  const statusText = isUsable ? 'Kompatibel'
    : manifestCompatible && activeSrc.bundleStatus === 'unverified' ? 'Cocok · rilis belum terverifikasi'
      : manifestCompatible && activeSrc.bundleStatus === 'missing' ? 'Cocok · bundle tidak ada'
    : activeSrc.bundleStatus === 'unsupported' ? 'Format patch tidak didukung'
      : activeSrc.bundleStatus === 'unverified' ? 'Rilis belum dapat diverifikasi'
        : activeSrc.bundleStatus === 'missing' ? 'Bundle patch tidak tersedia'
        : verified ? 'Tidak kompatibel' : sourceStatus === 'error' ? 'Manifest gagal dimuat' : 'Tidak terverifikasi';
  if (status) status.textContent = `${statusText}${activeSrc.isPreinstalled === false ? ' · Kustom' : ''}`;
  const compatibleCount = STATE.sources.filter(source => isSourceCompatibleWithApp(source.id, targetPkg)).length;
  if (pickerSub) pickerSub.textContent = `${STATE.currentApp?.name || targetPkg} · ${compatibleCount} sumber kompatibel`;
  const nextButton = document.getElementById('btnWizStep2Next');
  if (nextButton) {
    const canContinue = isUsable && Boolean(STATE.patchTag) && !STATE.channelLoading;
    nextButton.disabled = !canContinue;
    nextButton.title = canContinue ? '' : STATE.channelLoading
      ? 'Sedang memverifikasi metadata sumber terpilih'
      : 'Pilih sumber kompatibel dan saluran rilis terlebih dahulu';
  }
}

function renderWizardSourcePickerList() {
  const container = document.getElementById('wizardSourcesGrid');
  if (!container) return;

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

  matchingSources.sort((a, b) => {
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
    return (a.name || a.id).localeCompare(b.name || b.id, 'id', { sensitivity: 'base' });
  });

  container.innerHTML = '';
  if (matchingSources.length === 0) {
    const emptyMessage = wizardSourceReleaseFilter === 'stable'
      ? 'Tidak ada sumber dengan rilis stabil yang terdata.'
      : wizardSourceReleaseFilter === 'dev'
        ? 'Tidak ada sumber dengan rilis dev atau pra-rilis yang terdata.'
        : wizardSourcePickerFilter === 'compatible'
          ? 'Tidak ada sumber yang terverifikasi kompatibel untuk aplikasi ini.'
          : 'Tidak ada sumber yang cocok dengan pencarian.';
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
    const displayName = src.name || getSourceDisplayName(src.id);
    const repoText = src.repository || src.manifestUrl || '';
    const sourcePatches = filterPatchesForApp(STATE.sourceManifestCache[src.id] || [], targetPkg);
    const descriptions = { 'anddea/revanced-patches': 'Patch YouTube dan YouTube Music dengan pengaturan RVX.', 'MorpheApp/morphe-patches': 'Paket patch dari tim Morphe.' };
    const sourceDescription = descriptions[src.repository] || String(src.description || '').replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF\uFE0F]/gu, '').trim() || (sourcePatches.length ? `${sourcePatches.length} patch untuk ${STATE.currentApp?.name || 'aplikasi ini'}` : 'Daftar fitur mengikuti metadata sumber');
    const showCompatibilityTag = !isCompatible;
    const compatibilityLabel = isCompatible
      ? 'Kompatibel'
      : manifestCompatible && src.bundleStatus === 'unverified' ? 'Cocok · rilis belum terverifikasi'
        : manifestCompatible && src.bundleStatus === 'missing' ? 'Cocok · bundle tidak ada'
        : src.bundleStatus === 'unsupported' ? 'Format tidak didukung'
        : src.bundleStatus === 'unverified' ? 'Rilis belum terverifikasi'
        : src.bundleStatus === 'missing' ? 'Bundle tidak tersedia'
          : isVerified ? 'Tidak kompatibel' : verification === 'error' ? 'Manifest gagal dimuat' : 'Memeriksa…';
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
    choose.setAttribute('aria-label', `${displayName}, ${compatibilityLabel.toLowerCase()} dengan aplikasi ini`);
    if (verification === 'error') choose.title = STATE.sourceManifestStatus[src.id]?.error || 'Manifest sumber tidak dapat dimuat';
    choose.innerHTML = `
      <span class="source-item-radio" aria-hidden="true">${isActive ? '<span class="source-radio-dot"></span>' : ''}</span>
      <span class="source-item-main">
        <span class="source-item-title-row">
          <span class="source-item-name">${escapeHtml(displayName)}</span>
          ${showCompatibilityTag ? `<span class="source-item-tag ${isCompatible ? 'tag-rec' : manifestCompatible ? 'tag-unverified' : isVerified ? 'tag-incompatible' : 'tag-unverified'}">${compatibilityLabel}</span>` : ''}
          ${isCustom ? '<span class="source-item-tag tag-custom">Kustom</span>' : ''}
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
    infoButton.title = `Lihat informasi dan daftar patch ${displayName}`;
    infoButton.setAttribute('aria-label', `Informasi lengkap sumber ${displayName}`);
    infoButton.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>';
    infoButton.addEventListener('click', () => openWizardSourceDetails(src, infoButton));
    item.appendChild(infoButton);

    if (isCustom) {
      const deleteButton = document.createElement('button');
      deleteButton.type = 'button';
      deleteButton.className = 'btn-delete-custom-src';
      deleteButton.title = `Hapus sumber ${displayName}`;
      deleteButton.setAttribute('aria-label', `Hapus sumber ${displayName}`);
      deleteButton.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>';
      deleteButton.addEventListener('click', async () => {
        if (deleteButton.dataset.confirmDelete !== 'true') {
          deleteButton.dataset.confirmDelete = 'true';
          deleteButton.classList.add('is-confirming');
          deleteButton.title = `Ketuk lagi untuk menghapus ${displayName}`;
          deleteButton.setAttribute('aria-label', `Konfirmasi hapus sumber ${displayName}`);
          setText('wizardSourcePendingStatus', `Ketuk ikon hapus sekali lagi untuk menghapus "${displayName}".`);
          clearTimeout(Number(deleteButton.dataset.confirmTimer || 0));
          deleteButton.dataset.confirmTimer = String(setTimeout(() => {
            delete deleteButton.dataset.confirmDelete;
            deleteButton.classList.remove('is-confirming');
            deleteButton.title = `Hapus sumber ${displayName}`;
            deleteButton.setAttribute('aria-label', `Hapus sumber ${displayName}`);
          }, 4000));
          return;
        }
        clearTimeout(Number(deleteButton.dataset.confirmTimer || 0));
        deleteCustomSource(src.id);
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
    if (status) status.textContent = 'Belum dipilih';
    if (confirm) {
      confirm.disabled = true;
      const label = confirm.querySelector('span');
      if (label) label.textContent = 'Lanjut ke rilis';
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
  if (status) status.textContent = 'Sumber dipilih';
  if (confirm) confirm.disabled = source.bundleStatus !== 'ready' || !isSourceCompatibleWithApp(source.id, STATE.currentApp?.packageName || '');
}

function resetWizardSourcePickerView() {
  document.querySelector('.wizard-picker-card')?.classList.remove('is-adding-source');
  document.getElementById('wizardSourceConfirmRow')?.classList.remove('hidden');
  const drawer = document.getElementById('wizAddSourceDrawer');
  drawer?.classList.add('hidden');
  const title = document.getElementById('modalWizardSourceTitle');
  const subtitle = document.getElementById('modalWizardSourceSub');
  if (title) title.textContent = `Sumber · ${STATE.currentApp?.name || 'Aplikasi'}`;
  const status = document.getElementById('wizardAddSourceStatus');
  if (status) status.textContent = '';
}

function bindWizardSourceToolbar() {
  const drawer = document.getElementById('wizAddSourceDrawer');
  const btnClose = document.getElementById('btnWizCloseAddSource');
  const btnCancel = document.getElementById('btnWizCancelAddSource');
  const btnSave = document.getElementById('btnWizSaveCustomSource');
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
      if (confirmLabel) confirmLabel.textContent = 'Lanjut ke rilis';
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
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        if (!document.getElementById('modalWizardSourceDetails')?.classList.contains('hidden')) {
          closeDetails();
        } else if (document.querySelector('.wizard-picker-card')?.classList.contains('is-adding-source')) {
          document.getElementById('btnWizCancelAddSource')?.click();
        } else if (!document.getElementById('modalWizardSourcePicker')?.classList.contains('hidden')) {
          closePicker();
        }
      }
    });
  }

  if (fab && drawer) fab.onclick = () => enterAddSourceMode();
  const enterAddSourceMode = () => {
    document.querySelector('.wizard-picker-card')?.classList.add('is-adding-source');
    drawer?.classList.remove('hidden');
    const title = document.getElementById('modalWizardSourceTitle');
    const subtitle = document.getElementById('modalWizardSourceSub');
    if (title) title.textContent = 'Tambah sumber';
    if (subtitle) subtitle.textContent = 'Isi repositori patch yang ingin ditambahkan.';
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
        if (status) status.textContent = 'Masukkan repositori GitHub atau URL manifest terlebih dahulu.';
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
        if (status) status.textContent = 'Gunakan format owner/repo atau URL HTTP(S) menuju manifest .json.';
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
        if (saveLabel) saveLabel.textContent = 'Memeriksa sumber…';
        if (status) status.textContent = 'Sumber disimpan. Memeriksa daftar patch dan bundle…';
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
          ? `Sumber ditambahkan · ${added.name}. Konfirmasi untuk menggunakannya.`
          : `Sumber disimpan, tetapi metadata patch belum dapat diverifikasi · ${added.name}.`;
        btnSave.disabled = false;
        if (saveLabel) saveLabel.textContent = 'Tambahkan sumber';
      }
    };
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
        confirmSelection.querySelector('span').textContent = 'Memeriksa sumber…';
        if (pendingStatus) pendingStatus.textContent = 'Memeriksa rilis sumber yang dipilih…';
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
        if (confirmLabel) confirmLabel.textContent = 'Lanjut ke rilis';
        requestAnimationFrame(() => openPatchTagPickerModal());
      } else {
        if (previousSourceId && previousSourceId !== sourceId) await selectPatchSource(previousSourceId, { awaitFullReleases: false, skipSourceListRender: true });
        confirmSelection.querySelector('span').textContent = 'Lanjut ke rilis';
        if (pendingStatus) pendingStatus.textContent = 'Sumber belum siap digunakan. Periksa rilis dan bundle patch, lalu coba lagi.';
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
    btnConfirmReset.onclick = () => {
      pickerCard?.classList.remove('is-resetting');
      resetSourcesToDefault();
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
      if (resetStatus) resetStatus.textContent = 'Sumber bawaan dipulihkan. Pilih ulang sumber untuk melanjutkan.';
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
    ? 'Pilih sumber terlebih dahulu'
    : !currentTag
      ? 'Pilih saluran rilis'
      : `Rilis · ${selectedTag}`;
  if (subtitle) {
    const activeEngine = typeof getReleaseEngineFormat === 'function' ? getReleaseEngineFormat(null, selectedRelease) : 'morphe';
    subtitle.textContent = !hasSource
      ? 'Saluran tersedia setelah sumber dipilih'
      : !currentTag
        ? 'Belum ada saluran yang dipilih'
        : `${selectedRelease?.prerelease ? 'Pra-rilis' : 'Stabil'} · ${activeEngine === 'reseam' ? 'Reseam' : 'Morphe'}${selectedDate ? ` · ${selectedDate}` : ''}`;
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
      ? 'Memeriksa metadata rilis…'
      : hasVerifiedMetadata ? 'Metadata rilis siap' : 'Metadata rilis belum tersedia';
    if (loadDetail) loadDetail.textContent = STATE.channelLoading
      ? 'Hanya data kompatibilitas kecil. Bundle patch belum diunduh.'
      : hasVerifiedMetadata
        ? `${STATE.patches.length} patch terverifikasi · bundle belum diunduh`
        : metadataError || 'Tidak ada bundle yang diunduh. Pilih ulang rilis atau coba lagi.';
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
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !modal.classList.contains('hidden')) returnToSource();
    });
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
      const isCached = typeof hasCachedSourceManifest === 'function' && hasCachedSourceManifest(activeSrc, tag);
      if (isCached) {
        await syncReleaseChannelSelection(tag, release ? Boolean(release.prerelease) : null);
      } else {
        syncReleaseChannelSelection(tag, release ? Boolean(release.prerelease) : null);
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
    const tagName = (rel.tag_name || rel.name || '').toLowerCase();
    const isPre = !!rel.prerelease;

    if (tagPickerFilter === 'stable' && isPre) return false;
    if (tagPickerFilter === 'pre' && !isPre) return false;
    if (tagPickerSearch && !tagName.includes(tagPickerSearch)) return false;
    return true;
  });

  const activeSrc = (STATE.sources || []).find(s => s.id === STATE.currentSource);
  listContainer.innerHTML = '';
  if (filtered.length === 0) {
    if (typeof renderEmptyReleasePickerState === 'function') renderEmptyReleasePickerState(listContainer, activeSrc, releases.length);
    else listContainer.innerHTML = '<div class="tag-picker-item" style="justify-content:center;color:#94A3B8;padding:24px 12px;"><span class="morphe-muted-hint">Tidak ada rilis yang cocok dengan filter atau pencarian.</span></div>';
    return;
  }

  filtered.forEach(rel => {
    const tagName = rel.tag_name || rel.name;
    const isPre = !!rel.prerelease;
    const isSelected = tagPickerPendingTag === tagName;
    const isLatestRelease = Boolean(newestTag && tagName === newestTag);
    const dateStr = rel.published_at ? formatCompactReleaseDate(rel.published_at) : '';
    const releaseEngine = typeof getReleaseEngineFormat === 'function' ? getReleaseEngineFormat(null, rel) : 'morphe';

    const row = document.createElement('div');
    row.className = `tag-picker-item ${isSelected ? 'active' : ''}`;
    row.dataset.tagName = tagName;
    row.setAttribute('role', 'radio');
    row.setAttribute('aria-checked', isSelected ? 'true' : 'false');
    row.tabIndex = 0;

    const statusBadge = tagName === stableTag && isLatestRelease
      ? '<span class="tag-simple-badge badge-latest">Terbaru</span>'
      : tagName === stableTag
        ? '<span class="tag-simple-badge badge-stable">Stabil terbaru</span>'
        : isLatestRelease
          ? '<span class="tag-simple-badge badge-latest">Terbaru</span>'
          : `<span class="tag-simple-badge ${isPre ? 'badge-pre' : 'badge-stable'}">${isPre ? 'Pra-rilis' : 'Stabil'}</span>`;

    row.innerHTML = `
      <div class="tag-item-radio">
        ${isSelected ? '<span class="source-radio-dot"></span>' : ''}
      </div>
      <div class="tag-item-info">
        <div class="tag-item-name-row">
          <span class="tag-item-name">${escapeHtml(tagName)}</span>
          <span class="tag-simple-badge ${releaseEngine === 'reseam' ? 'badge-latest' : 'badge-stable'}">${releaseEngine === 'reseam' ? 'Reseam' : 'Morphe'}</span>
          ${statusBadge}
        </div>
        ${dateStr ? `<span class="tag-item-date">${escapeHtml(dateStr)}</span>` : ''}
      </div>
      <button type="button" class="btn-tag-changelog" title="Catatan rilis untuk ${escapeHtml(tagName)}">
        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
        <span>Catatan</span>
      </button>
    `;

    row.addEventListener('keydown', event => {
      if (event.target !== row || !['Enter', ' '].includes(event.key)) return;
      event.preventDefault();
      row.click();
    });
    row.addEventListener('click', (e) => {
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
  if (titleEl) titleEl.textContent = `Rilis · ${sourceName}`;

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
  if (typeof prefetchSourceManifest === 'function' && (tagPickerPendingTag || newestTag)) {
    prefetchSourceManifest(activeSrc, tagPickerPendingTag || newestTag);
  }

  // Show cached releases immediately, then upgrade/sync in background without disrupting selection or scroll.
  const needsUpgrade = activeSrc.releaseStatus === 'catalog' || activeSrc.releaseStatus === 'summary';
  const stale = Date.now() - (activeSrc.releaseMeta?.checkedAt || 0) > 120000;
  const shouldRefreshTags = Boolean(activeSrc?.repository)
    && STATE.activeScreen !== 'progress'
    && (needsUpgrade || stale);
  if (shouldRefreshTags) {
    if (subEl) subEl.textContent = needsUpgrade ? `Memuat riwayat rilis ${sourceName}…` : `Memeriksa pembaruan ${sourceName}…`;
    loadSourceReleaseList(activeSrc, false).then(fullReleases => {
      if (STATE.currentSource !== activeSrc.id || STATE.wizardStep !== 2 || modal?.classList.contains('hidden')) return;
      const bundleReleases = fullReleases.filter(release => sourceReleaseBundleAsset(activeSrc, release));
      if (bundleReleases.length > 0) STATE.patchReleases = bundleReleases;
      if (subEl) {
        subEl.textContent = activeSrc.releaseMeta?.status === 'rate-limited'
          ? `${sourceName} · Cache dipakai (limit API sementara)`
          : sourceName;
      }
      renderFilteredTagsList();
      const topTag = (STATE.patchReleases || []).find(rel => !rel.draft)?.tag_name || '';
      if (typeof prefetchSourceManifest === 'function' && (tagPickerPendingTag || topTag)) {
        prefetchSourceManifest(activeSrc, tagPickerPendingTag || topTag);
      }
    });
  }
}

function formatCompactReleaseDate(isoStr) {
  const date = new Date(isoStr);
  if (!isoStr || Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

/* ==========================================================================
   STEP 3: TARGET APP VERSION SELECTION
   ========================================================================== */
