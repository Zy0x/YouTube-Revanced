/* Build results belong to the exact configuration that produced them. */
function hasCurrentBuildResult() {
  return RVX_UI.ownsResult(STATE.buildSession, RVX_UI.buildKey(STATE));
}

function beginBuildSession() {
  if (STATE.buildSession?.status === 'running') return false;
  STATE.lastOutputApkPath = '';
  STATE.logHistory = [];
  const terminal = document.getElementById('morpheStructuredLogs');
  if (terminal) terminal.innerHTML = '';
  setText('terminalLogs', '');
  STATE.buildSession = { status: 'running', key: RVX_UI.buildKey(STATE), path: '', outputPackage: '', blob: null, error: '', provenancePath: '', bundleHash: '', bundleHashPinned: false, resourcesAllReady: false, activeStageView: 'resources', patchStats: { applied: 0, skipped: 0, failed: 0, total: 0 } };
  const heroAlert = document.getElementById('heroMountAlert');
  if (heroAlert) {
    heroAlert.textContent = '';
    heroAlert.className = 'morphe-alert hidden';
  }
  setText('resultActionStatus', '');
  const appLabel = STATE.currentApp?.name || STATE.currentApp?.pkg || 'Aplikasi';
  const versionLabel = STATE.currentVersion ? `v${STATE.currentVersion}` : 'Auto';
  const modeLabel = STATE.targetMode === 'root' ? 'Root' : 'Non-root';
  const engineLabel = (typeof getActivePatchEngine === 'function' && getActivePatchEngine() === 'reseam') ? 'Reseam' : 'Morphe';
  setText('progressTargetMeta', `${appLabel} ${versionLabel} · ${modeLabel} · ${engineLabel}`);
  setText('logLineCountPill', '0 baris');
  if (typeof resetBuildDependencies === 'function') resetBuildDependencies();
  renderBuildResult();
  return true;
}

function finishBuildSession({ path = '', blob = null, outputPackage = '' } = {}) {
  if (STATE.buildSession?.status !== 'running') return;
  if (!path && !blob) {
    failBuildSession('Proses berakhir tanpa berkas hasil yang terverifikasi.');
    return;
  }
  Object.assign(STATE.buildSession, {
    status: 'succeeded',
    path,
    blob,
    outputPackage: outputPackage || STATE.buildSession.outputPackage || ''
  });
  STATE.lastOutputApkPath = path;
  renderBuildResult();
}

function failBuildSession(message, status = 'failed') {
  if (!STATE.buildSession) return;
  Object.assign(STATE.buildSession, { status, path: '', blob: null, error: message });
  STATE.lastOutputApkPath = '';
  renderBuildResult();
}

function renderBuildResult() {
  const result = hasCurrentBuildResult();
  const session = STATE.buildSession || {};
  const running = session.status === 'running';
  document.getElementById('postPatchHeroCard')?.classList.add('hidden');
  const hashNote = session.bundleHash
    ? ` (SHA-256 bundle: ${session.bundleHash.slice(0, 12)}… · ${session.bundleHashPinned ? 'terverifikasi sumber' : 'dicatat lokal'})`
    : '';
  setText('buildResultDetail', session.path ? `${session.path}${hashNote}` : 'APK siap disimpan ke perangkat Anda.');
  setText('buildFailureDetail', session.error || '');

  const stats = session.patchStats || {};
  const statsBadge = document.getElementById('resultStatsBadge');
  if (statsBadge) {
    if (result && (stats.applied || stats.skipped || stats.failed)) {
      statsBadge.textContent = `✓ ${stats.applied || 0} · ↷ ${stats.skipped || 0} · ✗ ${stats.failed || 0}`;
      statsBadge.classList.remove('hidden');
    } else {
      statsBadge.classList.add('hidden');
    }
  }

  const root = STATE.daemonStatus?.is_android === true && (STATE.daemonStatus?.root_available === true || STATE.daemonStatus?.root_installer_available === true);
  ['btnResultMount', 'btnWizardRootInstall'].forEach(id => document.getElementById(id)?.classList.toggle('hidden', !(result && root && session.path && STATE.targetMode === 'root')));
  ['btnResultZip', 'btnWizardSaveFile'].forEach(id => document.getElementById(id)?.classList.toggle('hidden', !(result && session.path)));
  document.getElementById('btnResultSaveApk')?.classList.toggle('hidden', !(result && session.blob));
  document.getElementById('btnResultInstallApk')?.classList.toggle('hidden', !(result && session.path && window.RVXNativeBridge?.installApk && STATE.targetMode === 'non-root'));

  const pkgNote = document.getElementById('resultPackageNote');
  if (pkgNote) {
    if (result && session.path) {
      pkgNote.textContent = STATE.targetMode === 'root'
        ? 'Mode Root · Anda dapat memilih pemasangan langsung atau aktif otomatis saat boot.'
        : 'Mode Non-root · APK terpisah dipasang ke sistem Android & otomatis tetap tersedia setelah restart.';
      pkgNote.classList.remove('hidden');
    } else {
      pkgNote.classList.add('hidden');
    }
  }

  const targetPkg = session.outputPackage || (STATE.targetMode === 'root' ? (STATE.currentApp?.packageName || '') : '');
  const canLaunch = Boolean(result && targetPkg && window.RVXNativeBridge?.launchApp);
  document.getElementById('btnResultOpenApp')?.classList.toggle('hidden', !canLaunch);

  if (typeof setProgressFocusStage === 'function') {
    if (result) {
      setProgressFocusStage('result');
    } else if (['failed', 'cancelled'].includes(session.status)) {
      setProgressFocusStage('failure');
    } else if (running) {
      setProgressFocusStage(session.resourcesAllReady ? 'patch' : 'resources');
    }
  } else {
    document.getElementById('buildResultPanel')?.classList.toggle('hidden', !result);
    document.getElementById('buildFailurePanel')?.classList.toggle('hidden', !['failed', 'cancelled'].includes(session.status));
  }

  const back = document.getElementById('btnProgressBackHome');
  if (back) {
    back.querySelector('span').textContent = running ? (STATE.engineMode === 'browser' ? 'Batalkan proses' : 'Proses sedang berjalan') : 'Kembali ke konfigurasi';
    back.disabled = running && STATE.engineMode !== 'browser';
  }
  const status = document.getElementById('screenProgress');
  if (status) status.dataset.buildState = session.status || 'idle';
  const badgeText = document.getElementById('progressStateBadgeText');
  if (badgeText) {
    badgeText.textContent = session.status === 'succeeded'
      ? 'Selesai'
      : (session.status === 'failed' || session.status === 'cancelled'
        ? 'Gagal'
        : (running ? (STATE.buildSession?.phase === 'patching' ? 'Berjalan' : 'Menyiapkan') : 'Siap'));
  }
  if (session.status === 'succeeded' && typeof setBuildPhaseStepper === 'function') {
    setBuildPhaseStepper('done');
  } else if ((session.status === 'failed' || session.status === 'cancelled') && typeof setBuildPhaseStepper === 'function') {
    const failedStageEl = document.querySelector('#progressPhaseStepper .progress-phase-step.is-active');
    if (failedStageEl) {
      failedStageEl.classList.remove('is-active');
      failedStageEl.classList.add('is-failed');
    }
  }
}

async function cancelBuildSession() {
  if (STATE.buildSession?.status === 'running') {
    if (STATE.browserPatchAbortController) {
      STATE.browserPatchAbortController.abort();
    } else return; // The native helper does not expose cancellation.
    STATE.eventSource?.close();
    window.RVXNativeBridge?.setKeepScreenOn?.(false);
    failBuildSession('Proses dibatalkan. Konfigurasi Anda tetap tersedia.', 'cancelled');
    setText('progressStatusSub', 'Dibatalkan');
    return;
  }
  goToWizardStep(8);
  switchScreen('wizard');
}

function getBuildAvailability() {
  if (STATE.daemonOnline && STATE.engineMode === 'local') {
    if (STATE.daemonStatus?.is_patching && STATE.buildSession.status !== 'running') return { ready: false, message: 'Perangkat masih menjalankan proses patch. Tunggu hingga selesai sebelum memulai lagi.' };
    return { ready: true, message: '' };
  }
  if (STATE.portableEngineManifest?.available !== true) return {
    ready: false,
    message: 'Build belum tersedia di browser ini. Anda dapat menyimpan konfigurasi, lalu menggunakan aplikasi atau WebUI modul pada perangkat yang didukung.'
  };
  const source = STATE.sources.find(item => item.id === STATE.currentSource);
  if (source && STATE.patchTag) {
    const capability = RVX_LOCAL_ENGINE.resolveReleaseCapability(source, STATE.selectedRelease || getSelectedSourceRelease());
    if (!capability.portable.available) return { ready: false, message: 'Rilis ini memerlukan mesin native. Simpan konfigurasi dan buka melalui aplikasi atau WebUI modul.' };
  }
  return { ready: true, message: '' };
}

function renderRuntimeAvailability() {
  const notice = document.getElementById('wizardRuntimeNotice');
  if (!notice || !STATE.runtimeCapabilities) return;
  const availability = getBuildAvailability();
  notice.classList.toggle('hidden', availability.ready || STATE.wizardStep === 8);
  setText('wizardRuntimeNoticeText', availability.ready ? '' : 'Mode konfigurasi. Build memerlukan aplikasi atau WebUI modul; pilihan Anda dapat disimpan.');
}

function updatePresetPresentation() {
  const labels = { balanced: 'Rekomendasi', minimal: 'Minimalis', power: 'Lengkap' };
  Object.entries({ balanced: 'btnPresetBalanced', minimal: 'btnPresetMinimal', power: 'btnPresetPower' }).forEach(([type, id]) => {
    const button = document.getElementById(id);
    if (!button) return;
    const selection = RVX_UI.preset(STATE.patches, type, STATE.targetMode);
    const active = STATE.activePreset === type && selection.size === STATE.selectedPatches.size && [...selection].every(name => STATE.selectedPatches.has(name));
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
    button.disabled = !selection.size;
    button.textContent = `${labels[type]} · ${selection.size}`;
  });
}

function initWorkflowUI() {
  document.querySelectorAll('[data-edit-step]').forEach(button => button.addEventListener('click', () => goToWizardStep(Number(button.dataset.editStep))));
  document.getElementById('btnCheckModeMicrog')?.addEventListener('click', openMicrogManagerModal);
  document.getElementById('btnRetryDiagnostics')?.addEventListener('click', () => updatePreflightDoctor({ force: true }));
  document.getElementById('btnResultSaveApk')?.addEventListener('click', async () => {
    if (!hasCurrentBuildResult() || !STATE.buildSession.blob) return;
    try { await rvxSaveBlob(STATE.buildSession.blob, `rvx-${STATE.currentApp?.alias || 'app'}-${STATE.currentVersion}.apk`, 'application/vnd.android.package-archive'); }
    catch (error) { showRvxToast(`Berkas belum disimpan: ${error.message}`); }
  });
  document.getElementById('btnResultInstallApk')?.addEventListener('click', () => {
    if (!hasCurrentBuildResult() || !STATE.buildSession.path || !window.RVXNativeBridge?.installApk) return;
    try {
      window.RVXNativeBridge.installApk(STATE.buildSession.path);
      const alertBox = document.getElementById('heroMountAlert');
      if (alertBox) {
        alertBox.textContent = 'Pemasang sistem Android dibuka. APK non-root terpisah akan tetap tersedia setelah restart.';
        alertBox.className = 'morphe-alert';
        alertBox.classList.remove('hidden');
      }
    } catch (error) { showRvxToast(`Pemasang belum dapat dibuka: ${error.message}`); }
  });
  document.getElementById('btnResultOpenApp')?.addEventListener('click', () => {
    const pkg = STATE.buildSession?.outputPackage || (STATE.targetMode === 'root' ? STATE.currentApp?.packageName : '');
    if (!pkg || !window.RVXNativeBridge?.launchApp) return;
    const launched = window.RVXNativeBridge.launchApp(pkg);
    if (!launched) showRvxToast(`Aplikasi ${pkg} belum terpasang di perangkat.`);
  });
  document.getElementById('btnResultToggleLogs')?.addEventListener('click', () => {
    if (typeof setProgressFocusStage === 'function') setProgressFocusStage('patch');
  });
  document.getElementById('btnFailureToggleLogs')?.addEventListener('click', () => {
    if (typeof setProgressFocusStage === 'function') setProgressFocusStage('patch');
  });
  document.getElementById('btnLogBackToResult')?.addEventListener('click', () => {
    if (typeof setProgressFocusStage !== 'function') return;
    if (hasCurrentBuildResult()) setProgressFocusStage('result');
    else if (['failed', 'cancelled'].includes(STATE.buildSession?.status)) setProgressFocusStage('failure');
  });
  document.querySelectorAll('#progressPhaseStepper [data-phase-step]').forEach(stepBtn => {
    stepBtn.addEventListener('click', () => {
      if (typeof setProgressFocusStage !== 'function') return;
      const status = STATE.buildSession?.status;
      if (!['succeeded', 'failed', 'cancelled'].includes(status)) return;
      const key = stepBtn.getAttribute('data-phase-step');
      if (key === 'patch') setProgressFocusStage('patch');
      else if (key === 'sign' || key === 'output') {
        setProgressFocusStage(status === 'succeeded' ? 'result' : 'failure');
      }
    });
  });
  document.getElementById('btnResultZip')?.addEventListener('click', () => { if (hasCurrentBuildResult()) document.getElementById('btnHeroExportZip')?.click(); });
  document.getElementById('btnResultMount')?.addEventListener('click', () => {
    if (!hasCurrentBuildResult()) return;
    const modal = document.getElementById('installBootModal');
    if (modal) modal.classList.remove('hidden');
    else document.getElementById('btnHeroHotMount')?.click();
  });
  document.getElementById('btnRetryBuild')?.addEventListener('click', () => { goToWizardStep(8); switchScreen('wizard'); });
  document.getElementById('inputImportLocalStockApk')?.addEventListener('change', async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !STATE.daemonOnline) return;
    const btn = document.getElementById('btnImportLocalStockApk');
    const label = btn?.querySelector('span');
    if (label) label.textContent = 'Menyimpan APK ke cache…';
    try {
      const form = new FormData();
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
      if (typeof showRvxToast === 'function') showRvxToast(`APK v${data.version} tersimpan di cache! Siap dipatch.`);
      if (typeof invalidateWizardReview === 'function') invalidateWizardReview();
      switchScreen('wizard');
      goToWizardStep(8);
    } catch (error) {
      if (typeof showRvxToast === 'function') showRvxToast(`Gagal memuat APK: ${error.message}`);
    } finally {
      if (label) label.textContent = 'Pilih APK dari perangkat';
    }
  });
  document.getElementById('homeAppSearch')?.addEventListener('input', event => {
    STATE.homeAppQuery = event.target.value.trim().toLowerCase();
    renderAppCardsWithConfigStatus();
  });
  document.getElementById('wizardPatchGroup')?.addEventListener('change', event => {
    STATE.patchGroup = event.target.value;
    renderMorphePatchList('wizardPatchCategoriesContainer');
  });
  // One modal stack handles keyboard focus, including nested dialogs.
  let openModals = [];
  const returnFocus = new Map();
  const updateModals = () => {
    const visible = [...document.querySelectorAll('.modal-overlay:not(.hidden)')];
    const added = visible.filter(modal => !openModals.includes(modal));
    added.forEach(modal => {
      returnFocus.set(modal, document.activeElement);
      modal.dataset.openOrder = String(Date.now());
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('role', 'dialog');
      const title = modal.querySelector('h2, h3, .modal-title');
      if (title) { title.tabIndex = -1; title.focus({ preventScroll: true }); }
    });
    const removed = openModals.filter(modal => !visible.includes(modal));
    const top = visible.sort((a, b) => Number(a.dataset.openOrder || 0) - Number(b.dataset.openOrder || 0)).at(-1);
    document.getElementById('morpheAppContainer').inert = Boolean(top);
    document.getElementById('tuiAppContainer').inert = Boolean(top);
    visible.forEach(modal => { modal.inert = modal !== top; });
    removed.forEach(modal => {
      modal.inert = false;
      const opener = returnFocus.get(modal);
      if (opener?.isConnected && !opener.closest('[inert]')) opener.focus({ preventScroll: true });
      returnFocus.delete(modal);
    });
    openModals = visible;
  };
  new MutationObserver(updateModals).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  document.addEventListener('keydown', event => {
    const modal = openModals.at(-1);
    if (!modal || event.key !== 'Tab') return;
    const controls = [...modal.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]')].filter(el => el.getClientRects().length && !el.closest('[inert]'));
    if (!controls.length) { event.preventDefault(); return; }
    const index = controls.indexOf(document.activeElement);
    if (event.shiftKey && index <= 0) { event.preventDefault(); controls.at(-1).focus(); }
    else if (!event.shiftKey && (index === -1 || index === controls.length - 1)) { event.preventDefault(); controls[0].focus(); }
  });
}
