/* Shared decisions for presets, diagnostics and build ownership. No DOM access. */
const RVX_UI = (() => {
  const normalize = value => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const isGms = name => /\b(gmscore|microg)\b/.test(normalize(name));
  const excluded = name => /\b(debug|test|certificate pinning|spoof wi fi|change version code)\b/.test(normalize(name));

  function preset(patches, type, mode) {
    const defaults = patches.filter(p => p.use === true || p.enabledByDefault === true || p.default === true);
    const essentials = /\b(hide ads|remove ads|video ads|general ads|ad block|background playback|background play|spoof video streams|spoof client|settings for|settings integration|gmscore|microg)\b/;
    const balanced = /\b(sponsorblock|return youtube dislike|sanitize sharing links|video playback)\b/;
    let selected;
    if (type === 'minimal') {
      selected = patches.filter(p => essentials.test(normalize(p.name)));
    } else if (type === 'power') {
      selected = patches.filter(p => !excluded(p.name));
    } else {
      selected = defaults.length
        ? defaults.filter(p => !excluded(p.name))
        : patches.filter(p => essentials.test(normalize(p.name)) || balanced.test(normalize(p.name)));
    }
    const names = new Set(selected.map(p => p.name));
    patches.filter(p => isGms(p.name)).forEach(p => {
      if (mode === 'non-root') names.add(p.name);
      else names.delete(p.name);
    });
    if (mode === 'root') patches.filter(p => normalize(p.name) === 'spoof signature').forEach(p => names.delete(p.name));
    return names;
  }

  function canonical(value) {
    if (Array.isArray(value)) return value.map(canonical);
    if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
    return value;
  }

  function buildKey(state) {
    const payload = {
      app: state.currentApp?.packageName,
      source: state.currentSource,
      tag: state.patchTag,
      version: state.currentVersion,
      mode: state.targetMode,
      patches: [...state.selectedPatches].sort(),
      options: state.selectedOptions,
      engine: state.morpheEngineOptions,
      storage: state.wizardStorageDraft ? ['workspace', 'output'].map(kind => {
        const folder = state.wizardStorageDraft[kind];
        return folder ? [folder.type, folder.path || folder.label, folder.uri || ''] : null;
      }) : null,
      apk: state.selectedApkFile ? [state.selectedApkFile.name, state.selectedApkFile.size, state.selectedApkFile.lastModified] : null,
      stockMode: state.stockApkMode === 'custom' ? 'custom' : 'auto',
      customStock: state.stockApkMode === 'custom' && state.customStockApk ? [state.customStockApk.path, state.customStockApk.packageName, state.customStockApk.version, state.customStockApk.size] : null,
      forceRedownloadStock: state.stockApkMode !== 'custom' && Boolean(state.forceRedownloadStock)
    };
    if (state.selectedOptionsByPatch && Object.keys(state.selectedOptionsByPatch).length > 0) {
      payload.optionsByPatch = state.selectedOptionsByPatch;
    }
    return JSON.stringify(canonical(payload));
  }

  function ownsResult(session, key) {
    return Boolean(session?.status === 'succeeded' && session.key === key && (session.path || session.blob));
  }

  function diagnostics(data, { mode, packageName, nativeRoot = null, nativeMicrog = null, engine = 'morphe' } = {}) {
    const item = (text, state = 'unknown') => ({ text, state });
    const root = typeof data?.root_available === 'boolean' ? data.root_available : nativeRoot;
    const microg = typeof data?.microg_installed === 'boolean' ? data.microg_installed : nativeMicrog;
    const needsMicrog = mode === 'non-root' && packageName === 'com.google.android.youtube';
    const bytes = data?.storage_available_bytes;
    const useReseam = engine === 'reseam';
    const rows = {
      jre: useReseam
        ? item('Not required (Reseam Native)', 'neutral')
        : data?.jre_ready === true ? item('Verified', 'ready') : data?.jre_ready === false ? item(data.jre_present ? 'Needs check' : 'Needs download', 'attention') : item('Not verified'),
      engine: useReseam
        ? (data?.reseam_ready === true ? item('Reseam ready', 'ready') : data?.reseam_ready === false ? item(data.reseam_present ? 'Reseam needs check' : 'Reseam unavailable', 'attention') : item('Not verified'))
        : (data?.cli_ready === true ? item('Verified', 'ready') : data?.cli_ready === false ? item(data.cli_present ? 'Needs check' : 'Needs download', 'attention') : item('Not verified')),
      root: root === true ? item('Root verified', 'ready') : root === false ? item('No root access', mode === 'root' ? 'attention' : 'neutral') : item('Not verified'),
      storage: typeof bytes === 'number' && bytes > 0
        ? item(data.storage_available_formatted ? `${data.storage_available_formatted} available` : `${(bytes / 1024 ** 3).toFixed(1)} GB available`, bytes >= 1024 ** 3 ? 'ready' : 'attention')
        : item('Not verified'),
      microg: !needsMicrog ? item('Not required', 'neutral') : microg === true ? item('Installed', 'ready') : microg === false ? item('Not installed', 'attention') : item('Not verified')
    };
    const required = [
      ...(useReseam ? [] : [rows.jre]),
      rows.engine,
      rows.storage,
      ...(mode === 'root' ? [rows.root] : []),
      ...(needsMicrog ? [rows.microg] : [])
    ];
    const attention = required.filter(row => row.state === 'attention').length;
    const unknown = required.some(row => row.state === 'unknown');
    return { rows, state: attention ? 'attention' : unknown ? 'unknown' : 'ready', label: attention ? `${attention} ${attention === 1 ? 'item needs' : 'items need'} attention` : unknown ? 'Not verified yet' : 'Ready to patch' };
  }

  function patchGroup(name) {
    const n = normalize(name);
    if (/\b(ads|sponsorblock|dislike|sharing links)\b/.test(n)) return 'Ads & privacy';
    if (/\b(playback|player|video streams|audio|seek|volume|swipe|fullscreen|miniplayer|potoken)\b/.test(n)) return 'Playback';
    if (/\b(shorts|feed|comments|navigation|toolbar|layout|theme|branding|icon|ambient|thumbnail|start page)\b/.test(n)) return 'Appearance';
    return 'Other';
  }

  function canStartDownload(plan, { acceptedUnknown = false, editingStorage = false, browser = false, hasApk = false } = {}) {
    const missingCustom = plan?.stockMode === 'custom' && plan?.apkSource !== 'custom';
    return Boolean(plan) && Array.isArray(plan.items) && plan.items.length > 0
      && plan.ready !== false && plan.enoughStorage !== false
      && !editingStorage && !missingCustom && (!browser || hasApk)
      && (!(Number(plan.unknownSizeCount) > 0) || acceptedUnknown);
  }

  function failureDiagnosis(error) {
    let value = typeof error === 'object' && error ? error : { message: String(error || '') };
    const marker = String(value.message || '').indexOf('DEPENDENCY_ERROR|');
    if (marker >= 0) { try { value = JSON.parse(value.message.slice(marker + 17)); } catch (_) {} }
    const message = String(value.message || 'Process ended without sufficient details.');
    const text = message.toLowerCase();
    let dependency = value.dependency || '';
    if (!dependency && /stock apk|apk asli|apk.*(tidak ditemukan|belum.*siap|not found|not ready)/.test(text)) dependency = 'apk';
    if (!dependency && /java.*(not found|tidak|gagal|permission|versi|version)|unsupportedclassversionerror/.test(text)) dependency = 'java';
    if (!dependency && /storage|penyimpanan|no space left|tidak dapat ditulis|not writable/.test(text)) dependency = 'storage';
    const names = { apk: 'Stock APK', java: 'Java Runtime', cli: 'Morphe Engine', bundle: 'Patch bundle', storage: 'Storage' };
    const compatibility = !dependency && /fingerprint.*(not found|failed)|patch.*(incompatible|not compatible)|unsupported.*(app version|apk version)/.test(text);
    const manualDownloadUrl = typeof value.manualDownloadUrl === 'string' && /^https:\/\//i.test(value.manualDownloadUrl)
      ? value.manualDownloadUrl
      : '';
    return { message, dependency, manualDownloadUrl, code: value.code || (dependency ? `${dependency}_unavailable` : compatibility ? 'patch_incompatible' : 'build_failed'),
      category: dependency ? 'dependency' : compatibility ? 'compatibility' : 'unknown',
      title: dependency ? `${names[dependency] || 'Resource'} not ready` : 'Process incomplete',
      explanation: dependency ? 'Resource preparation did not complete. Check the cause below before continuing to patch.' : compatibility ? 'The patch reported a compatibility mismatch with the selected APK.' : 'Check the error message and process logs to diagnose the issue.' };
  }

  return Object.freeze({ preset, buildKey, ownsResult, diagnostics, patchGroup, isGms, canStartDownload, failureDiagnosis });
})();
