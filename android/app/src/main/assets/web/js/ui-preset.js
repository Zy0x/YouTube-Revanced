/* ==========================================================================
   YouTube RVX — Patch Preset Manager (Revancify-Xisr Compatible Format)
   Version: 2.1.29
   Enables saving and loading patch selections + options in JSON format:
   [
     {
       "pkgName": "com.google.android.youtube",
       "patches": ["..."],
       "options": [{"title": "...", "patchName": "...", "key": "...", "value": "..."}]
     }
   ]
   ========================================================================== */

function exportCurrentPatchPreset() {
  const currentApp = STATE.currentApp;
  const pkgName = currentApp?.packageName || 'com.google.android.youtube';
  const appName = (currentApp?.name || 'YouTube').replace(/[^a-zA-Z0-9_-]/g, '');

  const patches = Array.from(STATE.selectedPatches || []);
  if (patches.length === 0) {
    if (typeof showRvxToast === 'function') showRvxToast('No patches selected to export.');
    return;
  }

  // Format options as array of { title, patchName, key, value }
  const options = [];
  (STATE.patches || []).forEach(patch => {
    if (Array.isArray(patch.options)) {
      patch.options.forEach(opt => {
        const overridden = typeof hasPatchOptionOverride === 'function'
          ? hasPatchOptionOverride(patch, opt)
          : (STATE.selectedOptions && STATE.selectedOptions[opt.key] !== undefined);
        if (!overridden) return;
        const val = typeof getPatchOptionValue === 'function'
          ? getPatchOptionValue(patch, opt)
          : STATE.selectedOptions[opt.key];
        if (val !== undefined) {
          options.push({
            title: opt.title || opt.name || opt.key,
            patchName: patch.name,
            patchId: patch.id || undefined,
            key: opt.key,
            value: val
          });
        }
      });
    }
  });

  const sourceName = STATE.currentSource || 'RVX';
  const presetData = [
    {
      pkgName: pkgName,
      patches: patches,
      options: options
    }
  ];

  const jsonStr = JSON.stringify(presetData, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sourceName}-${appName}-patches.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => { try { URL.revokeObjectURL(url); } catch (_) {} }, 1500);

  if (typeof showRvxToast === 'function') {
    showRvxToast(`Exported ${patches.length} ${patches.length === 1 ? 'patch' : 'patches'} preset (${sourceName}-${appName}-patches.json)`);
  }
}

function patchSelectionDraftKey(pkgName = STATE.currentApp?.packageName, sourceId = STATE.currentSource) {
  if (!pkgName || !sourceId) return '';
  return `rvx_patch_draft_v1:${pkgName}:${sourceId}`;
}

function patchSelectionAppFallbackKey(pkgName = STATE.currentApp?.packageName) {
  if (!pkgName) return '';
  return `rvx_patch_draft_v1:${pkgName}`;
}

function savePatchSelectionDraft() {
  try {
    const key = patchSelectionDraftKey();
    if (!key || typeof RVX_STORAGE === 'undefined') return;
    const patches = Array.from(STATE.selectedPatches || []);
    const options = STATE.selectedOptions && typeof STATE.selectedOptions === 'object' ? { ...STATE.selectedOptions } : {};
    const optionsByPatch = STATE.selectedOptionsByPatch && typeof STATE.selectedOptionsByPatch === 'object'
      ? JSON.parse(JSON.stringify(STATE.selectedOptionsByPatch))
      : {};
    if (patches.length === 0 && Object.keys(options).length === 0 && Object.keys(optionsByPatch).length === 0) return;
    const payload = {
      patches,
      options,
      optionsByPatch,
      activePreset: STATE.activePreset || '',
      includeUpdateNotifier: Boolean(STATE.morpheEngineOptions?.includeUpdateNotifier),
      updateNotifierTag: String(STATE.morpheEngineOptions?.updateNotifierTag || '').trim(),
      hideCompatDialog: Boolean(STATE.morpheEngineOptions?.hideCompatDialog),
      updatedAt: Date.now()
    };
    const serialized = JSON.stringify(payload);
    RVX_STORAGE.local.setItem(key, serialized);
    const fallbackKey = patchSelectionAppFallbackKey();
    if (fallbackKey) RVX_STORAGE.local.setItem(fallbackKey, serialized);
  } catch (_) {}
}

function restorePatchSelectionDraft(pkgName = STATE.currentApp?.packageName, sourceId = STATE.currentSource) {
  try {
    if (typeof RVX_STORAGE === 'undefined') return false;
    const primaryKey = patchSelectionDraftKey(pkgName, sourceId);
    const fallbackKey = patchSelectionAppFallbackKey(pkgName);
    const raw = (primaryKey && RVX_STORAGE.local.getItem(primaryKey))
      || (fallbackKey && RVX_STORAGE.local.getItem(fallbackKey));
    if (!raw) {
      if (typeof setText === 'function') setText('presetSelectionStatus', '');
      return false;
    }
    const draft = JSON.parse(raw);
    if (!draft || !Array.isArray(draft.patches) || draft.patches.length === 0) {
      if (typeof setText === 'function') setText('presetSelectionStatus', '');
      return false;
    }
    const availableNames = new Set((STATE.patches || []).map(p => p.name));
    if (!availableNames.size) return false;
    STATE.selectedPatches.clear();
    draft.patches.forEach(name => {
      if (availableNames.has(name)) STATE.selectedPatches.add(name);
    });
    if (draft.options && typeof draft.options === 'object') {
      STATE.selectedOptions = { ...(STATE.selectedOptions || {}), ...draft.options };
    }
    if (draft.optionsByPatch && typeof draft.optionsByPatch === 'object') {
      STATE.selectedOptionsByPatch = {
        ...(STATE.selectedOptionsByPatch || {}),
        ...JSON.parse(JSON.stringify(draft.optionsByPatch))
      };
    }
    if (typeof draft.includeUpdateNotifier === 'boolean' && STATE.morpheEngineOptions) {
      STATE.morpheEngineOptions.includeUpdateNotifier = draft.includeUpdateNotifier;
    }
    if (typeof draft.updateNotifierTag === 'string' && STATE.morpheEngineOptions) {
      STATE.morpheEngineOptions.updateNotifierTag = draft.updateNotifierTag.trim();
    }
    if (typeof draft.hideCompatDialog === 'boolean' && STATE.morpheEngineOptions) {
      STATE.morpheEngineOptions.hideCompatDialog = draft.hideCompatDialog;
    }
    STATE.activePreset = '';
    if (typeof adjustMicrogForMode === 'function') adjustMicrogForMode(STATE.targetMode);
    if (typeof enforceNonRootGmsCore === 'function') enforceNonRootGmsCore();
    if (STATE.selectedPatches.size > 0 && typeof setText === 'function') {
      setText('presetSelectionStatus', `Saved selections auto-loaded · ${STATE.selectedPatches.size} patches active`);
    }
    return STATE.selectedPatches.size > 0;
  } catch (_) {
    return false;
  }
}

function triggerImportPatchPreset() {
  document.getElementById('patchBulkMenu')?.classList.add('hidden');
  document.getElementById('btnPatchBulkMenu')?.setAttribute('aria-expanded', 'false');
  let fileInput = document.getElementById('inputImportPresetFile');
  if (!fileInput) {
    fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.id = 'inputImportPresetFile';
    fileInput.accept = '.json,application/json,text/plain,*/*';
    fileInput.style.display = 'none';
    document.body.appendChild(fileInput);
    fileInput.onchange = handlePresetFileSelected;
  }
  fileInput.value = '';
  fileInput.click();
}

function handlePresetFileSelected(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const data = JSON.parse(e.target.result);
      applyPatchPresetData(data);
    } catch (err) {
      if (typeof showRvxToast === 'function') showRvxToast(`Failed to read JSON preset file: ${err.message}`);
    }
  };
  reader.readAsText(file);
  event.target.value = '';
}

function applyPatchPresetData(presetInput) {
  const pkgName = STATE.currentApp?.packageName || 'com.google.android.youtube';
  let entry = null;

  if (Array.isArray(presetInput) && presetInput.length > 0) {
    entry = presetInput.find(item => item?.pkgName === pkgName) || null;
  } else if (presetInput && typeof presetInput === 'object') {
    const patchNames = Array.isArray(presetInput.included_patches)
      ? presetInput.included_patches
      : Array.isArray(presetInput.patches)
        ? presetInput.patches
        : [];
    const optList = [];
    if (Array.isArray(presetInput.options)) {
      optList.push(...presetInput.options);
    } else if (presetInput.options && typeof presetInput.options === 'object') {
      Object.entries(presetInput.options).forEach(([k, v]) => optList.push({ key: k, value: v }));
    }
    entry = { pkgName: presetInput.package_name || pkgName, patches: patchNames, options: optList };
    if (presetInput.package_name && presetInput.package_name !== pkgName) {
      if (typeof showRvxToast === 'function') showRvxToast(`Preset targets ${presetInput.package_name}, not ${pkgName}.`);
      return;
    }
  } else {
    if (typeof showRvxToast === 'function') showRvxToast('Invalid preset format.');
    return;
  }

  if (!entry || !Array.isArray(entry.patches)) {
    if (typeof showRvxToast === 'function') showRvxToast('No matching patch data found for this app.');
    return;
  }

  STATE.activePreset = '';
  if (!STATE.selectedPatches) STATE.selectedPatches = new Set();
  STATE.selectedPatches.clear();
  STATE.selectedOptions = {};
  STATE.selectedOptionsByPatch = {};

  const availableNames = new Set((STATE.patches || []).map(p => p.name));
  let matched = 0;

  entry.patches.forEach(name => {
    if (availableNames.has(name)) {
      STATE.selectedPatches.add(name);
      matched++;
    }
  });
  if (typeof adjustMicrogForMode === 'function') adjustMicrogForMode(STATE.targetMode);
  if (typeof enforceNonRootGmsCore === 'function' && enforceNonRootGmsCore()) {
    matched = STATE.selectedPatches.size;
  } else {
    matched = STATE.selectedPatches.size;
  }

  if (Array.isArray(entry.options)) {
    entry.options.forEach(opt => {
      if (!opt?.key || opt.value === undefined) return;
      const matchedPatch = (STATE.patches || []).find(p =>
        (opt.patchId && p.id === opt.patchId) || (opt.patchName && p.name === opt.patchName)
      );
      if (typeof setPatchOptionValue === 'function' && matchedPatch) {
        setPatchOptionValue(matchedPatch, opt.key, opt.value);
      } else {
        STATE.selectedOptions[opt.key] = opt.value;
      }
    });
  }
  savePatchSelectionDraft();

  document.getElementById('patchBulkMenu')?.classList.add('hidden');
  document.getElementById('btnPatchBulkMenu')?.setAttribute('aria-expanded', 'false');

  const isWizard = STATE.activeScreen === 'wizard' || Boolean(document.getElementById('screenWizard')?.classList.contains('active'));
  if (typeof renderMorphePatchList === 'function') {
    renderMorphePatchList(isWizard ? 'wizardPatchCategoriesContainer' : 'patchCategoriesContainer');
  }
  if (isWizard && typeof updateWizardPatchStats === 'function') {
    updateWizardPatchStats();
  }
  if (typeof setText === 'function') {
    setText('presetSelectionStatus', `Preset loaded · ${matched} patches active`);
  }
  if (typeof syncAllSummaries === 'function') {
    syncAllSummaries();
  }
  if (typeof updateWizardNavigationState === 'function') {
    updateWizardNavigationState();
  }

  const notify = typeof showRvxToast === 'function' ? showRvxToast : (typeof showToast === 'function' ? showToast : null);
  if (notify) {
    notify(`Preset loaded: ${matched} active patches applied.`);
  }
}

/* ==========================================================================
   CURATED PATCH PRESETS (BALANCED, MINIMAL, POWER)
   ========================================================================== */
function applyCuratedPreset(type) {
  if (!Array.isArray(STATE.patches) || !STATE.patches.length) return;
  const selection = RVX_UI.preset(STATE.patches, type, STATE.targetMode);
  if (!selection.size) {
    const message = 'This preset is not available for this source yet. Select features manually.';
    setText('presetSelectionStatus', message);
    if (typeof showRvxToast === 'function') showRvxToast(message);
    return;
  }
  STATE.selectedPatches = selection;
  if (typeof enforceNonRootGmsCore === 'function') enforceNonRootGmsCore();
  STATE.activePreset = type;
  savePatchSelectionDraft();

  ['btnPresetBalanced', 'btnPresetMinimal', 'btnPresetPower'].forEach(id => {
    const btn = document.getElementById(id);
    if (!btn) return;
    const match = (type === 'minimal' && id === 'btnPresetMinimal') ||
                  (type === 'power' && id === 'btnPresetPower') ||
                  (type === 'balanced' && id === 'btnPresetBalanced');
    btn.classList.toggle('active', match);
    btn.setAttribute('aria-pressed', String(match));
  });

  setText('presetSelectionStatus', `${type === 'minimal' ? 'Minimal' : type === 'power' ? 'Full' : 'Recommended'} applied · ${selection.size} patches active`);
  const containerId = STATE.activeScreen === 'wizard' ? 'wizardPatchCategoriesContainer' : 'patchCategoriesContainer';
  if (typeof renderMorphePatchList === 'function') {
    renderMorphePatchList(containerId);
  }
  if (typeof syncAllSummaries === 'function') {
    syncAllSummaries();
  }
  if (typeof updateWizardNavigationState === 'function') {
    updateWizardNavigationState();
  }
  if (typeof showToast === 'function') {
    const label = type === 'minimal' ? 'Minimal' : type === 'power' ? 'Full' : 'Recommended';
    showToast(`Applied preset: ${label} (${STATE.selectedPatches.size} ${STATE.selectedPatches.size === 1 ? 'patch' : 'patches'})`);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('btnPresetBalanced')?.addEventListener('click', () => applyCuratedPreset('balanced'));
  document.getElementById('btnPresetMinimal')?.addEventListener('click', () => applyCuratedPreset('minimal'));
  document.getElementById('btnPresetPower')?.addEventListener('click', () => applyCuratedPreset('power'));
});

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('pagehide', () => {
    if (STATE.selectedPatches?.size > 0) savePatchSelectionDraft();
  });
}
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && STATE.selectedPatches?.size > 0) {
      savePatchSelectionDraft();
    }
  });
}
