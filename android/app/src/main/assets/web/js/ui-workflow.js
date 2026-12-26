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
  const appLabel = STATE.currentApp?.name || STATE.currentApp?.pkg || 'App';
  const versionLabel = STATE.currentVersion ? `v${STATE.currentVersion}` : 'Auto';
  const modeLabel = STATE.targetMode === 'root' ? 'Root' : 'Non-root';
  const engineLabel = (typeof getActivePatchEngine === 'function' && getActivePatchEngine() === 'reseam') ? 'Reseam' : 'Morphe';
  setText('progressTargetMeta', `${appLabel} ${versionLabel} · ${modeLabel} · ${engineLabel}`);
  setText('logLineCountPill', '0 lines');
  if (typeof resetBuildDependencies === 'function') resetBuildDependencies();
  renderBuildResult();
  return true;
}

function finishBuildSession({ path = '', blob = null, outputPackage = '' } = {}) {
  if (STATE.buildSession?.status !== 'running') return;
  if (!path && !blob) {
    failBuildSession('Process ended without a verified output file.');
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
    return { method: 'shizuku', installLabel: 'Instant Install (Shizuku)', reinstallLabel: 'Reinstall (Shizuku)', hasSilent: true };
  }
  if (caps.rootAvailable) {
    return { method: 'root', installLabel: 'Instant Install (Root)', reinstallLabel: 'Reinstall (Root)', hasSilent: true };
  }
  return { method: 'system', installLabel: 'Install APK', reinstallLabel: 'Reinstall APK', hasSilent: false };
}

function renderBuildResult() {
  const result = hasCurrentBuildResult();
  const session = STATE.buildSession || {};
  const running = session.status === 'running';
  document.getElementById('postPatchHeroCard')?.classList.add('hidden');
  const hashNote = session.bundleHash
    ? ` (Bundle SHA-256: ${session.bundleHash.slice(0, 12)}… · ${session.bundleHashPinned ? 'source verified' : 'recorded locally'})`
    : '';
  setText('buildResultDetail', session.path ? `${session.path}${hashNote}` : 'APK is ready to save to your device.');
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
      setResultButtonState('btnResultMount', { visible: true, primary: !mounted, label: mounted ? 'Reinstall (Root)' : 'Mount APK (Root)' });
      setResultButtonState('btnResultZip', { visible: true, primary: false, label: 'Save ZIP module' });
      setResultButtonState('btnResultOpenApp', { visible: canLaunch && (mounted || caps.targetInstalled), primary: mounted && canLaunch, label: 'Open App' });
      if (pkgNote) {
        pkgNote.textContent = mounted
          ? `Root bind-mount active (${caps.rootManager || 'Root'}). Patched app is ready to open.`
          : `Root Mode (${caps.rootManager || 'Root'}) · Direct mount (bind-mount) or export ZIP module.`;
        pkgNote.classList.remove('hidden');
      }
    } else {
      setResultButtonState('btnResultMount', { visible: false });
      setResultButtonState('btnResultZip', { visible: true, primary: true, label: 'Save ZIP module' });
      setResultButtonState('btnResultOpenApp', { visible: false });
      if (pkgNote) {
        pkgNote.textContent = 'Root access was not detected on this device. Save the ZIP module to flash via Magisk, KernelSU, or APatch.';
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
      label: plan.hasSilent ? 'Uninstall Old & Instant Install' : 'Uninstall Old & Install',
    });
    setResultButtonState('btnResultOpenApp', {
      visible: canLaunch && installed,
      primary: installed && canLaunch && !hasSigConflict,
      label: 'Open App',
    });
    setResultButtonState('btnResultShizukuSetup', {
      visible: canInstallNative && !installed && !plan.hasSilent && (shizukuNeedsAuth || shizukuNeedsStart),
      primary: false,
      label: shizukuNeedsAuth ? 'Authorize Shizuku (Instant Install)' : 'Open Shizuku',
    });
    document.getElementById('btnResultSystemInstaller')?.classList.toggle('hidden', !(canInstallNative && plan.hasSilent && !hasSigConflict && window.RVXNativeBridge?.installApk));

    const alertBox = document.getElementById('heroMountAlert');
    if (alertBox && hasSigConflict) {
      const oldShort = sigInfo?.installedCertSha256 ? ` (${sigInfo.installedCertSha256.slice(0, 10)}…)` : '';
      const newShort = sigInfo?.apkCertSha256 ? ` (${sigInfo.apkCertSha256.slice(0, 10)}…)` : '';
      alertBox.textContent = `The new APK signature${newShort} differs from the installed version${oldShort}, so Android cannot update directly. Uninstall the old version first to avoid a conflict, or enable the Clone app patch to install side by side.`;
      alertBox.className = 'morphe-alert alert-warning';
      alertBox.classList.remove('hidden');
    }

    if (pkgNote) {
      if (hasSigConflict) {
        pkgNote.textContent = `Signature conflict on ${targetPkg} · Uninstall existing version before installing this APK.`;
      } else if (installed) {
        const verSuffix = caps.targetVersion ? ` v${caps.targetVersion}` : '';
        pkgNote.textContent = `Installed on device (${targetPkg}${verSuffix}) · Ready to open without extra modules.`;
      } else if (plan.method === 'shizuku') {
        pkgNote.textContent = 'Non-root Mode · Shizuku active — install standalone APK directly without system prompts.';
      } else if (plan.method === 'root') {
        pkgNote.textContent = `Non-root Mode · ${caps.rootManager || 'Root'} access detected — standalone APK can install silently without a module.`;
      } else {
        pkgNote.textContent = 'Non-root Mode · Standalone APK installs via Android without extra modules.';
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
    back.querySelector('span').textContent = running ? (STATE.engineMode === 'browser' ? 'Cancel process' : 'Process running') : 'Back to setup';
    back.disabled = running && STATE.engineMode !== 'browser';
  }
  const status = document.getElementById('screenProgress');
  if (status) status.dataset.buildState = session.status || 'idle';
  const badgeText = document.getElementById('progressStateBadgeText');
  if (badgeText) {
    badgeText.textContent = session.status === 'succeeded'
      ? 'Completed'
      : (session.status === 'failed' || session.status === 'cancelled'
        ? 'Failed'
        : (running ? (STATE.buildSession?.phase === 'patching' ? 'Running' : 'Preparing') : 'Ready'));
  }
  if (session.status === 'succeeded') {
    setText('progressProcessTitle', 'Build completed');
  } else if (session.status === 'failed') {
    setText('progressProcessTitle', 'Build failed');
    if (STATE.preReleasePatches && typeof openSmartRecoveryModal === 'function' && session.error) {
      try {
        openSmartRecoveryModal({ error: session.error, details: (STATE.logHistory || []).slice(-10).map(e => e.text).join('\n') });
      } catch (_) {}
    }
  } else if (session.status === 'cancelled') {
    setText('progressProcessTitle', 'Build cancelled');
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
    failBuildSession('Process cancelled. Your configuration is still preserved.', 'cancelled');
    setText('progressStatusSub', 'Cancelled');
    return;
  }
  goToWizardStep(8);
  switchScreen('wizard');
}

function getBuildAvailability() {
  if (STATE.daemonOnline && STATE.engineMode === 'local') {
    if (STATE.daemonStatus?.is_patching && STATE.buildSession.status !== 'running') return { ready: false, message: 'The device is still running a patch job. Wait for it to finish before starting another.' };
    return { ready: true, message: '' };
  }
  if (STATE.portableEngineManifest?.available !== true) return {
    ready: false,
    message: 'Builds are not available in this browser yet. You can save your configuration, then use the app or module WebUI on a supported device.'
  };
  const source = STATE.sources.find(item => item.id === STATE.currentSource);
  if (source && STATE.patchTag) {
    const capability = RVX_LOCAL_ENGINE.resolveReleaseCapability(source, STATE.selectedRelease || getSelectedSourceRelease());
    if (!capability.portable.available) return { ready: false, message: 'This release requires the native engine. Save your configuration and open it in the app or module WebUI.' };
  }
  return { ready: true, message: '' };
}

function renderRuntimeAvailability() {
  const notice = document.getElementById('wizardRuntimeNotice');
  if (!notice || !STATE.runtimeCapabilities) return;
  const availability = getBuildAvailability();
  notice.classList.toggle('hidden', availability.ready || STATE.wizardStep === 8);
  setText('wizardRuntimeNoticeText', availability.ready ? '' : 'Configuration mode. Building requires the app or module WebUI; your selections can still be saved.');
}

function updatePresetPresentation() {
  const labels = { balanced: 'Recommended', minimal: 'Minimal', power: 'Full' };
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
    catch (error) { showRvxToast(`File not saved: ${error.message}`); }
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
    const btn = document.getElementById('btnResultInstallApk');
    const targetPkg = STATE.buildSession.outputPackage || '';
    const caps = readInstallCapabilities(targetPkg);
    const plan = resolveNonRootInstallPlan(caps);
    try {
      if (plan.hasSilent && typeof window.RVXNativeBridge?.installApkSmart === 'function') {
        if (btn) btn.disabled = true;
        setInstallFeedback(plan.method === 'shizuku' ? 'Installing APK silently via Shizuku…' : 'Installing APK silently via root access…');
        window.RVXNativeBridge.installApkSmart(STATE.buildSession.path, targetPkg, plan.method);
        return;
      }
      if (window.RVXNativeBridge?.installApk) {
        window.RVXNativeBridge.installApk(STATE.buildSession.path);
        setInstallFeedback('Android system installer opened. Once finished, tap Open App.');
      }
    } catch (error) {
      if (btn) btn.disabled = false;
      showRvxToast(`Could not open installer: ${error.message}`);
    }
  });
  document.getElementById('btnResultReplaceConflict')?.addEventListener('click', () => {
    if (!hasCurrentBuildResult() || !STATE.buildSession.path) return;
    const btn = document.getElementById('btnResultReplaceConflict');
    const targetPkg = STATE.buildSession.outputPackage || '';
    const caps = readInstallCapabilities(targetPkg);
    const plan = resolveNonRootInstallPlan(caps);
    try {
      if (typeof window.RVXNativeBridge?.replaceConflictingApk === 'function') {
        if (btn && plan.hasSilent) btn.disabled = true;
        setInstallFeedback(
          plan.hasSilent
            ? 'Uninstalling old version & installing new APK…'
            : 'Follow the uninstall prompt, then the Android installer will open automatically.'
        );
        window.RVXNativeBridge.replaceConflictingApk(STATE.buildSession.path, targetPkg, plan.method);
      }
    } catch (error) {
      if (btn) btn.disabled = false;
      showRvxToast(`Failed to uninstall existing version: ${error.message}`);
    }
  });
  document.getElementById('btnResultSystemInstaller')?.addEventListener('click', () => {
    if (!hasCurrentBuildResult() || !STATE.buildSession.path || !window.RVXNativeBridge?.installApk) return;
    try {
      window.RVXNativeBridge.installApk(STATE.buildSession.path);
      setInstallFeedback('Android system installer opened.');
    } catch (error) { showRvxToast(`Could not open installer: ${error.message}`); }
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
      setInstallFeedback(detail.message || 'APK installed successfully.', 'text-success');
    } else if (detail.signatureConflict) {
      if (STATE.buildSession) STATE.buildSession.signatureConflict = true;
      setInstallFeedback('New APK signature differs from installed version (package conflict). Tap Uninstall Old & Install.', 'text-danger');
    } else if (!detail.ok && detail.fallbackOpened) {
      setInstallFeedback(`Instant install unavailable (${detail.message || 'redirected'}). System installer opened.`, '');
    } else if (!detail.ok && detail.message) {
      setInstallFeedback(`Installation failed: ${detail.message}`, 'text-danger');
    }
    renderBuildResult();
  });
  window.addEventListener('rvx:shizuku_permission', event => {
    if (event?.detail?.granted) showRvxToast('Shizuku permission granted. Ready for instant install!');
    if (hasCurrentBuildResult()) renderBuildResult();
  });
  window.addEventListener('rvx:app_resumed', () => {
    if (hasCurrentBuildResult()) renderBuildResult();
  });
  document.getElementById('btnResultOpenApp')?.addEventListener('click', () => {
    const pkg = STATE.buildSession?.outputPackage || (STATE.targetMode === 'root' ? STATE.currentApp?.packageName : '');
    if (!pkg || !window.RVXNativeBridge?.launchApp) return;
    const launched = window.RVXNativeBridge.launchApp(pkg);
    if (!launched) showRvxToast(`App ${pkg} is not installed on this device.`);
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
  document.getElementById('btnOpenManualStockUrl')?.addEventListener('click', event => {
    const url = event.currentTarget?.dataset?.url || '';
    if (!/^https:\/\//i.test(url)) return;
    if (typeof openExternalStockUrl === 'function') openExternalStockUrl(url);
    else if (window.RVXNativeBridge?.openBrowser) window.RVXNativeBridge.openBrowser(url);
    else window.open(url, '_blank', 'noopener,noreferrer');
  });
  document.getElementById('inputImportLocalStockApk')?.addEventListener('change', async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !STATE.daemonOnline) return;
    const btn = document.getElementById('btnImportLocalStockApk');
    const label = btn?.querySelector('span');
    if (label) label.textContent = 'Saving APK to cache…';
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
      if (typeof showRvxToast === 'function') showRvxToast(`Clean APK v${data.version} saved! Ready to patch.`);
      if (typeof invalidateWizardReview === 'function') invalidateWizardReview();
      switchScreen('wizard');
      goToWizardStep(8);
    } catch (error) {
      if (typeof showRvxToast === 'function') showRvxToast(`Failed to load APK: ${error.message}`);
    } finally {
      if (label) label.textContent = 'Pick APK / Bundle from device';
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
  const modalObserver = new MutationObserver(updateModals);
  document.querySelectorAll('.modal-overlay').forEach(modal => {
    modalObserver.observe(modal, { attributes: true, attributeFilter: ['class'] });
  });
  window.addEventListener('rvx:app_resumed', () => {
    const picker = document.getElementById('storageBrowserModal');
    if (!picker || picker.classList.contains('hidden')) {
      setTimeout(() => {
        if (typeof window.rvxResetPendingFolderRequest === 'function') window.rvxResetPendingFolderRequest();
      }, 1500);
    }
  });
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
