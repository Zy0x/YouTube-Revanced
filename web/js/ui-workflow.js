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

function readInstallCapabilities(targetPkg) {
  const pkg = String(targetPkg || '').trim();
  const rootFallback = STATE.daemonStatus?.is_android === true && (STATE.daemonStatus?.root_available === true || STATE.daemonStatus?.root_installer_available === true);
  const bridge = typeof window !== 'undefined' ? window.RVXNativeBridge : null;
  let caps = null;
  if (typeof bridge?.getInstallCapabilities === 'function') {
    try {
      caps = JSON.parse(bridge.getInstallCapabilities(pkg) || '{}');
    } catch (_) {
      caps = null;
    }
  }
  const targetInstalled = typeof caps?.targetInstalled === 'boolean'
    ? caps.targetInstalled
    : Boolean(pkg && bridge?.isPackageInstalled?.(pkg));
  return {
    isAndroid: caps?.isAndroid ?? Boolean(STATE.daemonStatus?.is_android || bridge?.isNativeWrapper?.()),
    rootAvailable: Boolean(caps?.rootAvailable ?? rootFallback),
    rootManager: String(caps?.rootManager || ''),
    shizukuInstalled: Boolean(caps?.shizukuInstalled),
    shizukuRunning: Boolean(caps?.shizukuRunning),
    shizukuPermissionGranted: Boolean(caps?.shizukuPermissionGranted),
    gmsCoreInstalled: typeof caps?.gmsCoreInstalled === 'boolean' ? caps.gmsCoreInstalled : STATE.daemonStatus?.microg_installed === true,
    targetPackage: pkg,
    targetInstalled,
    targetVersion: String(caps?.targetVersion || ''),
  };
}

function setResultButtonState(id, { visible, primary = false, label = null }) {
  const btn = document.getElementById(id);
  if (!btn) return;
  btn.classList.toggle('hidden', !visible);
  btn.classList.toggle('morphe-pill-sky', Boolean(primary));
  btn.classList.toggle('morphe-pill-outline', !primary);
  if (typeof label === 'string') btn.textContent = label;
}

function readSignatureConflict(apkPath, targetPkg) {
  const pkg = String(targetPkg || '').trim();
  const path = String(apkPath || '').trim();
  const bridge = typeof window !== 'undefined' ? window.RVXNativeBridge : null;
  if (!pkg || !path || typeof bridge?.checkApkSignatureConflict !== 'function') return null;
  try {
    return JSON.parse(bridge.checkApkSignatureConflict(path, pkg) || 'null');
  } catch (_) {
    return null;
  }
}

function resolveNonRootInstallPlan(caps) {
  if (caps.shizukuRunning && caps.shizukuPermissionGranted) {
    return { method: 'shizuku', installLabel: 'Pasang Instan (Shizuku)', reinstallLabel: 'Pasang Ulang (Shizuku)', hasSilent: true };
  }
  if (caps.rootAvailable) {
    return { method: 'root', installLabel: 'Pasang Instan (Root)', reinstallLabel: 'Pasang Ulang (Root)', hasSilent: true };
  }
  return { method: 'system', installLabel: 'Pasang APK', reinstallLabel: 'Pasang Ulang APK', hasSilent: false };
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

  const isRootMode = STATE.targetMode === 'root';
  const targetPkg = session.outputPackage || (isRootMode ? (STATE.currentApp?.packageName || '') : '');
  const caps = readInstallCapabilities(targetPkg);
  const hasRoot = STATE.daemonStatus?.is_android === true && (STATE.daemonStatus?.root_available === true || STATE.daemonStatus?.root_installer_available === true || caps.rootAvailable);
  const canLaunch = Boolean(result && targetPkg && window.RVXNativeBridge?.launchApp);
  const canInstallNative = Boolean(result && session.path && (window.RVXNativeBridge?.installApkSmart || window.RVXNativeBridge?.installApk));
  const pkgNote = document.getElementById('resultPackageNote');

  if (!result || !session.path) {
    ['btnResultSaveApk', 'btnResultMount', 'btnResultInstallApk', 'btnResultReplaceConflict', 'btnResultShizukuSetup', 'btnResultZip', 'btnResultOpenApp', 'btnResultSystemInstaller', 'btnResultCustomizeModule']
      .forEach(id => document.getElementById(id)?.classList.add('hidden'));
    document.getElementById('btnResultSaveApk')?.classList.toggle('hidden', !(result && session.blob));
    pkgNote?.classList.add('hidden');
  } else if (isRootMode) {
    setResultButtonState('btnResultSaveApk', { visible: Boolean(session.blob), primary: false });
    setResultButtonState('btnResultInstallApk', { visible: false });
    setResultButtonState('btnResultReplaceConflict', { visible: false });
    setResultButtonState('btnResultShizukuSetup', { visible: false });
    document.getElementById('btnResultSystemInstaller')?.classList.add('hidden');
    document.getElementById('btnResultCustomizeModule')?.classList.remove('hidden');
    document.getElementById('btnWizardRootInstall')?.classList.toggle('hidden', !hasRoot);
    document.getElementById('btnWizardSaveFile')?.classList.remove('hidden');

    if (hasRoot) {
      const mounted = session.rootMounted === true;
      setResultButtonState('btnResultMount', { visible: true, primary: !mounted, label: mounted ? 'Pasang Ulang (Root)' : 'Pasang APK (Root)' });
      setResultButtonState('btnResultZip', { visible: true, primary: false, label: 'Simpan modul ZIP' });
      setResultButtonState('btnResultOpenApp', { visible: canLaunch && (mounted || caps.targetInstalled), primary: mounted && canLaunch, label: 'Buka Aplikasi' });
      if (pkgNote) {
        pkgNote.textContent = mounted
          ? `Bind-mount Root aktif (${caps.rootManager || 'Root'}). Aplikasi hasil patch siap dibuka.`
          : `Mode Root (${caps.rootManager || 'Root'}) · Pasang langsung (bind-mount) atau ekspor modul ZIP.`;
        pkgNote.classList.remove('hidden');
      }
    } else {
      setResultButtonState('btnResultMount', { visible: false });
      setResultButtonState('btnResultZip', { visible: true, primary: true, label: 'Simpan modul ZIP' });
      setResultButtonState('btnResultOpenApp', { visible: false });
      if (pkgNote) {
        pkgNote.textContent = 'Akses root tidak terdeteksi di perangkat ini. Simpan modul ZIP untuk dipasang lewat Magisk, KernelSU, atau APatch.';
        pkgNote.classList.remove('hidden');
      }
    }
  } else {
    // Non-root mode: clean install + open flow, never show Root module ZIP actions.
    document.getElementById('btnWizardRootInstall')?.classList.add('hidden');
    document.getElementById('btnWizardSaveFile')?.classList.add('hidden');
    document.getElementById('btnResultCustomizeModule')?.classList.add('hidden');
    setResultButtonState('btnResultMount', { visible: false });
    setResultButtonState('btnResultZip', { visible: false });

    const plan = resolveNonRootInstallPlan(caps);
    const installed = canInstallNative ? caps.targetInstalled : false;
    if (!installed && session.signatureConflict) {
      session.signatureConflict = false;
    }
    const sigInfo = (installed && canInstallNative) ? readSignatureConflict(session.path, targetPkg) : null;
    const hasSigConflict = Boolean(installed && (session.signatureConflict || (sigInfo && sigInfo.compatible === false)));
    const shizukuNeedsAuth = caps.shizukuRunning && !caps.shizukuPermissionGranted;
    const shizukuNeedsStart = !caps.shizukuRunning && caps.shizukuInstalled;

    setResultButtonState('btnResultSaveApk', { visible: Boolean(session.blob && !canInstallNative), primary: !canInstallNative });
    setResultButtonState('btnResultInstallApk', {
      visible: canInstallNative && !hasSigConflict,
      primary: !installed && !hasSigConflict,
      label: installed ? plan.reinstallLabel : plan.installLabel,
    });
    setResultButtonState('btnResultReplaceConflict', {
      visible: canInstallNative && hasSigConflict && typeof window.RVXNativeBridge?.replaceConflictingApk === 'function',
      primary: hasSigConflict,
      label: plan.hasSilent ? 'Hapus Versi Lama & Pasang Instan' : 'Hapus Versi Lama & Pasang',
    });
    setResultButtonState('btnResultOpenApp', {
      visible: canLaunch && installed,
      primary: installed && canLaunch && !hasSigConflict,
      label: 'Buka Aplikasi',
    });
    setResultButtonState('btnResultShizukuSetup', {
      visible: canInstallNative && !installed && !plan.hasSilent && (shizukuNeedsAuth || shizukuNeedsStart),
      primary: false,
      label: shizukuNeedsAuth ? 'Izinkan Shizuku (Pasang Instan)' : 'Buka Shizuku',
    });
    document.getElementById('btnResultSystemInstaller')?.classList.toggle('hidden', !(canInstallNative && plan.hasSilent && !hasSigConflict && window.RVXNativeBridge?.installApk));

    const alertBox = document.getElementById('heroMountAlert');
    if (alertBox && hasSigConflict) {
      const oldShort = sigInfo?.installedCertSha256 ? ` (${sigInfo.installedCertSha256.slice(0, 10)}…)` : '';
      const newShort = sigInfo?.apkCertSha256 ? ` (${sigInfo.apkCertSha256.slice(0, 10)}…)` : '';
      alertBox.textContent = `Tanda tangan APK baru${newShort} berbeda dengan versi yang sudah terpasang${oldShort}, sehingga Android tidak bisa menimpa langsung. Hapus versi lama terlebih dahulu agar tidak bentrok, atau aktifkan patch Clone app untuk memasang terpisah.`;
      alertBox.className = 'morphe-alert alert-warning';
      alertBox.classList.remove('hidden');
    }

    if (pkgNote) {
      if (hasSigConflict) {
        pkgNote.textContent = `Konflik sertifikat pada ${targetPkg} · Diperlukan hapus versi lama sebelum memasang APK ini.`;
      } else if (installed) {
        const verSuffix = caps.targetVersion ? ` v${caps.targetVersion}` : '';
        pkgNote.textContent = `Terpasang di perangkat (${targetPkg}${verSuffix}) · Siap dibuka tanpa modul tambahan.`;
      } else if (plan.method === 'shizuku') {
        pkgNote.textContent = 'Mode Non-root · Shizuku aktif — pasang APK terpisah langsung tanpa dialog konfirmasi sistem.';
      } else if (plan.method === 'root') {
        pkgNote.textContent = `Mode Non-root · Akses ${caps.rootManager || 'Root'} terdeteksi — APK terpisah dapat dipasang instan tanpa modul.`;
      } else {
        pkgNote.textContent = 'Mode Non-root · APK terpisah dipasang ke sistem Android tanpa modul tambahan.';
      }
      pkgNote.classList.remove('hidden');
    }
  }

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
  function setInstallFeedback(message, tone = '') {
    const alertBox = document.getElementById('heroMountAlert');
    if (!alertBox) return;
    alertBox.textContent = message;
    alertBox.className = tone ? `morphe-alert ${tone}` : 'morphe-alert';
    alertBox.classList.remove('hidden');
  }

  document.getElementById('btnResultInstallApk')?.addEventListener('click', () => {
    if (!hasCurrentBuildResult() || !STATE.buildSession.path) return;
    const targetPkg = STATE.buildSession.outputPackage || '';
    const caps = readInstallCapabilities(targetPkg);
    const plan = resolveNonRootInstallPlan(caps);
    try {
      if (plan.hasSilent && typeof window.RVXNativeBridge?.installApkSmart === 'function') {
        const btn = document.getElementById('btnResultInstallApk');
        if (btn) btn.disabled = true;
        setInstallFeedback(plan.method === 'shizuku' ? 'Memasang APK instan via Shizuku…' : 'Memasang APK instan via akses root…');
        window.RVXNativeBridge.installApkSmart(STATE.buildSession.path, targetPkg, plan.method);
        return;
      }
      if (window.RVXNativeBridge?.installApk) {
        window.RVXNativeBridge.installApk(STATE.buildSession.path);
        setInstallFeedback('Pemasang sistem Android dibuka. Setelah selesai, tekan Buka Aplikasi.');
      }
    } catch (error) { showRvxToast(`Pemasang belum dapat dibuka: ${error.message}`); }
  });
  document.getElementById('btnResultReplaceConflict')?.addEventListener('click', () => {
    if (!hasCurrentBuildResult() || !STATE.buildSession.path) return;
    const targetPkg = STATE.buildSession.outputPackage || '';
    const caps = readInstallCapabilities(targetPkg);
    const plan = resolveNonRootInstallPlan(caps);
    try {
      if (typeof window.RVXNativeBridge?.replaceConflictingApk === 'function') {
        const btn = document.getElementById('btnResultReplaceConflict');
        if (btn && plan.hasSilent) btn.disabled = true;
        setInstallFeedback(
          plan.hasSilent
            ? 'Menghapus versi lama & memasang APK baru…'
            : 'Ikuti dialog hapus aplikasi, lalu pemasang Android akan terbuka otomatis.'
        );
        window.RVXNativeBridge.replaceConflictingApk(STATE.buildSession.path, targetPkg, plan.method);
      }
    } catch (error) {
      showRvxToast(`Gagal memproses penghapusan: ${error.message}`);
    }
  });
  document.getElementById('btnResultSystemInstaller')?.addEventListener('click', () => {
    if (!hasCurrentBuildResult() || !STATE.buildSession.path || !window.RVXNativeBridge?.installApk) return;
    try {
      window.RVXNativeBridge.installApk(STATE.buildSession.path);
      setInstallFeedback('Pemasang standar Android dibuka.');
    } catch (error) { showRvxToast(`Pemasang belum dapat dibuka: ${error.message}`); }
  });
  document.getElementById('btnResultShizukuSetup')?.addEventListener('click', () => {
    window.RVXNativeBridge?.requestShizukuPermission?.();
  });
  window.addEventListener('rvx:smart_install_result', event => {
    const btn = document.getElementById('btnResultInstallApk');
    if (btn) btn.disabled = false;
    const replaceBtn = document.getElementById('btnResultReplaceConflict');
    if (replaceBtn) replaceBtn.disabled = false;
    const detail = event?.detail || {};
    if (detail.ok && detail.method !== 'system') {
      if (STATE.buildSession) STATE.buildSession.signatureConflict = false;
      setInstallFeedback(detail.message || 'APK berhasil dipasang.', 'text-success');
    } else if (detail.signatureConflict) {
      if (STATE.buildSession) STATE.buildSession.signatureConflict = true;
      setInstallFeedback('Tanda tangan APK berbeda dengan versi lama (paket bentrok). Gunakan tombol Hapus Versi Lama & Pasang.', 'text-danger');
    } else if (!detail.ok && detail.fallbackOpened) {
      setInstallFeedback(`Pasang instan belum tersedia (${detail.message || 'dialihkan'}). Pemasang Android dibuka.`, '');
    } else if (!detail.ok && detail.message) {
      setInstallFeedback(`Pemasangan gagal: ${detail.message}`, 'text-danger');
    }
    renderBuildResult();
  });
  window.addEventListener('rvx:shizuku_permission', event => {
    if (event?.detail?.granted) showRvxToast('Izin Shizuku aktif. Siap pasang instan!');
    if (hasCurrentBuildResult()) renderBuildResult();
  });
  window.addEventListener('rvx:app_resumed', () => {
    if (hasCurrentBuildResult()) renderBuildResult();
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
