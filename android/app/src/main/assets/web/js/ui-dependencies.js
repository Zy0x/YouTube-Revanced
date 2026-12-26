/* Structured preparation events are separate from actual patch execution. */
function setBuildPhaseStepper(stage) {
  const order = ['resources', 'patch', 'sign', 'output'];
  const activeIdx = order.indexOf(stage);
  document.querySelectorAll('#progressPhaseStepper [data-phase-step]').forEach(el => {
    const key = el.getAttribute('data-phase-step');
    const idx = order.indexOf(key);
    el.classList.remove('is-pending', 'is-active', 'is-done', 'is-failed');
    if (stage === 'failed') {
      el.classList.add(idx === activeIdx || (activeIdx < 0 && idx === 0) ? 'is-failed' : 'is-pending');
    } else if (stage === 'done') {
      el.classList.add('is-done');
    } else if (activeIdx >= 0) {
      if (idx < activeIdx) el.classList.add('is-done');
      else if (idx === activeIdx) el.classList.add('is-active');
      else el.classList.add('is-pending');
    } else {
      el.classList.add('is-pending');
    }
  });
}

function formatDependencyBytes(bytes) {
  if (typeof formatDownloadBytes === 'function') return formatDownloadBytes(bytes);
  const n = Number(bytes || 0);
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  if (n >= 1024 * 1024 * 1024) return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}

function renderBuildDependencies() {
  const list = document.getElementById('buildDependencyList');
  if (!list) return;
  const isReseam = typeof getActivePatchEngine === 'function' && getActivePatchEngine() === 'reseam';
  const labels = isReseam
    ? { apk: 'Stock APK', cli: 'Reseam Engine', bundle: 'Patch bundle' }
    : { apk: 'Stock APK', java: 'Java Runtime', cli: 'Morphe Engine', bundle: 'Patch bundle' };
  const states = { waiting: 'Waiting', checking: 'Checking', preparing: 'Preparing', downloading: 'Downloading', retrying: 'Retrying', invalid: 'Issue', ready: 'Verified', failed: 'Failed' };
  const rows = Object.entries(labels);
  const progressMap = STATE.buildSession?.downloadProgress || {};
  list.innerHTML = rows.map(([key, label]) => {
    const phase = STATE.buildSession?.resources?.[key] || 'waiting';
    const prog = progressMap[key];
    const received = Number(prog?.received || 0);
    const total = Number(prog?.total || 0);
    const hasProgressBar = phase === 'downloading' || (prog && (received > 0 || total > 0));
    const knownPct = total > 0 ? Math.min(100, Math.max(0, Math.round((received / total) * 100))) : 0;
    const fillPct = phase === 'ready' ? 100 : knownPct;
    const isIndeterminate = phase === 'downloading' && total <= 0;

    let statusText = states[phase] || phase;
    if (phase === 'downloading') {
      if (received > 0 && total > 0) statusText = `${knownPct}% · ${formatDependencyBytes(received)} / ${formatDependencyBytes(total)}`;
      else if (received > 0) statusText = `Downloading · ${formatDependencyBytes(received)}`;
    } else if (phase === 'ready' && prog && received > 0) {
      statusText = `Verified · ${formatDependencyBytes(total || received)}`;
    }

    const barHtml = hasProgressBar
      ? `<div class="dep-progress-track" aria-hidden="true"><div class="dep-progress-fill${isIndeterminate ? ' is-indeterminate' : ''}" style="width:${isIndeterminate ? 40 : fillPct}%"></div></div>`
      : '';
    return `<li data-state="${escapeHtml(phase)}" data-dep="${escapeHtml(key)}"><div class="dep-row-main"><span class="dep-label"><span class="dep-dot" aria-hidden="true"></span>${label}</span><strong>${escapeHtml(statusText)}</strong></div>${barHtml}</li>`;
  }).join('');
  const badge = document.getElementById('buildDependencyBadge');
  if (badge) {
    const values = rows.map(([k]) => STATE.buildSession?.resources?.[k] || 'waiting');
    badge.classList.remove('is-ready', 'is-error');
    if (values.some(v => v === 'failed' || v === 'invalid')) {
      badge.textContent = 'Stopped';
      badge.classList.add('is-error');
    } else if (values.every(v => v === 'ready')) {
      badge.textContent = 'All ready';
      badge.classList.add('is-ready');
    } else {
      badge.textContent = 'Checking';
    }
  }
}

function updateDependencyDownloadProgress(label, received, total) {
  const key = label === 'jre' ? 'java' : label;
  if (!key || !STATE.buildSession) return;
  STATE.buildSession.resources ||= {};
  STATE.buildSession.downloadProgress ||= {};
  if (STATE.buildSession.resources[key] !== 'ready') {
    STATE.buildSession.resources[key] = 'downloading';
  }
  STATE.buildSession.downloadProgress[key] = {
    received: Math.max(0, Number(received || 0)),
    total: Math.max(0, Number(total || 0))
  };
  renderBuildDependencies();
}

function setProgressFocusStage(stage) {
  const safeStage = ['resources', 'patch', 'result', 'failure'].includes(stage) ? stage : 'resources';
  if (STATE.buildSession) STATE.buildSession.activeStageView = safeStage;
  const screen = document.getElementById('screenProgress');
  if (screen) screen.dataset.stageView = safeStage;

  const depPanel = document.getElementById('buildDependencyPanel');
  const logCard = document.getElementById('progressTerminalCard');
  const resultPanel = document.getElementById('buildResultPanel');
  const failurePanel = document.getElementById('buildFailurePanel');
  const backResultBtn = document.getElementById('btnLogBackToResult');

  const showDeps = safeStage === 'resources' || (safeStage === 'failure' && !STATE.buildSession?.resourcesAllReady);
  depPanel?.classList.toggle('hidden', !showDeps);
  logCard?.classList.toggle('hidden', safeStage !== 'patch');
  resultPanel?.classList.toggle('hidden', safeStage !== 'result');
  failurePanel?.classList.toggle('hidden', safeStage !== 'failure');

  const status = STATE.buildSession?.status;
  if (backResultBtn) {
    const canReturn = ['succeeded', 'failed', 'cancelled'].includes(status);
    backResultBtn.classList.toggle('hidden', !(safeStage === 'patch' && canReturn));
    backResultBtn.textContent = status === 'succeeded' ? '← Back to results' : '← Back to review';
  }
}

function showProgressTerminalAfterResourcesReady() {
  if (!STATE.buildSession) STATE.buildSession = {};
  STATE.buildSession.resourcesAllReady = true;
  if (STATE.buildSession.status === 'running') {
    setProgressFocusStage('patch');
  } else {
    document.getElementById('buildDependencyPanel')?.classList.add('hidden');
  }
}

function resetBuildDependencies() {
  STATE.buildSession.phase = 'preparing';
  STATE.buildSession.resourcesAllReady = false;
  STATE.buildSession.resources = {};
  STATE.buildSession.downloadProgress = {};
  STATE.buildSession.patchStats = { applied: 0, skipped: 0, failed: 0, total: 0 };
  const isReseam = typeof getActivePatchEngine === 'function' && getActivePatchEngine() === 'reseam';
  setText('progressProcessTitle', 'Checking source readiness');
  setText('progressStateBadgeText', 'Checking');
  setText('buildDependencyTitle', 'Resource readiness');
  setText(
    'buildDependencyDetail',
    isReseam
      ? 'Verifying stock APK, Reseam engine, and bundle before patching starts.'
      : 'Verifying stock APK, Java, Morphe engine, and bundle before patching starts.'
  );
  document.getElementById('progressTelemetryRow')?.classList.add('hidden');
  setText('telemetryAppliedCount', '0');
  setText('telemetrySkippedCount', '0');
  setText('telemetryFailedCount', '0');
  setBuildPhaseStepper('resources');
  renderBuildDependencies();
  document.getElementById('btnImportLocalStockApk')?.classList.add('hidden');
  const manualBtn = document.getElementById('btnOpenManualStockUrl');
  if (manualBtn) {
    manualBtn.classList.add('hidden');
    if (manualBtn.dataset) manualBtn.dataset.url = '';
  }
  setProgressFocusStage('resources');
}

function processDependencyEvent(line) {
  if (line.startsWith('DEPENDENCY_STATUS|')) {
    const [, kind, phase, ...detail] = line.split('|');
    const key = kind === 'jre' ? 'java' : kind;
    STATE.buildSession.resources ||= {};
    STATE.buildSession.resources[key] = phase;
    renderBuildDependencies();
    setText('buildDependencyDetail', detail.join('|'));
    setText('progressStatusSub', detail.join('|'));
    appendTerminalLog(detail.join('|'), phase === 'invalid' ? '!' : 'I');
    return true;
  }
  if (line.startsWith('BUNDLE_PROVENANCE|')) {
    const [, sha256 = '', pinnedRaw = 'false'] = line.split('|');
    const pinned = pinnedRaw === 'true';
    STATE.buildSession.bundleHash = sha256;
    STATE.buildSession.bundleHashPinned = pinned;
    appendTerminalLog(
      pinned
        ? `Bundle SHA-256 integrity verified (${sha256.slice(0, 12)}…).`
        : `Bundle SHA-256 hash recorded locally (${sha256.slice(0, 12)}… · source did not provide a hash).`,
      'I'
    );
    return true;
  }
  if (line.startsWith('BUILD_PROVENANCE|')) {
    const provPath = line.slice('BUILD_PROVENANCE|'.length).trim();
    STATE.buildSession.provenancePath = provPath;
    if (provPath) appendTerminalLog(`Build provenance saved: ${provPath}`, 'I');
    return true;
  }
  if (line.startsWith('FAILED_LOG_PATH|')) {
    const failLogPath = line.slice('FAILED_LOG_PATH|'.length).trim();
    if (failLogPath) {
      STATE.buildSession.failedLogPath = failLogPath;
      appendTerminalLog(`Failure log saved: ${failLogPath}`, 'E');
    }
    return true;
  }
  if (line.startsWith('DEPENDENCIES_READY|')) {
    STATE.buildSession.phase = 'prepared';
    showProgressTerminalAfterResourcesReady();
    setLocalBuildProgress(35, 'All resources verified');
    setText('progressProcessTitle', 'Preparing patch engine');
    setText('buildDependencyDetail', 'All resources verified. Patch engine is ready to run.');
    setBuildPhaseStepper('patch');
    return true;
  }
  if (line.startsWith('PIPELINE_STAGE|patch|')) {
    STATE.buildSession.phase = 'patching';
    showProgressTerminalAfterResourcesReady();
    setText('progressProcessTitle', 'Applying patches');
    setText('progressStateBadgeText', 'Running');
    setBuildPhaseStepper('patch');
    setLocalBuildProgress(40, 'Applying patch features');
    return true;
  }
  if (line.startsWith('DEPENDENCY_ERROR|')) {
    let issue;
    try { issue = JSON.parse(line.slice(17)); } catch (_) { issue = { message: line }; }
    const diagnosis = RVX_UI.failureDiagnosis(issue);
    STATE.buildSession.resourcesAllReady = false;
    STATE.buildSession.resources ||= {};
    if (diagnosis.dependency) STATE.buildSession.resources[diagnosis.dependency] = 'failed';
    failBuildSession(diagnosis.message);
    renderBuildDependencies();
    setProgressFocusStage('failure');
    setText('buildDependencyTitle', 'Resources not ready');
    setText('buildDependencyDetail', 'Preparation stopped on the item highlighted above.');
    setText('progressStatusSub', STATE.buildSession.phase === 'patching' ? 'Process stopped. Check the cause.' : 'Resource preparation stopped. Patching has not started.');
    document.getElementById('btnImportLocalStockApk')?.classList.toggle('hidden', !(diagnosis.dependency === 'apk' && STATE.daemonOnline && STATE.engineMode === 'local'));
    const manualBtn = document.getElementById('btnOpenManualStockUrl');
    if (manualBtn) {
      const safeUrl = diagnosis.dependency === 'apk' && diagnosis.manualDownloadUrl && /^https:\/\//i.test(diagnosis.manualDownloadUrl)
        ? diagnosis.manualDownloadUrl
        : '';
      manualBtn.classList.toggle('hidden', !safeUrl);
      if (manualBtn.dataset) manualBtn.dataset.url = safeUrl;
    }
    window.RVXNativeBridge?.setKeepScreenOn?.(false);
    STATE.eventSource?.close();
    return true;
  }
  return false;
}
