/* Dedicated storage and review steps. Resource downloads start only on consent. */
let wizardReviewRequest = 0;
let wizardStorageRequest = 0;
let nativeFolderRequest = null;
const wizardFolderHandles = new Map();

function invalidateWizardReview() {
  wizardReviewRequest++;
  STATE.pendingDownloadPlan = null;
  STATE.pendingLocalPatchPayload = null;
  STATE.wizardReviewKey = '';
  STATE.wizardReviewLoading = false;
  STATE.wizardReviewError = '';
  const check = document.getElementById('checkUnknownSizeConsent');
  if (check) check.checked = false;
}

function defaultWizardFolder(kind) {
  const path = `/storage/emulated/0/Rvext/${kind === 'workspace' ? 'Workspace' : 'Output'}`;
  return { type: 'path', path, label: path, default: true };
}

function setWizardStorageFolder(kind, folder) {
  if (!['workspace', 'output'].includes(kind) || STATE.wizardStorageBusy) return;
  wizardStorageRequest++;
  STATE.wizardStorageDraft ||= {};
  STATE.wizardStorageDraft[kind] = folder;
  STATE.wizardStorageValidated = false;
  invalidateWizardReview();
  RVX_STORAGE.local.setItem('rvx_wizard_folders', JSON.stringify(STATE.wizardStorageDraft));
  renderWizardStorageChoices();
}

function renderWizardStorageChoices() {
  let allDefault = true;
  for (const kind of ['workspace', 'output']) {
    const cap = kind === 'workspace' ? 'Workspace' : 'Output';
    const folder = STATE.wizardStorageDraft?.[kind];
    const defPath = defaultWizardFolder(kind).path;
    const isDefault = Boolean(folder && folder.path === defPath);
    if (!isDefault) allDefault = false;
    const pathEl = document.getElementById(`wizard${cap}Path`);
    const stateEl = document.getElementById(`wizard${cap}State`);
    setText(`wizard${cap}Path`, folder?.path || folder?.label || 'No folder selected');
    pathEl?.classList?.toggle('is-empty', !folder);
    const stateText = !folder ? 'Not selected' : STATE.wizardStorageValidated ? 'Verified' : 'Selected';
    setText(`wizard${cap}State`, stateText);
    stateEl?.setAttribute?.('data-state', !folder ? 'empty' : STATE.wizardStorageValidated ? 'verified' : 'selected');
    const defBtn = typeof document.querySelector === 'function' ? document.querySelector(`[data-default-folder="${kind}"]`) : null;
    defBtn?.classList?.toggle('hidden', isDefault);
    const manual = document.getElementById(`wizard${cap}Manual`);
    if (manual) manual.value = folder?.path || '';
  }
  const shortcut = document.getElementById('btnWizardDefaultFolders');
  shortcut?.classList?.toggle('is-active', allDefault);
  setText('wizardDefaultFoldersBadge', allDefault ? '✓ Active' : 'Recommended');
  document.querySelectorAll('#wizardStep7 button').forEach(button => { button.disabled = STATE.wizardStorageBusy; });
  document.getElementById('wizardStorageManual')?.classList.toggle('hidden', Boolean(window.RVXNativeBridge?.pickStorageDirectory));
  updateWizardNavigationState();
  if (STATE.wizardStorageBusy) document.getElementById('btnWizStep7Next').disabled = true;
}

async function renderWizardStorageStep() {
  if (!STATE.wizardStorageDraft) {
    try { STATE.wizardStorageDraft = JSON.parse(RVX_STORAGE.local.getItem('rvx_wizard_folders') || 'null'); } catch (_) {}
  }
  renderWizardStorageChoices();
  document.getElementById('wizardStorageBanner')?.classList.remove('is-error');
  setText('wizardStorageStatus', 'Select two folders, or use the default folder shortcut. Access is checked when you continue.');
  if (!STATE.daemonOnline || STATE.wizardStorageDraft) return;
  const request = ++wizardStorageRequest;
  try {
    const response = await fetch(`${STATE.daemonUrl}/api/v1/storage/locations`, { headers: daemonAuthHeaders() });
    const data = await response.json();
    if (request !== wizardStorageRequest || !response.ok || !data.selection) return;
    STATE.storageSelection = data.selection;
    const workspace = data.selection.workspacePath || data.selection.storagePath;
    const output = data.selection.outputPath || data.selection.storagePath;
    if (workspace && output) {
      STATE.wizardStorageDraft = {
        workspace: { type: 'path', path: workspace, label: workspace },
        output: { type: 'path', path: output, label: output }
      };
      // Revalidate explicitly; a saved path is not proof of current permission.
      STATE.wizardStorageValidated = false;
      renderWizardStorageChoices();
    }
  } catch (_) { /* Folder selection remains usable without a saved selection. */ }
}

async function pickWizardFolder(kind) {
  if (STATE.wizardStorageBusy || nativeFolderRequest) return;
  if (window.RVXNativeBridge?.pickStorageDirectory) {
    nativeFolderRequest = { id: `${Date.now()}-${kind}`, kind };
    try { window.RVXNativeBridge.pickStorageDirectory(kind, nativeFolderRequest.id); }
    catch (error) { nativeFolderRequest = null; setText('wizardStorageStatus', error.message); }
    return;
  }
  if (typeof window.showDirectoryPicker === 'function' && STATE.engineMode !== 'local') {
    try {
      const handle = await window.showDirectoryPicker({ id: `rvx-${kind}`, mode: 'readwrite' });
      wizardFolderHandles.set(kind, handle);
      await RVX_ARTIFACT_STORE.settings.put(`directory-${kind}`, handle).catch(() => {});
      setWizardStorageFolder(kind, { type: 'browser', label: handle.name });
      setText('wizardStorageStatus', 'Folder selected via device picker. The browser stores access as a handle rather than a file path.');
    } catch (error) {
      if (error.name !== 'AbortError') setText('wizardStorageStatus', `Folder not selected: ${error.message}`);
    }
    return;
  }
  if (STATE.daemonOnline) { await openStorageBrowser(kind); return; }
  setText('wizardStorageStatus', 'Folder picker is unavailable in this browser. Use the Android app or keep default folders for your configuration.');
}

window.rvxResetPendingFolderRequest = function rvxResetPendingFolderRequest() {
  nativeFolderRequest = null;
};

window.rvxStorageDirectoryResult = function rvxStorageDirectoryResult(result) {
  if (!nativeFolderRequest || result.requestId !== nativeFolderRequest.id) return;
  const { kind } = nativeFolderRequest;
  nativeFolderRequest = null;
  if (result.cancelled) return;
  if (result.error || !result.path) {
    setText('wizardStorageStatus', result.error || 'Choose a folder on device storage, not a cloud provider.');
    return;
  }
  setWizardStorageFolder(kind, { type: 'path', path: result.path, label: result.path, uri: result.uri });
  setText('wizardStorageStatus', 'Folder selected. Build engine write access will be checked before continuing.');
};

window.rvxStoragePermissionUpdated = async function rvxStoragePermissionUpdated(granted) {
  if (!granted) return;
  document.getElementById('btnWizardStoragePermission')?.classList.add('hidden');
  document.getElementById('wizardStorageBanner')?.classList.remove('is-error');
  setText('wizardStorageStatus', 'File access permission granted. Checking storage location…');
  if (typeof showRvxToast === 'function') showRvxToast('File access permission granted.');
  if (window.RVX_RUNTIME?.allowsNativeBridge && typeof checkDaemonStatus === 'function') {
    await checkDaemonStatus();
  }
  if (STATE.wizardStep === 7 && STATE.wizardStorageDraft?.workspace && STATE.wizardStorageDraft?.output && !STATE.wizardStorageBusy) {
    validateWizardStorageAndContinue();
  }
};

async function validateWizardStorageAndContinue() {
  const draft = STATE.wizardStorageDraft;
  if (STATE.wizardStorageBusy || !draft?.workspace || !draft?.output) return;
  STATE.wizardStorageBusy = true;
  const key = JSON.stringify(draft);
  renderWizardStorageChoices();
  document.getElementById('btnWizardStoragePermission')?.classList.add('hidden');
  document.getElementById('wizardStorageBanner')?.classList.remove('is-error');
  setText('wizardStorageStatus', 'Checking storage location…');
  try {
    if ((!STATE.daemonOnline || STATE.engineMode !== 'local') && window.RVX_RUNTIME?.allowsNativeBridge && typeof checkDaemonStatus === 'function') {
      await checkDaemonStatus();
    }
    if (STATE.daemonOnline && STATE.engineMode === 'local') {
      if (!draft.workspace.path || !draft.output.path) throw new Error('The native engine requires folders on the device running the helper. Re-select via the app or helper WebUI.');
      const putSelection = () => fetch(`${STATE.daemonUrl}/api/v1/storage/selection`, {
        method: 'PUT', headers: daemonAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ workspaceId: 'custom-workspace', outputId: 'custom-output', workspacePath: draft.workspace.path, outputPath: draft.output.path })
      });
      let response;
      try {
        response = await putSelection();
      } catch (_) {
        await new Promise(resolve => setTimeout(resolve, 700));
        response = await putSelection();
      }
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
      if (JSON.stringify(STATE.wizardStorageDraft) !== key) return;
      STATE.storageSelection = data.selection;
      STATE.wizardStorageValidated = true;
    } else {
      // Browsers cannot validate Android paths. Keep these as configuration only.
      STATE.wizardStorageValidated = false;
      for (const kind of ['workspace', 'output']) {
        if (draft[kind].type !== 'browser') continue;
        let handle = wizardFolderHandles.get(kind);
        if (!handle) handle = (await RVX_ARTIFACT_STORE.settings.get(`directory-${kind}`))?.value;
        if (!handle || await handle.requestPermission({ mode: 'readwrite' }) !== 'granted') throw new Error(`Re-select the ${kind === 'workspace' ? 'Workspace' : 'Output'} folder to grant access.`);
        wizardFolderHandles.set(kind, handle);
      }
    }
    RVX_STORAGE.local.setItem('rvx_wizard_folders', JSON.stringify(draft));
    goToWizardStep(8);
  } catch (error) {
    document.getElementById('wizardStorageBanner')?.classList.add('is-error');
    setText('wizardStorageStatus', `Location not ready: ${error.message}`);
    if (window.RVXNativeBridge?.requestStoragePermission) document.getElementById('btnWizardStoragePermission')?.classList.remove('hidden');
  } finally {
    STATE.wizardStorageBusy = false;
    renderWizardStorageChoices();
  }
}

function wizardReviewIdentity() { return RVX_UI.buildKey(STATE); }

function isWizardReviewReady() {
  const plan = STATE.pendingDownloadPlan;
  return STATE.wizardReviewKey === wizardReviewIdentity() && !STATE.wizardReviewLoading
    && (STATE.engineMode !== 'local' || STATE.wizardStorageValidated)
    && (!plan?.expiresAt || plan.expiresAt * 1000 > Date.now())
    && RVX_UI.canStartDownload(plan, { acceptedUnknown: Boolean(document.getElementById('checkUnknownSizeConsent')?.checked), browser: STATE.engineMode === 'browser', hasApk: Boolean(STATE.selectedApkFile) });
}

function getWizardReviewHint() {
  if (STATE.wizardReviewLoading) return 'Checking resources and cache. No downloads started yet.';
  if (STATE.wizardReviewError) return STATE.wizardReviewError;
  if (!STATE.wizardStorageDraft?.workspace || !STATE.wizardStorageDraft?.output) return 'Select Workspace and Output folders in the storage location step.';
  if (STATE.engineMode === 'local' && !STATE.wizardStorageValidated) return 'Check folder access in the storage location step.';
  if (STATE.pendingDownloadPlan?.expiresAt * 1000 <= Date.now()) return 'Resource check expired. Tap “Re-check”.';
  if (Number(STATE.pendingDownloadPlan?.unknownSizeCount) > 0 && !document.getElementById('checkUnknownSizeConsent')?.checked) return 'Review and agree to the unknown file size notice.';
  if (STATE.stockApkMode === 'custom' && STATE.pendingDownloadPlan?.apkSource !== 'custom') return 'Choose a clean custom stock APK file to continue.';
  if (STATE.engineMode === 'browser' && !STATE.selectedApkFile) return 'Select a stock APK matching the configured version.';
  return 'Review resources before starting the process.';
}

function renderWizardReviewCompatAlert() {
  const box = document.getElementById('reviewCompatAlert');
  if (!box) return;
  const gmsPatch = (STATE.patches || []).find(p => RVX_UI.isGms(p.name));
  const hasSelectedGms = Boolean(gmsPatch && STATE.selectedPatches?.has(gmsPatch.name));
  const isYoutube = STATE.currentApp?.packageName === 'com.google.android.youtube';

  if (STATE.targetMode === 'root' && hasSelectedGms) {
    box.className = 'review-compat-alert is-danger';
    box.innerHTML = `
      <div class="review-compat-copy">
        <strong>Root Mode Conflict · GmsCore Patch Enabled</strong>
        <p>You selected <b>Root</b> installation, but the <b>${escapeHtml(gmsPatch.name)}</b> patch is also enabled. This may cause mount failures or crashes.</p>
      </div>
      <button type="button" class="storage-card-btn is-primary" id="btnReviewFixRootGms">Disable GmsCore automatically</button>
    `;
    box.querySelector('#btnReviewFixRootGms')?.addEventListener('click', () => {
      STATE.selectedPatches.delete(gmsPatch.name);
      if (typeof savePatchSelectionDraft === 'function') savePatchSelectionDraft();
      if (typeof renderWizardBuildStep === 'function') renderWizardBuildStep();
      prepareWizardReview();
      if (typeof showRvxToast === 'function') showRvxToast('GmsCore patch disabled for Root mode.');
    });
    return;
  }

  if (STATE.targetMode === 'non-root' && gmsPatch && !hasSelectedGms) {
    box.className = 'review-compat-alert is-danger';
    box.innerHTML = `
      <div class="review-compat-copy">
        <strong>Non-root Mode · GmsCore Patch Disabled</strong>
        <p>Without <b>${escapeHtml(gmsPatch.name)}</b>, Non-root builds cannot sign in to a Google account.</p>
      </div>
      <button type="button" class="storage-card-btn is-primary" id="btnReviewEnableNonRootGms">Enable GmsCore</button>
    `;
    box.querySelector('#btnReviewEnableNonRootGms')?.addEventListener('click', () => {
      STATE.selectedPatches.add(gmsPatch.name);
      if (typeof savePatchSelectionDraft === 'function') savePatchSelectionDraft();
      if (typeof renderWizardBuildStep === 'function') renderWizardBuildStep();
      prepareWizardReview();
      if (typeof showRvxToast === 'function') showRvxToast('GmsCore patch enabled for Non-root mode.');
    });
    return;
  }

  if (STATE.targetMode === 'non-root' && isYoutube && hasSelectedGms && STATE.daemonStatus?.microg_installed === false) {
    box.className = 'review-compat-alert is-info';
    box.innerHTML = `
      <div class="review-compat-copy">
        <strong>GmsCore not installed on device</strong>
        <p>Non-root mode requires GmsCore installed separately for Google sign-in.</p>
      </div>
      <button type="button" class="storage-card-btn" id="btnReviewInstallGms">Install GmsCore</button>
    `;
    box.querySelector('#btnReviewInstallGms')?.addEventListener('click', () => {
      if (typeof openMicrogManagerModal === 'function') openMicrogManagerModal();
    });
    return;
  }

  box.className = 'review-compat-alert hidden';
  box.innerHTML = '';
}

function reviewDeviceDependencies() {
  const unsigned = STATE.morpheEngineOptions?.keystoreMode === 'unsigned';
  const items = [];
  if (unsigned) {
    items.push({ label: 'APK signing', state: 'not-needed', detail: 'Unsigned APK. Sign the output before installing manually.' });
  }
  if (STATE.targetMode === 'non-root' && STATE.patches.some(p => STATE.selectedPatches.has(p.name) && RVX_UI.isGms(p.name))) {
    items.push({ label: 'GmsCore on device', state: STATE.daemonStatus?.microg_installed === true ? 'ready' : 'device', detail: STATE.daemonStatus?.microg_installed === true ? 'Already installed on device.' : 'Required when using Non-root APK (install separately).' });
  }
  if (STATE.targetMode === 'root') {
    items.push({ label: 'Magisk / KernelSU / APatch', state: STATE.daemonStatus?.root_available === true ? 'ready' : 'device', detail: STATE.daemonStatus?.root_available === true ? 'Root access ready for direct mounting.' : 'Root access not detected; output can still be exported as a ZIP module.' });
  }
  return items;
}

function formatReviewDownloadSummary(plan) {
  if (!plan) return 'Sizes and cache are inspected via the on-device build engine.';
  const known = Number(plan.knownDownloadBytes || 0);
  const unknown = Number(plan.unknownSizeCount || 0);
  if (known === 0 && unknown === 0) return 'All files are already available in local cache.';
  if (known === 0 && unknown > 0) return `${unknown} ${unknown === 1 ? 'file' : 'files'} to download (size depends on origin server).`;
  if (known > 0 && unknown > 0) return `${formatDownloadBytes(known)} + ${unknown} ${unknown === 1 ? 'file' : 'files'} with dynamic size to download.`;
  return `Total download: ${formatDownloadBytes(known)}.`;
}

function getCleanInstalledStockPath(packageName, targetVersion) {
  if (!packageName || !targetVersion || !window.RVXNativeBridge?.getInstalledApkInfo) return null;
  try {
    const raw = window.RVXNativeBridge.getInstalledApkInfo(packageName);
    const info = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (
      info?.available === true
      && !info.split
      && info.versionName === targetVersion
      && typeof info.path === 'string'
      && info.path.startsWith('/')
    ) {
      return info.path;
    }
  } catch (_) {}
  return null;
}

function openExternalStockUrl(url) {
  if (typeof url !== 'string' || !/^https:\/\//i.test(url)) return;
  if (window.RVXNativeBridge?.openStockBrowser) {
    window.RVXNativeBridge.openStockBrowser(
      url,
      STATE.currentApp?.packageName || '',
      STATE.currentVersion || ''
    );
  } else if (window.RVXNativeBridge?.openBrowser) {
    window.RVXNativeBridge.openBrowser(url);
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

function applyImportedCustomStock(result, { fromShare = false } = {}) {
  if (!result || typeof result !== 'object') return;
  if (result.error) {
    if (typeof showRvxToast === 'function') showRvxToast(`${fromShare ? 'Shared' : 'Downloaded'} APK rejected: ${result.error}`);
    return;
  }
  if (!result.path || !result.packageName || !result.version) return;
  const displayName = result.displayName || String(result.path).split('/').pop() || 'stock.apk';
  const matchesCurrent = STATE.currentApp?.packageName === result.packageName && STATE.currentVersion === result.version;
  STATE.customStockApk = {
    path: result.path,
    name: displayName,
    packageName: result.packageName,
    version: result.version,
    size: Number(result.size || 0)
  };
  if (fromShare && !matchesCurrent) {
    if (typeof showRvxToast === 'function') {
      showRvxToast(`Shared clean APK saved (${result.packageName} v${result.version}). Select matching app & version to patch.`);
    }
    return;
  }
  if (STATE.buildSession?.status === 'running') {
    if (typeof showRvxToast === 'function') {
      showRvxToast(`Clean stock APK saved (${displayName}). Ready to use once the current build finishes.`);
    }
    return;
  }
  STATE.stockApkMode = 'custom';
  STATE.forceRedownloadStock = false;
  if (typeof invalidateWizardReview === 'function') invalidateWizardReview();
  if (typeof showRvxToast === 'function') showRvxToast(`Clean stock APK captured & verified: ${displayName}`);
  if (typeof switchScreen === 'function') switchScreen('wizard');
  if (typeof goToWizardStep === 'function') goToWizardStep(8);
  renderStockApkControl(null);
  prepareWizardReview();
}

window.rvxOnNativeStockImported = result => applyImportedCustomStock(result, { fromShare: false });
window.rvxOnNativeStockShared = result => applyImportedCustomStock(result, { fromShare: true });

function renderStockApkControl(plan) {
  const control = document.getElementById('stockApkSourceControl');
  if (!control) return;
  const visible = STATE.engineMode === 'local' && getBuildAvailability().ready;
  control.classList.toggle('hidden', !visible);
  if (!visible) return;

  const pkg = STATE.currentApp?.packageName || '';
  const ver = STATE.currentVersion || '';
  if (STATE.customStockApk && (STATE.customStockApk.packageName !== pkg || STATE.customStockApk.version !== ver)) {
    STATE.customStockApk = null;
  }
  const isCustom = STATE.stockApkMode === 'custom';
  const btnAuto = document.getElementById('btnStockModeAuto');
  const btnCustom = document.getElementById('btnStockModeCustom');
  btnAuto?.classList?.toggle?.('active', !isCustom);
  btnAuto?.setAttribute?.('aria-checked', String(!isCustom));
  btnCustom?.classList?.toggle?.('active', isCustom);
  btnCustom?.setAttribute?.('aria-checked', String(isCustom));

  const note = document.getElementById('stockApkSourceNote');
  const btnOpenManual = document.getElementById('btnReviewOpenManualStock');
  const btnRedownload = document.getElementById('btnRedownloadStockApk');
  const btnCancelRedownload = document.getElementById('btnCancelRedownloadStock');
  const btnPickCustom = document.getElementById('btnPickCustomStockApk');

  const abiList = Array.isArray(plan?.apkAbis) ? plan.apkAbis : [];
  const abiSummary = abiList.length === 0
    ? ''
    : plan?.apkIsUniversal
      ? ' · Universal (4 ABIs)'
      : ` · ⚠ ${abiList.join(', ')} only`;

  if (btnOpenManual) {
    btnOpenManual.classList.add('hidden');
    if (btnOpenManual.dataset) btnOpenManual.dataset.url = '';
  }

  if (isCustom) {
    btnRedownload?.classList.add('hidden');
    btnCancelRedownload?.classList.add('hidden');
    btnPickCustom?.classList.remove('hidden');
    if (STATE.customStockApk?.path) {
      const sz = Number(STATE.customStockApk.size || 0);
      const sizeText = sz > 0 ? ` · ${formatDownloadBytes(sz)}` : '';
      if (note) note.textContent = `Custom: ${STATE.customStockApk.name || STATE.customStockApk.path.split('/').pop()}${sizeText}${abiSummary}`;
      if (btnPickCustom) btnPickCustom.textContent = 'Change file';
    } else {
      if (note) note.textContent = 'Pick a clean, unmodified stock APK or bundle from your device.';
      if (btnPickCustom) btnPickCustom.textContent = 'Choose file';
    }
    return;
  }

  btnPickCustom?.classList.add('hidden');
  const forceRedownload = Boolean(STATE.forceRedownloadStock);
  const canRedownload = Boolean(plan?.apkCanRedownload);
  if (forceRedownload) {
    btnRedownload?.classList.add('hidden');
    btnCancelRedownload?.classList.remove('hidden');
    if (note) note.textContent = 'Fresh clean stock APK will be re-downloaded when patching starts.';
  } else if (plan?.apkSource === 'module-ori') {
    btnRedownload?.classList.remove('hidden');
    btnCancelRedownload?.classList.add('hidden');
    if (note) note.textContent = `Clean original backup found in root module (ori/)${abiSummary}.`;
  } else if (plan?.apkSource === 'installed') {
    btnRedownload?.classList.remove('hidden');
    btnCancelRedownload?.classList.add('hidden');
    if (note) note.textContent = `Clean installed app APK detected (no root or download needed)${abiSummary}.`;
  } else if (plan?.apkSource === 'imported') {
    btnRedownload?.classList.remove('hidden');
    btnCancelRedownload?.classList.add('hidden');
    if (note) note.textContent = `Verified imported stock APK ready in cache (no download needed)${abiSummary}.`;
  } else if (plan?.apkSource === 'cached' || canRedownload) {
    btnRedownload?.classList.remove('hidden');
    btnCancelRedownload?.classList.add('hidden');
    if (note) note.textContent = `Verified clean stock APK found in cache${abiSummary}.`;
  } else if (plan && !plan.apkCachedPath && plan.directDownloadAvailable === false && plan.manualDownloadUrl && /^https:\/\//i.test(plan.manualDownloadUrl)) {
    btnRedownload?.classList.add('hidden');
    btnCancelRedownload?.classList.add('hidden');
    if (btnOpenManual) {
      btnOpenManual.classList.remove('hidden');
      if (btnOpenManual.dataset) btnOpenManual.dataset.url = plan.manualDownloadUrl;
    }
    if (note) note.textContent = 'This version needs browser verification (or is older than APKPure mirrors). Tap Download in browser — captured APKs return here ready to patch.';
  } else {
    btnRedownload?.classList.add('hidden');
    btnCancelRedownload?.classList.add('hidden');
    if (note) note.textContent = 'Clean stock APK will be downloaded automatically.';
  }
}

async function handleCustomStockApkPicked(file, triggerBtn) {
  if (!file || !STATE.daemonOnline) return;
  const origLabel = triggerBtn ? triggerBtn.textContent : '';
  if (triggerBtn) {
    triggerBtn.disabled = true;
    triggerBtn.textContent = 'Checking…';
  }
  try {
    const form = new FormData();
    form.append('kind', 'custom');
    form.append('packageName', STATE.currentApp?.packageName || '');
    form.append('targetVersion', STATE.currentVersion || '');
    form.append('file', file, file.name);
    const res = await fetch(`${STATE.daemonUrl}/api/v1/downloads/import-apk`, {
      method: 'POST',
      headers: daemonAuthHeaders(),
      body: form
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    STATE.stockApkMode = 'custom';
    STATE.forceRedownloadStock = false;
    STATE.customStockApk = {
      path: data.path,
      name: file.name,
      packageName: data.packageName || STATE.currentApp?.packageName || '',
      version: data.version || STATE.currentVersion || '',
      size: Number(data.size || file.size || 0)
    };
    if (typeof showRvxToast === 'function') showRvxToast(`Clean custom stock APK verified: ${file.name}`);
    renderStockApkControl(null);
    await prepareWizardReview();
  } catch (error) {
    if (typeof showRvxToast === 'function') showRvxToast(`Custom stock rejected: ${error.message}`);
  } finally {
    if (triggerBtn) {
      triggerBtn.disabled = false;
      triggerBtn.textContent = origLabel || 'Choose file';
    }
  }
}

function renderWizardResourcePlan(plan) {
  renderStockApkControl(plan);
  const labels = { ready: 'Available', cached: 'Local cache', download: 'Needs download', required: 'Needs download', 'custom-required': 'Pick file', generated: 'Generated on build', 'not-needed': 'Not required', unavailable: 'Unavailable', unverified: 'No source hash', 'native-only': 'Native engine', device: 'Device check', planned: 'Not checked yet' };
  const planItems = (plan?.items || []).filter(item => item.state !== 'not-needed');
  const items = [...planItems, ...reviewDeviceDependencies()];
  document.getElementById('downloadPlanList').innerHTML = items.map(item => {
    const storedBytes = Number(item.storedBytes || 0);
    const downloadBytes = item.downloadBytes == null ? null : Number(item.downloadBytes);
    const detail = item.detail || (
      ['cached', 'ready'].includes(item.state)
        ? (storedBytes > 0
            ? `${formatDownloadBytes(storedBytes)} · ${item.id === 'metadata' ? 'Available in memory & cache.' : 'Available on device.'}`
            : 'Using existing cached file.')
        : ['download', 'required'].includes(item.state)
          ? (downloadBytes != null && downloadBytes > 0
              ? `${formatDownloadBytes(downloadBytes)} to download.`
              : 'Size not reported by origin server.')
          : item.state === 'generated'
            ? 'Saved to your selected Output folder.'
            : 'Prepared during build.'
    );
    return renderDownloadPlanItem(['cached', 'ready'].includes(item.state) ? '✓' : '·', item.label, detail, labels[item.state] || item.state, ['cached', 'ready'].includes(item.state) ? 'is-cached' : ['download', 'required'].includes(item.state) ? 'is-download' : '');
  }).join('');
  const unknown = Number(plan?.unknownSizeCount || 0);
  const consentBox = document.getElementById('unknownSizeConsent');
  if (consentBox) {
    consentBox.classList.toggle('hidden', unknown === 0);
    const consentCopy = consentBox.querySelector?.('.unknown-size-consent-copy small');
    if (consentCopy) {
      const unknownLabels = planItems
        .filter(item => ['download', 'required'].includes(item.state) && (item.downloadBytes == null || Number(item.downloadBytes) <= 0))
        .map(item => item.label)
        .filter(Boolean);
      consentCopy.textContent = unknownLabels.length
        ? `I agree to download ${unknownLabels.join(', ')} whose file size is not reported by the origin server.`
        : 'I agree to download files whose sizes are not reported by the origin server.';
    }
  }
  setText('downloadPlanTotal', formatReviewDownloadSummary(plan));
  const startSub = document.querySelector?.('#btnWizardStartBuild .wizard-next-destination');
  if (startSub && plan) {
    const needsDl = Number(plan.knownDownloadBytes || 0) > 0 || Number(plan.unknownSizeCount || 0) > 0;
    startSub.textContent = needsDl ? 'Download & build APK' : 'Build APK from cache';
  }
  const warning = document.getElementById('downloadPlanWarning');
  warning.textContent = plan?.enoughStorage === false ? 'Insufficient storage space. Choose another folder or free up space.' : '';
  warning.classList.toggle('hidden', !warning.textContent);
}

async function prepareWizardReview() {
  const request = ++wizardReviewRequest;
  const key = wizardReviewIdentity();
  STATE.pendingDownloadPlan = null;
  STATE.pendingLocalPatchPayload = null;
  STATE.wizardReviewLoading = true;
  STATE.wizardReviewError = '';
  STATE.wizardReviewKey = '';
  document.getElementById('checkUnknownSizeConsent').checked = false;
  document.getElementById('unknownSizeConsent').classList.add('hidden');
  for (const kind of ['workspace', 'output']) {
    const id = `summary${kind === 'workspace' ? 'Workspace' : 'Output'}Path`;
    const val = STATE.wizardStorageDraft?.[kind]?.path || STATE.wizardStorageDraft?.[kind]?.label || 'Not selected';
    const el = document.getElementById(id);
    if (el) el.innerHTML = escapeHtml(val).replace(/\//g, '/<wbr>');
  }
  setText('reviewPatchDetailsLabel', `${STATE.selectedPatches.size} ${STATE.selectedPatches.size === 1 ? 'patch' : 'patches'} selected`);
  document.getElementById('reviewPatchDetails').innerHTML = [...STATE.selectedPatches].sort().map(name => `<li>${escapeHtml(name)}</li>`).join('');
  if (typeof savePatchSelectionDraft === 'function') savePatchSelectionDraft();
  renderWizardReviewCompatAlert();
  document.getElementById('browserApkInputPanel').classList.toggle('hidden', STATE.engineMode !== 'browser' || !getBuildAvailability().ready);
  document.getElementById('btnRefreshReviewResources').classList.toggle('hidden', !getBuildAvailability().ready);
  setText('downloadPlanTotal', 'Checking resources and cache…');
  document.getElementById('downloadPlanList').innerHTML = '';
  updateWizardBuildValidation();
  try {
    if ((!STATE.daemonOnline || STATE.engineMode !== 'local') && window.RVX_RUNTIME?.allowsNativeBridge && typeof checkDaemonStatus === 'function') {
      await checkDaemonStatus();
      if (request !== wizardReviewRequest || STATE.wizardStep !== 8 || key !== wizardReviewIdentity()) return;
      document.getElementById('browserApkInputPanel').classList.toggle('hidden', STATE.engineMode !== 'browser' || !getBuildAvailability().ready);
      document.getElementById('btnRefreshReviewResources').classList.toggle('hidden', !getBuildAvailability().ready);
      updateWizardBuildValidation();
    }
    if (!getBuildAvailability().ready) {
      const isReseam = typeof getActivePatchEngine === 'function' && getActivePatchEngine() === 'reseam';
      const items = [
        { label: 'Stock APK', detail: `${STATE.currentApp?.name || 'App'} version ${STATE.currentVersion || 'selected'}.` },
        { label: 'Patch bundle', detail: `${getSourceDisplayName(STATE.currentSource)} · ${typeof formatReleaseDisplayTag === 'function' ? formatReleaseDisplayTag(STATE.selectedRelease || getSelectedSourceRelease(), STATE.patchTag || '') : (STATE.patchTag || 'selected release')}.` },
        { label: isReseam ? 'Reseam Engine' : 'Morphe Engine', detail: isReseam ? 'Reseam native engine to apply patches and build the APK.' : 'Engine to apply patches and build the APK.' }
      ];
      if (!isReseam) {
        items.push({ label: 'Java Runtime', detail: 'Java environment for running the native engine.' });
      }
      renderWizardResourcePlan({ items: items.map(item => ({ ...item, state: 'planned' })), knownDownloadBytes: 0 });
      setText('downloadPlanTotal', 'Requirement list · no downloads started yet');
      return;
    }
    let plan;
    if (STATE.engineMode === 'local') {
      if (!STATE.wizardStorageValidated && STATE.wizardStorageDraft?.workspace?.path && STATE.wizardStorageDraft?.output?.path) {
        const selRes = await fetch(`${STATE.daemonUrl}/api/v1/storage/selection`, {
          method: 'PUT',
          headers: daemonAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            workspaceId: 'custom-workspace',
            outputId: 'custom-output',
            workspacePath: STATE.wizardStorageDraft.workspace.path,
            outputPath: STATE.wizardStorageDraft.output.path
          })
        });
        const selData = await selRes.json().catch(() => ({}));
        if (selRes.ok) {
          STATE.storageSelection = selData.selection;
          STATE.wizardStorageValidated = true;
        }
      }
      if (!STATE.wizardStorageValidated) throw new Error('Select and check Workspace and Output folders in Step 7 first.');
      const response = await fetch(`${STATE.daemonUrl}/api/v1/downloads/plan`, {
        method: 'POST', headers: daemonAuthHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify(createLocalPatchPayload())
      });
      plan = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(plan.error || `HTTP ${response.status}`);
    } else {
      const source = STATE.sources.find(item => item.id === STATE.currentSource);
      plan = await RVX_LOCAL_ENGINE.preflight({ source, release: STATE.selectedRelease || getSelectedSourceRelease(), apkSize: STATE.selectedApkFile?.size || 0 });
    }
    if (request !== wizardReviewRequest || STATE.wizardStep !== 8 || key !== wizardReviewIdentity()) return;
    STATE.pendingDownloadPlan = plan;
    STATE.browserDownloadPlan = STATE.engineMode === 'browser' ? plan : null;
    STATE.wizardReviewKey = key;
    STATE.pendingLocalPatchPayload = createLocalPatchPayload();
    renderWizardResourcePlan(plan);
    if (plan.ready === false) STATE.wizardReviewError = plan.reason || 'Runtime is not ready.';
  } catch (error) {
    if (request !== wizardReviewRequest) return;
    STATE.wizardReviewError = `Resources not ready: ${error.message}`;
    setText('downloadPlanTotal', 'Check failed');
    renderWizardResourcePlan(null);
  } finally {
    if (request === wizardReviewRequest) {
      STATE.wizardReviewLoading = false;
      updateWizardBuildValidation();
    }
  }
}

function openDownloadConsentModal() {
  switchScreen('wizard');
  goToWizardStep(STATE.wizardStorageDraft?.workspace && STATE.wizardStorageDraft?.output ? 8 : 7);
}

function startReviewedBuild() {
  if (!updateWizardBuildValidation() || !isWizardReviewReady()) return;
  if (!persistWizardConfiguration()) return;
  const plan = STATE.pendingDownloadPlan;
  const payload = STATE.pendingLocalPatchPayload || createLocalPatchPayload();
  if (STATE.engineMode === 'browser') triggerBrowserPatchBuild(plan, STATE.selectedApkFile);
  else if (payload) triggerLocalPatch(payload);
}

function initWizardFlowUI() {
  for (const step of [5, 6]) {
    document.getElementById(`btnWizStep${step}Back`)?.addEventListener('click', () => goToWizardStep(step - 1));
    document.getElementById(`btnWizStep${step}Next`)?.addEventListener('click', () => { if (step !== 5 || STATE.selectedPatches.size) goToWizardStep(step + 1); });
  }
  document.getElementById('btnWizStep7Back').addEventListener('click', () => goToWizardStep(6));
  document.getElementById('btnWizStep7Next').addEventListener('click', validateWizardStorageAndContinue);
  document.getElementById('btnWizStep8Back')?.addEventListener('click', () => goToWizardStep(7));
  document.getElementById('btnWizardFinish')?.addEventListener('click', () => {
    if (persistWizardConfiguration()) {
      showRvxToast('Configuration saved.');
      switchScreen('home');
    }
  });
  document.getElementById('btnWizardStartBuild')?.addEventListener('click', startReviewedBuild);
  document.getElementById('btnStockModeAuto')?.addEventListener('click', () => {
    STATE.stockApkMode = 'auto';
    renderStockApkControl(STATE.pendingDownloadPlan);
    prepareWizardReview();
  });
  document.getElementById('btnStockModeCustom')?.addEventListener('click', () => {
    STATE.stockApkMode = 'custom';
    STATE.forceRedownloadStock = false;
    renderStockApkControl(STATE.pendingDownloadPlan);
    updateWizardBuildValidation();
    const input = document.getElementById('inputCustomStockApk');
    if (input) input.click();
  });
  document.getElementById('btnPickCustomStockApk')?.addEventListener('click', () => {
    document.getElementById('inputCustomStockApk')?.click();
  });
  document.getElementById('inputCustomStockApk')?.addEventListener('change', async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      renderStockApkControl(STATE.pendingDownloadPlan);
      updateWizardBuildValidation();
      return;
    }
    await handleCustomStockApkPicked(file, document.getElementById('btnPickCustomStockApk'));
  });
  document.getElementById('btnReviewOpenManualStock')?.addEventListener('click', event => {
    const url = event.currentTarget?.dataset?.url || STATE.pendingDownloadPlan?.manualDownloadUrl || '';
    openExternalStockUrl(url);
  });
  document.getElementById('btnRedownloadStockApk')?.addEventListener('click', () => {
    STATE.stockApkMode = 'auto';
    STATE.forceRedownloadStock = true;
    renderStockApkControl(STATE.pendingDownloadPlan);
    prepareWizardReview();
    if (typeof showRvxToast === 'function') showRvxToast('Fresh clean stock APK download queued.');
  });
  document.getElementById('btnCancelRedownloadStock')?.addEventListener('click', () => {
    STATE.forceRedownloadStock = false;
    renderStockApkControl(STATE.pendingDownloadPlan);
    prepareWizardReview();
  });
  document.getElementById('btnWizardDefaultFolders').addEventListener('click', () => {
    for (const kind of ['workspace', 'output']) setWizardStorageFolder(kind, defaultWizardFolder(kind));
    document.getElementById('wizardStorageBanner')?.classList.remove('is-error');
    setText('wizardStorageStatus', 'Default folders selected. Folders will be created automatically when you continue.');
    if (typeof showRvxToast === 'function') showRvxToast('Default folders applied.');
  });
  document.querySelectorAll('[data-default-folder]').forEach(button => button.addEventListener('click', () => setWizardStorageFolder(button.dataset.defaultFolder, defaultWizardFolder(button.dataset.defaultFolder))));
  for (const kind of ['workspace', 'output']) document.getElementById(`btnPickWizard${kind === 'workspace' ? 'Workspace' : 'Output'}`).addEventListener('click', () => pickWizardFolder(kind));
  document.getElementById('btnWizardStoragePermission').addEventListener('click', () => window.RVXNativeBridge?.requestStoragePermission());
  document.getElementById('btnApplyWizardStoragePaths').addEventListener('click', () => {
    const paths = Object.fromEntries(['workspace', 'output'].map(kind => [kind, document.getElementById(`wizard${kind === 'workspace' ? 'Workspace' : 'Output'}Manual`).value.trim()]));
    if (paths.workspace && paths.output && paths.workspace.replace(/\/+$/, '') === paths.output.replace(/\/+$/, '')) {
      document.getElementById('wizardStorageBanner')?.classList.add('is-error');
      setText('wizardStorageStatus', 'Workspace and Output folders must be different paths.');
      return;
    }
    for (const [kind, path] of Object.entries(paths)) {
      if (path) setWizardStorageFolder(kind, { type: 'path', path, label: path });
    }
  });
  document.getElementById('checkUnknownSizeConsent').addEventListener('change', () => updateWizardBuildValidation());
  document.getElementById('btnRefreshReviewResources').addEventListener('click', prepareWizardReview);
  document.getElementById('inputBrowserApk').addEventListener('change', event => {
    STATE.selectedApkFile = event.target.files?.[0] || null;
    setText('browserApkInputStatus', STATE.selectedApkFile ? `${STATE.selectedApkFile.name} · ${formatDownloadBytes(STATE.selectedApkFile.size)}` : 'Select an APK whose version matches the configuration.');
    prepareWizardReview();
  });
  document.getElementById('storageFolderSearch').addEventListener('input', filterStorageFolders);
  document.getElementById('btnStorageBrowserUp').addEventListener('click', () => { if (STATE.storageBrowseParent) fetchStorageDirectory(STATE.storageBrowseParent); });
  document.getElementById('btnUseStorageFolder').addEventListener('click', useSelectedStorageFolder);
  for (const id of ['btnCloseStorageBrowser', 'btnCancelStorageBrowser']) document.getElementById(id).addEventListener('click', closeStorageBrowser);
  document.getElementById('storageBrowserModal').addEventListener('click', event => { if (event.target.id === 'storageBrowserModal') closeStorageBrowser(); });
  if (window.RVXNativeBridge?.consumePendingSharedStockResult) {
    try {
      const pendingRaw = window.RVXNativeBridge.consumePendingSharedStockResult();
      if (pendingRaw) {
        const parsed = JSON.parse(pendingRaw);
        applyImportedCustomStock(parsed, { fromShare: Boolean(parsed?.shared) });
      }
    } catch (_) {}
  }
}
