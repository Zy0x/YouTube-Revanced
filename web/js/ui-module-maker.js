/* ==========================================================================
   RVext Patcher — Module Maker (*-RVext, Dynamic module.prop, Multi-App ZIP)
   ========================================================================== */

(() => {
  const DEFAULT_UPDATE_JSON =
    'https://raw.githubusercontent.com/Zy0x/YouTube-Revanced/main/update.json';

  const MM_STATE = {
    candidates: [],
    selectedPaths: new Set(),
    defaults: { versionCode: todayVersionCode(), date: todayIsoDate(), updateJsonUrl: DEFAULT_UPDATE_JSON },
    savedConfig: {},
    dirtyPropFields: new Set(),
  };

  function todayYmd() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return { y, m, day };
  }

  function todayVersionCode() {
    const { y, m, day } = todayYmd();
    return Number(`${y}${m}${day}`);
  }

  function todayIsoDate() {
    const { y, m, day } = todayYmd();
    return `${y}-${m}-${day}`;
  }

  function shortLabelForPackage(pkg) {
    switch (pkg) {
      case 'com.google.android.youtube': return 'YouTube';
      case 'com.google.android.apps.youtube.music': return 'YTMusic';
      case 'com.reddit.frontpage': return 'Reddit';
      case 'com.twitter.android': return 'X';
      case 'com.zhiliaoapp.musically':
      case 'com.ss.android.ugc.trill': return 'TikTok';
      case 'com.instagram.android': return 'Instagram';
      case 'com.spotify.music': return 'Spotify';
      default: {
        const tail = String(pkg || 'App').split('.').pop() || 'App';
        return tail.replace(/[^a-zA-Z0-9_-]/g, '') || 'App';
      }
    }
  }

  function daemonBase() {
    return typeof STATE !== 'undefined' && STATE?.daemonUrl ? STATE.daemonUrl : '';
  }

  async function ensureModuleDaemonReady() {
    if (typeof STATE !== 'undefined' && STATE?.daemonOnline) return true;
    if (typeof checkDaemonStatus === 'function') {
      try { await checkDaemonStatus(); } catch (_) {}
    }
    return Boolean(typeof STATE !== 'undefined' && STATE?.daemonOnline);
  }

  function getSelectedCandidates() {
    const chosen = MM_STATE.candidates.filter(c => MM_STATE.selectedPaths.has(c.path));
    if (chosen.length > 0) return chosen;
    const sessionPath = typeof STATE !== 'undefined' ? (STATE.buildSession?.path || STATE.lastOutputApkPath) : '';
    if (sessionPath) {
      const pkg = STATE?.buildSession?.outputPackage || STATE?.buildSession?.package || STATE?.currentApp?.packageName || 'com.google.android.youtube';
      const ver = STATE?.currentVersion || STATE?.buildSession?.version || '';
      const activeEngine = typeof getActivePatchEngine === 'function'
        ? getActivePatchEngine()
        : (STATE?.currentSourceFormat || 'morphe');
      return [{
        path: sessionPath,
        fileName: sessionPath.split('/').pop() || 'patched.apk',
        package: pkg,
        version: ver,
        label: shortLabelForPackage(pkg),
        source: STATE?.currentSource || '',
        tag: STATE?.patchTag || STATE?.currentTag || '',
        engine: activeEngine === 'reseam' ? 'Reseam' : 'Morphe',
      }];
    }
    return [];
  }

  function sanitizeOneLine(val) {
    return String(val || '').replace(/[\r\n]+/g, ' ').trim();
  }

  function renderDescriptionTokens(template, selected, verText) {
    const first = selected[0] || {};
    const appsJoined = selected.map(s => `${s.label || shortLabelForPackage(s.package)} v${s.version || '?'}`).join(', ') || 'App';
    const primaryLabel = selected.length > 1 ? `Multi-App (${selected.length})` : (first.label || shortLabelForPackage(first.package || ''));
    const verClean = String(verText || first.version || '').replace(/^v/i, '');
    return sanitizeOneLine(template)
      .replaceAll('{apps}', appsJoined)
      .replaceAll('{app}', primaryLabel)
      .replaceAll('{version}', verClean || 'latest')
      .replaceAll('{source}', first.source || (typeof STATE !== 'undefined' ? STATE.currentSource : '') || 'RVext')
      .replaceAll('{tag}', first.tag || (typeof STATE !== 'undefined' ? STATE.patchTag : '') || 'latest')
      .replaceAll('{engine}', first.engine || 'Native')
      .replaceAll('{patch_count}', String(first.patchCount || '-'))
      .replaceAll('{date}', MM_STATE.defaults.date || todayIsoDate());
  }

  function readFormConfig() {
    const getVal = id => (document.getElementById(id)?.value || '').trim();
    const getChecked = (id, defVal = true) => {
      const el = document.getElementById(id);
      return el ? Boolean(el.checked) : defVal;
    };
    const vcRaw = Number.parseInt(getVal('mmVersionCode'), 10);
    const extraRaw = getVal('mmExtraExclude')
      .split(/[\s,;]+/)
      .map(s => s.trim())
      .filter(s => /^[A-Za-z0-9_.]+$/.test(s));

    return {
      moduleId: getVal('mmModuleId') || null,
      moduleName: getVal('mmModuleName') || null,
      version: getVal('mmVersion') || null,
      versionSuffix: getVal('mmVersionSuffix') || null,
      versionCode: Number.isFinite(vcRaw) && vcRaw > 0 ? vcRaw : (MM_STATE.defaults.versionCode || todayVersionCode()),
      author: getVal('mmAuthor') || null,
      description: getVal('mmDescription') || null,
      updateJsonUrl: getVal('mmUpdateJsonUrl'),
      includeStockApk: getChecked('mmIncludeStock', true),
      playStoreExcludeMode: document.getElementById('mmPlayStoreMode')?.value || 'auto',
      extraExcludePackages: extraRaw,
      notifyOnBoot: getChecked('mmNotifyBoot', true),
      autoLaunchAfterFlash: getChecked('mmAutoLaunch', true),
      generateUpdateJson: getChecked('mmGenUpdateJson', false),
    };
  }

  function syncDefaultFieldsFromSelection() {
    const selected = getSelectedCandidates();
    const multi = selected.length > 1;
    const first = selected[0];
    const autoId = multi ? 'Suite-RVext' : (first ? `${shortLabelForPackage(first.package)}-RVext` : 'YouTube-RVext');
    const autoName = multi ? 'RVext Multi-App Suite' : (first ? `${shortLabelForPackage(first.package)} RVext` : 'YouTube RVext');
    const autoVer = multi
      ? `v${(MM_STATE.defaults.date || todayIsoDate()).replaceAll('-', '.')}`
      : (first?.version ? `v${String(first.version).replace(/^v/i, '')}` : '');

    const savedMatchesCurrentApp = !multi && first && (
      (MM_STATE.savedConfig.moduleId && MM_STATE.savedConfig.moduleId === autoId) ||
      (MM_STATE.savedConfig.targetPackage && MM_STATE.savedConfig.targetPackage === first.package)
    );
    if (!MM_STATE.dirtyPropFields.has('mmModuleId')) {
      const el = document.getElementById('mmModuleId');
      if (el) el.value = savedMatchesCurrentApp && MM_STATE.savedConfig.moduleId ? MM_STATE.savedConfig.moduleId : autoId;
    }
    if (!MM_STATE.dirtyPropFields.has('mmModuleName')) {
      const el = document.getElementById('mmModuleName');
      if (el) el.value = savedMatchesCurrentApp && MM_STATE.savedConfig.moduleName ? MM_STATE.savedConfig.moduleName : autoName;
    }
    if (!MM_STATE.dirtyPropFields.has('mmVersion')) {
      const el = document.getElementById('mmVersion');
      if (el) el.value = autoVer;
    }

    const rootBtn = document.getElementById('btnMmInstallRoot');
    if (rootBtn) {
      let nativeRoot = false;
      try {
        const bridge = window.RVXNativeBridge;
        if (typeof bridge?.getInstallCapabilities === 'function') {
          const rawCaps = bridge.getInstallCapabilities(first?.package || '');
          const parsedCaps = typeof rawCaps === 'string' ? JSON.parse(rawCaps || '{}') : rawCaps;
          nativeRoot = Boolean(parsedCaps?.rootAvailable);
        }
        if (!nativeRoot && typeof bridge?.isRootAvailable === 'function') {
          nativeRoot = Boolean(bridge.isRootAvailable());
        }
      } catch (_) {}
      const hasRoot = Boolean(
        nativeRoot ||
        STATE?.daemonStatus?.root_available === true ||
        STATE?.daemonStatus?.root_installer_available === true ||
        STATE?.systemInfo?.root_available
      );
      rootBtn.classList.toggle('hidden', !(hasRoot && selected.length === 1));
    }
    updateModulePropPreview();
  }

  function updateModulePropPreview() {
    const preview = document.getElementById('mmPropPreview');
    if (!preview) return;
    const selected = getSelectedCandidates();
    const cfg = readFormConfig();
    const suffix = cfg.versionSuffix ? `-${cfg.versionSuffix.replace(/^-+/, '')}` : '';
    const rawVer = cfg.version || 'v1.0.0';
    const fullVer = rawVer.endsWith(suffix) || !suffix ? rawVer : `${rawVer}${suffix}`;
    const descTemplate = cfg.description || (
      selected.length > 1
        ? 'RVext Multi-App Module: {apps} · Auto bind-mount & Play Store Guard'
        : '{app} v{version} · Source {source} ({tag}) · Engine {engine} · Bind-mount & Play Store Guard by RVext Patcher'
    );
    const renderedDesc = renderDescriptionTokens(descTemplate, selected, fullVer);
    const lines = [
      `id=${cfg.moduleId || 'YouTube-RVext'}`,
      `name=${cfg.moduleName || 'YouTube RVext'}`,
      `version=${fullVer}`,
      `versionCode=${cfg.versionCode}`,
      `author=${cfg.author || 'RVext Patcher'}`,
      `description=${renderedDesc}`,
    ];
    if (cfg.updateJsonUrl) lines.push(`updateJson=${cfg.updateJsonUrl}`);
    preview.textContent = lines.join('\n');
  }

  function renderCandidatesList() {
    const host = document.getElementById('mmCandidatesList');
    if (!host) return;
    const list = MM_STATE.candidates;
    if (!list.length) {
      host.innerHTML = '<div class="mm-empty-note">No patched APKs found in the Output folder yet. Use the active build output or patch an app first.</div>';
      return;
    }
    host.innerHTML = '';
    for (const item of list) {
      const row = document.createElement('label');
      row.className = 'mm-candidate-item';
      const checked = MM_STATE.selectedPaths.has(item.path);
      const mb = item.bytes ? `${(item.bytes / (1024 * 1024)).toFixed(1)} MB` : '';
      const modeTag = item.isRoot ? 'Root' : 'Non-Root';
      const stockBadge = item.hasStockCache ? 'Stock APK ready' : 'No stock APK';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = checked;
      cb.addEventListener('change', () => {
        if (cb.checked) MM_STATE.selectedPaths.add(item.path);
        else MM_STATE.selectedPaths.delete(item.path);
        syncDefaultFieldsFromSelection();
      });

      const meta = document.createElement('div');
      meta.className = 'mm-candidate-meta';
      const title = document.createElement('strong');
      title.textContent = `${item.label || item.package} v${item.version}`;
      const sub = document.createElement('small');
      sub.textContent = `${item.fileName} · ${modeTag}${mb ? ` · ${mb}` : ''} · ${stockBadge}`;
      meta.append(title, sub);

      row.append(cb, meta);
      host.appendChild(row);
    }
  }

  function populateFormFromConfig(cfg) {
    MM_STATE.savedConfig = cfg || {};
    MM_STATE.dirtyPropFields.clear();
    const setVal = (id, v) => {
      const el = document.getElementById(id);
      if (el && v !== undefined && v !== null) el.value = String(v);
    };
    const setChk = (id, v, defVal) => {
      const el = document.getElementById(id);
      if (el) el.checked = v !== undefined && v !== null ? Boolean(v) : defVal;
    };
    setVal('mmVersionSuffix', cfg.versionSuffix || '');
    setVal('mmVersionCode', cfg.versionCode || MM_STATE.defaults.versionCode || todayVersionCode());
    setVal('mmAuthor', cfg.author || 'RVext Patcher');
    setVal('mmDescription', cfg.description || '');
    setVal('mmUpdateJsonUrl', cfg.updateJsonUrl !== undefined && cfg.updateJsonUrl !== null ? cfg.updateJsonUrl : DEFAULT_UPDATE_JSON);
    setVal('mmExtraExclude', Array.isArray(cfg.extraExcludePackages) ? cfg.extraExcludePackages.join(' ') : '');
    const psSelect = document.getElementById('mmPlayStoreMode');
    if (psSelect) psSelect.value = cfg.playStoreExcludeMode || 'auto';
    setChk('mmIncludeStock', cfg.includeStockApk, true);
    setChk('mmNotifyBoot', cfg.notifyOnBoot, true);
    setChk('mmAutoLaunch', cfg.autoLaunchAfterFlash, true);
    setChk('mmGenUpdateJson', cfg.generateUpdateJson, false);
    syncDefaultFieldsFromSelection();
  }

  function setModuleMakerStatus(text, tone = '') {
    const el = document.getElementById('mmStatusAlert');
    if (!el) return;
    if (!text) {
      el.textContent = '';
      el.className = 'morphe-alert hidden';
      return;
    }
    el.textContent = text;
    el.className = `morphe-alert ${tone}`.trim();
    el.classList.remove('hidden');
  }

  async function openModuleMakerModal(preferredApkPath = '') {
    const modal = document.getElementById('moduleMakerModal');
    if (!modal) return;
    if (typeof closeAllRvxFloatingMenus === 'function') closeAllRvxFloatingMenus();
    modal.classList.remove('hidden');
    if (typeof syncPwaHistory === 'function') syncPwaHistory();
    setModuleMakerStatus('Loading APK list and module profile…');

    if (!(await ensureModuleDaemonReady())) {
      setModuleMakerStatus('Local daemon is not active yet. Wait for daemon connection and retry.', 'text-danger');
      renderCandidatesList();
      syncDefaultFieldsFromSelection();
      return;
    }

    const base = daemonBase();
    try {
      const [cfgRes, candRes] = await Promise.all([
        fetch(`${base}/api/v1/module/config`, { headers: daemonAuthHeaders() }),
        fetch(`${base}/api/v1/module/candidates`, { headers: daemonAuthHeaders() }),
      ]);
      if (cfgRes.ok) {
        const cfgData = await cfgRes.json();
        if (cfgData.defaults) MM_STATE.defaults = cfgData.defaults;
        MM_STATE.savedConfig = cfgData.config || {};
      }
      if (candRes.ok) {
        const candData = await candRes.json();
        MM_STATE.candidates = Array.isArray(candData.candidates) ? candData.candidates : [];
      }
      setModuleMakerStatus('');
    } catch (err) {
      setModuleMakerStatus(`Failed to load module data: ${err.message}`, 'text-danger');
    }

    MM_STATE.selectedPaths.clear();
    const targetPath = preferredApkPath || STATE?.buildSession?.path || STATE?.lastOutputApkPath || '';
    if (targetPath && MM_STATE.candidates.some(c => c.path === targetPath)) {
      MM_STATE.selectedPaths.add(targetPath);
    } else if (MM_STATE.candidates.length > 0) {
      const preferredRoot = MM_STATE.candidates.find(c => c.isRoot) || MM_STATE.candidates[0];
      MM_STATE.selectedPaths.add(preferredRoot.path);
    }

    renderCandidatesList();
    populateFormFromConfig(MM_STATE.savedConfig);
  }

  function closeModuleMakerModal() {
    document.getElementById('moduleMakerModal')?.classList.add('hidden');
    if (typeof syncPwaHistory === 'function') syncPwaHistory();
  }

  function validateModuleId(cfg) {
    const id = String(cfg?.moduleId || '').trim();
    if (!id) return true;
    return /^[A-Za-z][A-Za-z0-9._-]{1,63}$/.test(id);
  }

  async function saveProfileOnly() {
    if (!(await ensureModuleDaemonReady())) {
      setModuleMakerStatus('Local daemon is not ready yet. Reload the page and try saving again.', 'text-danger');
      return;
    }
    const cfg = readFormConfig();
    if (!validateModuleId(cfg)) {
      setModuleMakerStatus('Invalid Module ID. Use letters, numbers, dots, underscores, or hyphens (2-64 chars, starting with a letter).', 'text-danger');
      return;
    }
    const selected = getSelectedCandidates();
    if (selected.length === 1) cfg.targetPackage = selected[0].package;
    const btn = document.getElementById('btnMmSaveProfile');
    if (btn) btn.disabled = true;
    setModuleMakerStatus('Saving Module Maker profile…');
    try {
      const res = await fetch(`${daemonBase()}/api/v1/module/config`, {
        method: 'PUT',
        headers: daemonAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(cfg),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      MM_STATE.savedConfig = cfg;
      setModuleMakerStatus('✓ Module Maker profile saved and automatically applied to future Root & ZIP builds.', 'text-success');
      if (typeof showRvxToast === 'function') showRvxToast('Module Maker profile saved!');
    } catch (err) {
      setModuleMakerStatus(`Failed to save profile: ${err.message}`, 'text-danger');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function buildModuleZipFromMaker() {
    if (!(await ensureModuleDaemonReady())) {
      setModuleMakerStatus('Local daemon is not ready yet. Wait for daemon connection and retry.', 'text-danger');
      return;
    }
    const selected = getSelectedCandidates();
    if (!selected.length) {
      setModuleMakerStatus('Select at least 1 patched APK to package as a ZIP module.', 'text-danger');
      return;
    }
    const cfg = readFormConfig();
    if (!validateModuleId(cfg)) {
      setModuleMakerStatus('Invalid Module ID. Use letters, numbers, dots, underscores, or hyphens (2-64 chars, starting with a letter).', 'text-danger');
      return;
    }
    if (selected.length === 1) cfg.targetPackage = selected[0].package;
    const btn = document.getElementById('btnMmBuildZip');
    if (btn) btn.disabled = true;
    setModuleMakerStatus(`Packaging module ${cfg.moduleId || 'RVext'} (${selected.length} apps)…`);
    try {
      const res = await fetch(`${daemonBase()}/api/v1/patch/export-zip`, {
        method: 'POST',
        headers: daemonAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          selectedApks: selected.map(s => s.path),
          apkPath: selected[0].path,
          config: cfg,
          saveProfile: true,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to build ZIP module');
      if (STATE.buildSession) STATE.buildSession.zipPath = data.path;
      const msg = data.updateJsonPath
        ? `ZIP module created: ${data.path} (+ update.json)`
        : `ZIP module created: ${data.path}`;
      setModuleMakerStatus(msg, 'text-success');
      if (typeof showRvxToast === 'function') showRvxToast(`ZIP ${data.moduleId || 'module'} ready!`);
    } catch (err) {
      setModuleMakerStatus(`Export failed: ${err.message}`, 'text-danger');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function installRootFromMaker() {
    if (!(await ensureModuleDaemonReady())) {
      setModuleMakerStatus('Local daemon is not ready yet. Wait for daemon connection and retry.', 'text-danger');
      return;
    }
    const selected = getSelectedCandidates();
    if (selected.length !== 1) {
      setModuleMakerStatus('Direct root install only supports 1 app per run.', 'text-danger');
      return;
    }
    const cfg = readFormConfig();
    if (!validateModuleId(cfg)) {
      setModuleMakerStatus('Invalid Module ID. Use letters, numbers, dots, underscores, or hyphens (2-64 chars, starting with a letter).', 'text-danger');
      return;
    }
    cfg.targetPackage = selected[0].package;
    const btn = document.getElementById('btnMmInstallRoot');
    if (btn) btn.disabled = true;
    setModuleMakerStatus(`Installing module ${cfg.moduleId || 'RVext'} with Root access…`);
    try {
      const res = await fetch(`${daemonBase()}/api/v1/patch/install-root`, {
        method: 'POST',
        headers: daemonAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          apkPath: selected[0].path,
          installOnBoot: true,
          config: cfg,
          saveProfile: true,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Root installation failed');
      if (STATE.buildSession) STATE.buildSession.rootMounted = true;
      setModuleMakerStatus(data.message || `Module ${data.module_id || ''} active & Play Store Guard applied!`, 'text-success');
    } catch (err) {
      setModuleMakerStatus(`Root installation failed: ${err.message}`, 'text-danger');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function initModuleMakerUi() {
    document.getElementById('btnOpenModuleMaker')?.addEventListener('click', () => openModuleMakerModal());
    document.getElementById('btnResultCustomizeModule')?.addEventListener('click', () => openModuleMakerModal(STATE?.buildSession?.path || ''));
    document.getElementById('btnCloseModuleMakerModal')?.addEventListener('click', closeModuleMakerModal);
    document.getElementById('btnMmSaveProfile')?.addEventListener('click', saveProfileOnly);
    document.getElementById('btnMmBuildZip')?.addEventListener('click', buildModuleZipFromMaker);
    document.getElementById('btnMmInstallRoot')?.addEventListener('click', installRootFromMaker);

    ['mmModuleId', 'mmModuleName', 'mmVersion', 'mmVersionSuffix', 'mmVersionCode', 'mmAuthor', 'mmDescription', 'mmUpdateJsonUrl'].forEach(id => {
      document.getElementById(id)?.addEventListener('input', () => {
        if (['mmModuleId', 'mmModuleName', 'mmVersion'].includes(id)) {
          MM_STATE.dirtyPropFields.add(id);
        }
        updateModulePropPreview();
      });
    });

    document.querySelectorAll('[data-mm-desc-preset]').forEach(btn => {
      btn.addEventListener('click', () => {
        const preset = btn.getAttribute('data-mm-desc-preset');
        const descEl = document.getElementById('mmDescription');
        if (!descEl) return;
        if (preset === 'standard') {
          descEl.value = '{app} v{version} · Source {source} ({tag}) · Engine {engine} · Bind-mount & Play Store Guard by RVext Patcher';
        } else if (preset === 'release') {
          descEl.value = '{app} ({tag}) magisk module v{version} built with RVext Patcher';
        } else if (preset === 'compact') {
          descEl.value = 'RVext Module: {apps} · Auto bind-mount & Play Store Update Guard';
        }
        updateModulePropPreview();
      });
    });
  }

  window.openModuleMakerModal = openModuleMakerModal;
  window.closeModuleMakerModal = closeModuleMakerModal;
  window.updateModulePropPreview = updateModulePropPreview;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initModuleMakerUi);
  } else {
    initModuleMakerUi();
  }
})();
