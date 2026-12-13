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

function renderBuildDependencies() {
  const list = document.getElementById('buildDependencyList');
  if (!list) return;
  const isReseam = typeof getActivePatchEngine === 'function' && getActivePatchEngine() === 'reseam';
  const labels = isReseam
    ? { apk: 'APK asli', cli: 'Mesin Reseam', bundle: 'Bundle patch' }
    : { apk: 'APK asli', java: 'Java Runtime', cli: 'Mesin Morphe', bundle: 'Bundle patch' };
  const states = { waiting: 'Menunggu', checking: 'Memeriksa', preparing: 'Menyiapkan', downloading: 'Mengunduh', retrying: 'Mengulang', invalid: 'Bermasalah', ready: 'Terverifikasi', failed: 'Gagal' };
  const rows = Object.entries(labels);
  list.innerHTML = rows.map(([key, label]) => {
    const phase = STATE.buildSession?.resources?.[key] || 'waiting';
    return `<li data-state="${escapeHtml(phase)}"><span class="dep-label"><span class="dep-dot" aria-hidden="true"></span>${label}</span><strong>${states[phase] || phase}</strong></li>`;
  }).join('');
  const badge = document.getElementById('buildDependencyBadge');
  if (badge) {
    const values = rows.map(([k]) => STATE.buildSession?.resources?.[k] || 'waiting');
    badge.classList.remove('is-ready', 'is-error');
    if (values.some(v => v === 'failed' || v === 'invalid')) {
      badge.textContent = 'Terhenti';
      badge.classList.add('is-error');
    } else if (values.every(v => v === 'ready')) {
      badge.textContent = 'Semua siap';
      badge.classList.add('is-ready');
    } else {
      badge.textContent = 'Memeriksa';
    }
  }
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
    backResultBtn.textContent = status === 'succeeded' ? '← Kembali ke hasil' : '← Kembali ke ringkasan';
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
  STATE.buildSession.patchStats = { applied: 0, skipped: 0, failed: 0, total: 0 };
  const isReseam = typeof getActivePatchEngine === 'function' && getActivePatchEngine() === 'reseam';
  setText('progressProcessTitle', 'Memeriksa kesiapan source');
  setText('progressStateBadgeText', 'Memeriksa');
  setText('buildDependencyTitle', 'Kesiapan resource');
  setText(
    'buildDependencyDetail',
    isReseam
      ? 'Memverifikasi APK asli, mesin Reseam, dan bundle sebelum patching dimulai.'
      : 'Memverifikasi APK asli, Java, mesin Morphe, dan bundle sebelum patching dimulai.'
  );
  document.getElementById('progressTelemetryRow')?.classList.add('hidden');
  setText('telemetryAppliedCount', '0');
  setText('telemetrySkippedCount', '0');
  setText('telemetryFailedCount', '0');
  setBuildPhaseStepper('resources');
  renderBuildDependencies();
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
        ? `Integritas bundle SHA-256 terverifikasi (${sha256.slice(0, 12)}…).`
        : `Hash SHA-256 bundle dicatat lokal (${sha256.slice(0, 12)}… · sumber belum menyertakan hash).`,
      'I'
    );
    return true;
  }
  if (line.startsWith('BUILD_PROVENANCE|')) {
    const provPath = line.slice('BUILD_PROVENANCE|'.length).trim();
    STATE.buildSession.provenancePath = provPath;
    if (provPath) appendTerminalLog(`Rekam jejak build disimpan: ${provPath}`, 'I');
    return true;
  }
  if (line.startsWith('DEPENDENCIES_READY|')) {
    STATE.buildSession.phase = 'prepared';
    showProgressTerminalAfterResourcesReady();
    setLocalBuildProgress(35, 'Seluruh resource terverifikasi');
    setText('progressProcessTitle', 'Menyiapkan mesin patch');
    setText('buildDependencyDetail', 'Seluruh resource lolos pemeriksaan. Mesin build siap dijalankan.');
    setBuildPhaseStepper('patch');
    return true;
  }
  if (line.startsWith('PIPELINE_STAGE|patch|')) {
    STATE.buildSession.phase = 'patching';
    showProgressTerminalAfterResourcesReady();
    setText('progressProcessTitle', 'Menerapkan patch');
    setText('progressStateBadgeText', 'Berjalan');
    setBuildPhaseStepper('patch');
    setLocalBuildProgress(40, 'Menerapkan fitur patch');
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
    setText('buildDependencyTitle', 'Resource belum siap');
    setText('buildDependencyDetail', 'Persiapan berhenti pada berkas yang ditandai di atas.');
    setText('progressStatusSub', STATE.buildSession.phase === 'patching' ? 'Proses terhenti. Periksa penyebabnya.' : 'Persiapan resource terhenti. Patch belum dimulai.');
    document.getElementById('btnImportLocalStockApk')?.classList.toggle('hidden', !(diagnosis.dependency === 'apk' && STATE.daemonOnline && STATE.engineMode === 'local'));
    window.RVXNativeBridge?.setKeepScreenOn?.(false);
    STATE.eventSource?.close();
    return true;
  }
  return false;
}
