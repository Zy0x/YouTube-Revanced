/* ==========================================================================
   YouTube RVX — Build Engine & Advanced Options Manager
   Clean Material 3 grouped settings with progressive disclosure:
     - Active config summary & 1-tap reset
     - Signing & Keystore (flat grouped radio + collapsible management)
     - CPU Architecture trimming (chips revealed only when enabled)
     - Bytecode Mode (Morphe CLI only, hidden on Reseam)
     - Developer & Build Resilience options (collapsible unless active)
     - Root Mount Persistence (Root mode only)
   ========================================================================== */

const DEFAULT_ENGINE_OPTIONS = {
  keystoreMode: 'persistent',
  customKeystorePath: '',
  keystoreAlias: '',
  keystorePassword: '',
  signerName: 'Morphe',
  stripLibs: false,
  selectedArchs: ['arm64-v8a'],
  bytecodeMode: 'STRIP_FAST',
  continueOnError: false,
  force: false,
  disablePurge: false,
  secondaryBundlePath: '',
  includeUpdateNotifier: false,
  updateNotifierTag: '',
  hideCompatDialog: false
};

function saveMorpheEngineOptions() {
  try {
    const safeOpts = { ...(STATE.morpheEngineOptions || {}) };
    delete safeOpts.keystorePassword;
    delete safeOpts.keystoreEntryPassword;
    RVX_STORAGE.local.setItem('rvx_morphe_engine_config', JSON.stringify(safeOpts));
  } catch (_) {}
  syncAllSummaries();
}

function isReseamEngineActive() {
  return typeof getActivePatchEngine === 'function' && getActivePatchEngine() === 'reseam';
}

function notifyEngineToast(message) {
  if (typeof showRvxToast === 'function') {
    showRvxToast(message);
  } else if (typeof showToast === 'function') {
    showToast(message);
  }
}

function hasCustomEngineOptions(opts) {
  const o = opts || {};
  const isReseam = isReseamEngineActive();
  const archs = Array.isArray(o.selectedArchs) ? o.selectedArchs : ['arm64-v8a'];
  if ((o.keystoreMode || 'persistent') !== 'persistent') return true;
  if ((o.signerName || 'Morphe') !== 'Morphe') return true;
  if (Boolean(o.stripLibs)) return true;
  if (archs.length !== 1 || archs[0] !== 'arm64-v8a') return true;
  if (!isReseam && (o.bytecodeMode || 'STRIP_FAST') !== 'STRIP_FAST') return true;
  if (Boolean(o.continueOnError) || Boolean(o.force) || Boolean(o.disablePurge)) return true;
  if (STATE.targetMode === 'non-root' && Boolean(o.includeUpdateNotifier)) return true;
  if (Boolean(o.hideCompatDialog)) return true;
  if (!isReseam && Boolean((o.secondaryBundlePath || '').trim())) return true;
  return false;
}

function getPersistentKeystorePath() {
  const ws = (STATE.storageSelection?.workspacePath || STATE.wizardStorageDraft?.workspace?.path || '/storage/emulated/0/Rvext/Workspace')
    .replace(/\/+$/, '');
  return `${ws}/keystore/morphe.keystore`;
}

const ALL_CPU_ARCHS = ['arm64-v8a', 'armeabi-v7a', 'x86_64', 'x86'];

function hasAllCpuArchs(archs) {
  if (!Array.isArray(archs) || archs.length === 0) return false;
  return ALL_CPU_ARCHS.every(a => archs.includes(a));
}

function getMorpheEngineSummaryText() {
  const opts = STATE.morpheEngineOptions || {};
  const parts = [];

  if (opts.keystoreMode === 'unsigned') {
    parts.push('Unsigned');
  } else if (opts.keystoreMode === 'custom') {
    parts.push('Custom Keystore');
  } else {
    parts.push('Persistent Keystore');
  }

  if (opts.stripLibs && Array.isArray(opts.selectedArchs) && opts.selectedArchs.length > 0 && !hasAllCpuArchs(opts.selectedArchs)) {
    parts.push(opts.selectedArchs.join(', '));
  } else {
    parts.push('All architectures');
  }

  if (STATE.targetMode === 'non-root' && opts.includeUpdateNotifier) {
    const tag = String(opts.updateNotifierTag || '').trim();
    parts.push(tag ? `GitHub Update Notifier (${tag})` : 'GitHub Update Notifier');
  }
  if (opts.hideCompatDialog) {
    parts.push('Hide compat dialog');
  }

  return parts.join(' • ');
}

function switchCurateTab(tab) {
  goToWizardStep(tab === 'engine' ? 6 : 5);
}

function renderMorpheEnginePanel(container) {
  if (!container) return;
  const opts = STATE.morpheEngineOptions;
  const isReseam = isReseamEngineActive();
  const archs = ['arm64-v8a', 'armeabi-v7a', 'x86_64', 'x86'];
  const selectedArchs = new Set(opts.selectedArchs || ['arm64-v8a']);
  const isModified = hasCustomEngineOptions(opts);
  const devActiveCount = [
    Boolean(opts.continueOnError),
    Boolean(opts.force),
    Boolean(opts.disablePurge),
    !isReseam && Boolean((opts.secondaryBundlePath || '').trim())
  ].filter(Boolean).length;

  container.innerHTML = `
    <div class="morphe-engine-layout">
      <!-- ACTIVE SUMMARY BAR -->
      <div class="engine-summary-bar">
        <div class="engine-summary-copy">
          <span class="engine-summary-kicker">${isModified ? 'Custom settings active' : 'Default settings active'}</span>
          <strong class="engine-summary-val" id="engineSummaryLiveText">${escapeHtml(getMorpheEngineSummaryText())}</strong>
        </div>
        ${isModified ? '<button type="button" id="btnResetEngineDefaults" class="engine-reset-btn">Reset</button>' : ''}
      </div>

      <!-- 01: APK SIGNING -->
      <section class="engine-section" aria-labelledby="headingEngineKeystore">
        <div class="engine-section-head">
          <h4 id="headingEngineKeystore">APK Signing</h4>
          <p class="engine-subtext">Preserves APK identity so future updates can be installed cleanly over the existing app.</p>
        </div>
        <div class="engine-group-card">
          <div class="engine-list-group" role="radiogroup" aria-label="Keystore Mode">
            <label class="engine-list-row engine-radio-row ${opts.keystoreMode === 'persistent' ? 'active' : ''}">
              <input type="radio" name="optKeystoreMode" value="persistent" ${opts.keystoreMode === 'persistent' ? 'checked' : ''}>
              <div class="engine-row-copy">
                <div class="engine-radio-title-row">
                  <strong>Persistent Keystore</strong>
                  <span class="engine-inline-pill is-recommended">Recommended</span>
                </div>
                <small>Future updates can install directly without uninstalling the old app.</small>
              </div>
            </label>
            <label class="engine-list-row engine-radio-row ${opts.keystoreMode === 'custom' ? 'active' : ''}">
              <input type="radio" name="optKeystoreMode" value="custom" ${opts.keystoreMode === 'custom' ? 'checked' : ''}>
              <div class="engine-row-copy">
                <strong>Custom Keystore</strong>
                <small>Use your own signing key file (.keystore, .jks, or .p12).</small>
              </div>
            </label>
            <label class="engine-list-row engine-radio-row ${opts.keystoreMode === 'unsigned' ? 'active' : ''}">
              <input type="radio" name="optKeystoreMode" value="unsigned" ${opts.keystoreMode === 'unsigned' ? 'checked' : ''}>
              <div class="engine-row-copy">
                <strong>Unsigned</strong>
                <small>Produce a raw APK for root mounting or manual signing.</small>
              </div>
            </label>
          </div>

          <div id="engineCustomKeystorePanel" class="engine-inline-panel ${opts.keystoreMode === 'custom' ? '' : 'hidden'}">
            <div class="engine-field-row">
              <label class="engine-label" for="inputEngineKeystorePath">Keystore File Path</label>
              <input type="text" id="inputEngineKeystorePath" class="morphe-input" placeholder="/sdcard/.../signing.keystore" value="${escapeHtml(opts.customKeystorePath || '')}">
            </div>
            <div class="engine-fields-grid">
              <div class="engine-field-row">
                <label class="engine-label" for="inputEngineKeystoreAlias">Key Alias</label>
                <input type="text" id="inputEngineKeystoreAlias" class="morphe-input" placeholder="Morphe Key" value="${escapeHtml(opts.keystoreAlias || '')}">
              </div>
              <div class="engine-field-row">
                <label class="engine-label" for="inputEngineKeystorePass">Password</label>
                <input type="password" id="inputEngineKeystorePass" class="morphe-input" placeholder="Optional if empty (kept in memory only)" value="${escapeHtml(opts.keystorePassword || '')}">
              </div>
            </div>
          </div>

          ${opts.keystoreMode !== 'unsigned' ? `
          <details class="engine-disclosure" id="engineKeystoreManage">
            <summary class="engine-disclosure-summary">
              <span>Manage keystore &amp; signer name</span>
              <span class="engine-disclosure-chevron" aria-hidden="true">▾</span>
            </summary>
            <div class="engine-disclosure-body">
              ${opts.keystoreMode === 'persistent' ? `
              <div id="enginePersistentKeystoreInfo" class="engine-ks-manage">
                <div class="engine-keystore-head">
                  <span class="engine-keystore-label">Local keystore location</span>
                  <span class="engine-status-pill is-ok">Auto sync</span>
                </div>
                <div class="engine-keystore-path-row">
                  <code class="engine-keystore-path-text">${escapeHtml(getPersistentKeystorePath())}</code>
                  <button type="button" id="btnExportKeystore" class="engine-mini-btn">Copy</button>
                </div>
                <button type="button" id="btnImportKeystore" class="engine-action-btn engine-action-full">Import keystore file (.keystore / .jks / .p12)</button>
              </div>
              ` : ''}
              <div class="engine-field-row">
                <label class="engine-label" for="inputEngineSignerName">APK Signer Name</label>
                <input type="text" id="inputEngineSignerName" class="morphe-input" placeholder="Morphe" value="${escapeHtml(opts.signerName || 'Morphe')}">
              </div>
            </div>
          </details>
          ` : ''}
        </div>
      </section>

      <!-- 02: APK SIZE & ARCHITECTURE -->
      <section class="engine-section" aria-labelledby="headingEngineArch">
        <div class="engine-section-head">
          <h4 id="headingEngineArch">APK Size &amp; Architecture</h4>
          <p class="engine-subtext">Keep all architectures for universal compatibility (including 32-bit ARMv7), or trim unused CPU libraries to shrink the APK.</p>
        </div>
        <div class="engine-group-card">
          <div class="engine-list-row engine-toggle-row">
            <label class="engine-row-copy engine-toggle-label" for="toggleEngineStripLibs">
              <strong>Trim unused CPU architectures</strong>
              <small>Reduces APK size by up to ~50 MB when targeting specific CPU ABIs. Leave off to keep all ABIs (universal).</small>
            </label>
            <input type="checkbox" id="toggleEngineStripLibs" class="engine-switch" ${opts.stripLibs ? 'checked' : ''}>
          </div>
          <div id="engineArchChipsContainer" class="engine-arch-panel ${opts.stripLibs ? '' : 'hidden'}">
            <span class="engine-arch-caption">Select architectures to keep${isReseam ? ' (Reseam keeps the single preferred matching ABI unless all 4 are selected)' : ''}:</span>
            <div class="engine-chips-wrapper">
              ${archs.map(arch => `
                <button type="button" class="engine-chip-btn ${selectedArchs.has(arch) ? 'active' : ''}" data-arch="${arch}" aria-pressed="${selectedArchs.has(arch) ? 'true' : 'false'}">
                  <span class="chip-check" aria-hidden="true">${selectedArchs.has(arch) ? '✓' : '+'}</span>
                  <span>${arch}</span>
                  ${arch === 'arm64-v8a' ? '<span class="chip-badge">Common</span>' : ''}
                </button>
              `).join('')}
            </div>
          </div>
        </div>
      </section>

      ${STATE.targetMode === 'non-root' ? `
      <!-- 03B: GITHUB UPDATE NOTIFICATIONS (Non-root, Optional per App) -->
      <section class="engine-section" aria-labelledby="headingEngineUpdateNotifier">
        <div class="engine-section-head">
          <h4 id="headingEngineUpdateNotifier">GitHub Update Notifier</h4>
          <p class="engine-subtext">Automatically check Non-root release updates via Atom/CDN (avoids GitHub rate limits).</p>
        </div>
        <div class="engine-group-card">
          <div class="engine-list-row engine-toggle-row engine-toggle-stacked">
            <div class="engine-toggle-head">
              <label class="engine-toggle-title-group" for="toggleEngineUpdateNotifier">
                <strong>Include GitHub Update Notifier</strong>
                <span class="engine-inline-pill">All engines</span>
              </label>
              <input type="checkbox" id="toggleEngineUpdateNotifier" class="engine-switch" ${opts.includeUpdateNotifier ? 'checked' : ''}>
            </div>
            <small class="engine-toggle-desc">${isReseam
              ? `Runs an automatic ~8s Morphe post-pass for ${escapeHtml(STATE.currentApp?.name || 'this app')} using the same signing keystore (also signs with APK v2).`
              : `Enable only if Non-root builds for ${escapeHtml(STATE.currentApp?.name || 'this app')} are published on your update repository.`}</small>
          </div>
          ${opts.includeUpdateNotifier ? `
          <div class="engine-list-row">
            <label class="engine-row-copy" for="inputEngineUpdateTag" style="width:100%;">
              <strong>Release revision / tag (optional)</strong>
              <small>Leave blank to use v${escapeHtml(STATE.currentVersion || 'version')}, or enter e.g. <code>R1</code> or <code>v21.45.90-R1</code>.</small>
              <input type="text" id="inputEngineUpdateTag" class="morphe-input" maxlength="23" placeholder="Auto (e.g. R1)" value="${escapeHtml(opts.updateNotifierTag || '')}" style="margin-top:8px;min-height:44px;">
            </label>
          </div>
          ` : ''}
        </div>
      </section>
      ` : ''}

      <!-- 03C: ANDROID COMPATIBILITY DIALOG (Optional, Default Off) -->
      <section class="engine-section" aria-labelledby="headingEngineCompatDialog">
        <div class="engine-section-head">
          <h4 id="headingEngineCompatDialog">Compatibility Dialog</h4>
          <p class="engine-subtext">Optional manifest adjustment for newer target SDK apps on older Android versions.</p>
        </div>
        <div class="engine-group-card">
          <div class="engine-list-row engine-toggle-row engine-toggle-stacked">
            <div class="engine-toggle-head">
              <label class="engine-toggle-title-group" for="toggleEngineHideCompatDialog">
                <strong>Hide Android compatibility dialog</strong>
                <span class="engine-inline-pill">Default Off</span>
              </label>
              <input type="checkbox" id="toggleEngineHideCompatDialog" class="engine-switch" ${opts.hideCompatDialog ? 'checked' : ''}>
            </div>
            <small class="engine-toggle-desc">Caps <code>targetSdkVersion</code> and <code>compileSdkVersion</code> in <code>AndroidManifest.xml</code> to this device's API level so newer APKs (e.g. YouTube 21.51.370) skip Android's compatibility prompt. ${STATE.targetMode === 'root' ? 'Mostly needed for non-root installs.' : 'Recommended if Android shows a compatibility dialog on launch.'}</small>
          </div>
        </div>
      </section>

      <!-- DEVELOPER & DEBUG OPTIONS (Collapsible) -->
      <section class="engine-section" aria-labelledby="headingEngineResilience">
        <div class="engine-group-card">
          <details class="engine-disclosure engine-disclosure-standalone" id="engineDevDisclosure" ${devActiveCount > 0 ? 'open' : ''}>
            <summary class="engine-disclosure-summary">
              <div class="engine-row-copy">
                <div class="engine-radio-title-row">
                  <strong id="headingEngineResilience">Developer &amp; debug options</strong>
                  ${devActiveCount > 0 ? `<span class="engine-inline-pill is-recommended">${devActiveCount} active</span>` : ''}
                </div>
                <small>Allow patch failure tolerance, force APK version, and keep temporary working files.</small>
              </div>
              <span class="engine-disclosure-chevron" aria-hidden="true">▾</span>
            </summary>
            <div class="engine-list-group engine-disclosure-list">
              <div class="engine-list-row engine-toggle-row">
                <label class="engine-row-copy engine-toggle-label" for="toggleEngineContinueOnError">
                  <strong>Continue if a patch fails</strong>
                  <small>Disabled by default. When enabled, features from failed patches are omitted.</small>
                </label>
                <input type="checkbox" id="toggleEngineContinueOnError" class="engine-switch" ${opts.continueOnError ? 'checked' : ''}>
              </div>
              <div class="engine-list-row engine-toggle-row">
                <label class="engine-row-copy engine-toggle-label" for="toggleEngineForce">
                  <strong>Bypass APK version compatibility checks</strong>
                  <small>Continue patching even if the APK version is outside the recommended list.</small>
                </label>
                <input type="checkbox" id="toggleEngineForce" class="engine-switch" ${opts.force ? 'checked' : ''}>
              </div>
              <div class="engine-list-row engine-toggle-row">
                <label class="engine-row-copy engine-toggle-label" for="toggleEngineDisablePurge">
                  <strong>Keep temporary working files</strong>
                  <small>Retain extracted APK workspace files for inspection or debugging.</small>
                </label>
                <input type="checkbox" id="toggleEngineDisablePurge" class="engine-switch" ${opts.disablePurge ? 'checked' : ''}>
              </div>
              ${!isReseam ? `
              <div class="engine-inline-panel">
                <div class="engine-field-row">
                  <label class="engine-label" for="inputSecondaryBundle">
                    <span>Secondary Patch Bundle (Experimental)</span>
                    <small class="engine-field-help">Path to an extra .mpp bundle file to load alongside.</small>
                  </label>
                  <input type="text" id="inputSecondaryBundle" class="morphe-input" placeholder="/sdcard/.../extra-patches.mpp" value="${escapeHtml(opts.secondaryBundlePath || '')}">
                </div>
              </div>
              ` : ''}
            </div>
          </details>
        </div>
      </section>

      ${STATE.targetMode === 'root' ? `
      <!-- ROOT PERSISTENCE & UMOUNT (Root mode only) -->
      <section class="engine-section" aria-labelledby="headingEngineRootMount">
        <div class="engine-section-head">
          <h4 id="headingEngineRootMount">Root Mount Management</h4>
          <p class="engine-subtext">Manage active bind-mount state and automatic boot scripts for Magisk, KernelSU, or APatch.</p>
        </div>
        <div class="engine-group-card engine-root-card">
          <div class="engine-keystore-head">
            <span class="engine-keystore-label">Boot persistence status</span>
            <span id="rootPersistenceBadge" class="engine-status-pill is-info">service.d &amp; post-fs-data.d</span>
          </div>
          <div class="engine-action-row">
            <button type="button" id="btnTriggerUmount" class="engine-action-btn is-danger">Unmount</button>
            <button type="button" id="btnCheckMountStatus" class="engine-action-btn">Check Status</button>
          </div>
        </div>
      </section>
      ` : ''}
    </div>
  `;

  bindMorpheEngineEvents(container);
}

function refreshEngineSummaryUi(container) {
  const summaryEl = document.getElementById('engineSummaryLiveText');
  if (summaryEl) summaryEl.textContent = getMorpheEngineSummaryText();
  const isMod = hasCustomEngineOptions(STATE.morpheEngineOptions);
  const resetBtn = document.getElementById('btnResetEngineDefaults');
  if ((isMod && !resetBtn) || (!isMod && resetBtn)) {
    renderMorpheEnginePanel(container);
  }
}

function bindMorpheEngineEvents(container) {
  if (!container) return;

  const btnReset = document.getElementById('btnResetEngineDefaults');
  if (btnReset) {
    btnReset.onclick = () => {
      STATE.morpheEngineOptions = { ...DEFAULT_ENGINE_OPTIONS, selectedArchs: ['arm64-v8a'] };
      saveMorpheEngineOptions();
      renderMorpheEnginePanel(container);
      notifyEngineToast('Advanced settings reset to defaults.');
    };
  }

  container.querySelectorAll('input[name="optKeystoreMode"]').forEach(radio => {
    radio.onchange = () => {
      STATE.morpheEngineOptions.keystoreMode = radio.value;
      saveMorpheEngineOptions();
      renderMorpheEnginePanel(container);
    };
  });

  const inputPath = document.getElementById('inputEngineKeystorePath');
  if (inputPath) {
    inputPath.oninput = (e) => {
      STATE.morpheEngineOptions.customKeystorePath = e.target.value.trim();
      saveMorpheEngineOptions();
    };
  }
  const inputAlias = document.getElementById('inputEngineKeystoreAlias');
  if (inputAlias) {
    inputAlias.oninput = (e) => {
      STATE.morpheEngineOptions.keystoreAlias = e.target.value.trim();
      saveMorpheEngineOptions();
    };
  }
  const inputPass = document.getElementById('inputEngineKeystorePass');
  if (inputPass) {
    inputPass.oninput = (e) => {
      STATE.morpheEngineOptions.keystorePassword = e.target.value;
      saveMorpheEngineOptions();
    };
  }
  const inputSigner = document.getElementById('inputEngineSignerName');
  if (inputSigner) {
    inputSigner.oninput = (e) => {
      STATE.morpheEngineOptions.signerName = e.target.value.trim() || 'Morphe';
      saveMorpheEngineOptions();
      refreshEngineSummaryUi(container);
    };
  }

  const toggleStripLibs = document.getElementById('toggleEngineStripLibs');
  const archPanel = document.getElementById('engineArchChipsContainer');
  if (toggleStripLibs) {
    toggleStripLibs.onchange = () => {
      STATE.morpheEngineOptions.stripLibs = toggleStripLibs.checked;
      archPanel?.classList.toggle('hidden', !toggleStripLibs.checked);
      saveMorpheEngineOptions();
      refreshEngineSummaryUi(container);
    };
  }

  container.querySelectorAll('.engine-chip-btn').forEach(btn => {
    btn.onclick = () => {
      if (!STATE.morpheEngineOptions.stripLibs) return;
      const arch = btn.dataset.arch;
      const set = new Set(STATE.morpheEngineOptions.selectedArchs || []);
      if (set.has(arch)) {
        if (set.size > 1) set.delete(arch);
      } else {
        set.add(arch);
      }
      STATE.morpheEngineOptions.selectedArchs = Array.from(set);
      const isSelected = set.has(arch);
      btn.classList.toggle('active', isSelected);
      btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
      const checkEl = btn.querySelector('.chip-check');
      if (checkEl) checkEl.textContent = isSelected ? '✓' : '+';
      saveMorpheEngineOptions();
      refreshEngineSummaryUi(container);
    };
  });

  container.querySelectorAll('input[name="optBytecodeMode"]').forEach(radio => {
    radio.onchange = () => {
      STATE.morpheEngineOptions.bytecodeMode = radio.value;
      container.querySelectorAll('.engine-radio-row').forEach(el => {
        const input = el.querySelector('input[name="optBytecodeMode"]');
        if (input) el.classList.toggle('active', input.value === radio.value);
      });
      saveMorpheEngineOptions();
      refreshEngineSummaryUi(container);
    };
  });

  const bindDevToggle = (id, key) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.onchange = () => {
      STATE.morpheEngineOptions[key] = el.checked;
      saveMorpheEngineOptions();
      refreshEngineSummaryUi(container);
    };
  };
  bindDevToggle('toggleEngineContinueOnError', 'continueOnError');
  bindDevToggle('toggleEngineForce', 'force');
  bindDevToggle('toggleEngineDisablePurge', 'disablePurge');

  const toggleUpdateNotifier = document.getElementById('toggleEngineUpdateNotifier');
  if (toggleUpdateNotifier) {
    toggleUpdateNotifier.onchange = () => {
      STATE.morpheEngineOptions.includeUpdateNotifier = toggleUpdateNotifier.checked;
      saveMorpheEngineOptions();
      if (typeof savePatchSelectionDraft === 'function') savePatchSelectionDraft();
      renderMorpheEnginePanel(container);
      notifyEngineToast(toggleUpdateNotifier.checked
        ? `GitHub Update Notifications enabled for ${STATE.currentApp?.name || 'this app'}.`
        : 'GitHub Update Notifier disabled.');
    };
  }

  const inputUpdateTag = document.getElementById('inputEngineUpdateTag');
  if (inputUpdateTag) {
    inputUpdateTag.oninput = (e) => {
      STATE.morpheEngineOptions.updateNotifierTag = e.target.value.trim();
      saveMorpheEngineOptions();
      if (typeof savePatchSelectionDraft === 'function') savePatchSelectionDraft();
      refreshEngineSummaryUi(container);
    };
  }

  const toggleHideCompatDialog = document.getElementById('toggleEngineHideCompatDialog');
  if (toggleHideCompatDialog) {
    toggleHideCompatDialog.onchange = () => {
      STATE.morpheEngineOptions.hideCompatDialog = toggleHideCompatDialog.checked;
      saveMorpheEngineOptions();
      if (typeof savePatchSelectionDraft === 'function') savePatchSelectionDraft();
      refreshEngineSummaryUi(container);
      notifyEngineToast(toggleHideCompatDialog.checked
        ? 'Android compatibility dialog patch enabled for this build.'
        : 'Android compatibility dialog patch disabled.');
    };
  }

  const inputSecondary = document.getElementById('inputSecondaryBundle');
  if (inputSecondary) {
    inputSecondary.oninput = (e) => {
      STATE.morpheEngineOptions.secondaryBundlePath = e.target.value.trim();
      saveMorpheEngineOptions();
    };
  }

  const btnExportKs = document.getElementById('btnExportKeystore');
  if (btnExportKs) {
    btnExportKs.onclick = async () => {
      const ksPath = getPersistentKeystorePath();
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(ksPath);
          notifyEngineToast('Keystore path copied to clipboard.');
          return;
        }
      } catch (_) {}
      notifyEngineToast(`Keystore saved at ${ksPath}`);
    };
  }

  const btnImportKs = document.getElementById('btnImportKeystore');
  if (btnImportKs) {
    btnImportKs.onclick = () => {
      let ksInput = document.getElementById('inputImportKeystoreFile');
      if (!ksInput) {
        ksInput = document.createElement('input');
        ksInput.type = 'file';
        ksInput.id = 'inputImportKeystoreFile';
        ksInput.accept = '.keystore,.jks,.p12';
        ksInput.style.display = 'none';
        document.body.appendChild(ksInput);
      }
      ksInput.onchange = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (!STATE.daemonOnline) {
          notifyEngineToast('Start the local daemon to upload a custom keystore file.');
          return;
        }
        try {
          const form = new FormData();
          form.append('file', file, file.name);
          const headers = typeof daemonAuthHeaders === 'function' ? daemonAuthHeaders() : {};
          const res = await fetch(`${STATE.daemonUrl}/api/v1/storage/upload-keystore`, {
            method: 'POST',
            headers,
            body: form
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.path) {
            throw new Error(data.error || `HTTP ${res.status}`);
          }
          STATE.morpheEngineOptions.keystoreMode = 'custom';
          STATE.morpheEngineOptions.customKeystorePath = data.path;
          saveMorpheEngineOptions();
          renderMorpheEnginePanel(container);
          notifyEngineToast(`Custom keystore imported securely: ${data.name || file.name}`);
        } catch (err) {
          notifyEngineToast(`Failed to import keystore: ${err.message}`);
        }
      };
      ksInput.value = '';
      ksInput.click();
    };
  }

  const btnUmount = document.getElementById('btnTriggerUmount');
  if (btnUmount) {
    btnUmount.onclick = async () => {
      if (btnUmount.dataset.armed !== '1') {
        btnUmount.dataset.armed = '1';
        btnUmount.textContent = 'Tap again to confirm';
        setTimeout(() => {
          if (btnUmount.dataset.armed === '1') {
            btnUmount.dataset.armed = '0';
            btnUmount.textContent = 'Unmount';
          }
        }, 4000);
        return;
      }
      btnUmount.dataset.armed = '0';
      btnUmount.textContent = 'Unmount';
      try {
        const res = await fetch(`${STATE.daemonUrl}/api/v1/patch/umount`, {
          method: 'POST',
          headers: typeof daemonAuthHeaders === 'function' ? daemonAuthHeaders() : {}
        });
        const data = await res.json();
        notifyEngineToast(data.success ? (data.message || 'Unmounted successfully.') : (data.error || 'Failed to unmount.'));
      } catch (err) {
        notifyEngineToast(`Failed to unmount: ${err.message}`);
      }
    };
  }

  const btnCheckMount = document.getElementById('btnCheckMountStatus');
  if (btnCheckMount) {
    btnCheckMount.onclick = async () => {
      try {
        const res = await fetch(`${STATE.daemonUrl}/api/v1/patch/mount-status`, { headers: daemonAuthHeaders() });
        const data = await res.json();
        const badge = document.getElementById('rootPersistenceBadge');
        if (badge) {
          badge.classList.remove('is-info', 'is-ok', 'is-danger');
          if (data.is_mounted) {
            badge.textContent = `Active (${data.mounted_packages?.join(', ') || 'Mounted'})`;
            badge.classList.add('is-ok');
          } else {
            badge.textContent = 'No active mount';
            badge.classList.add('is-danger');
          }
        }
        notifyEngineToast(data.is_mounted ? 'Active mount detected on system.' : 'No active mount currently.');
      } catch (err) {
        notifyEngineToast(`Failed to check mount status: ${err.message}`);
      }
    };
  }
}
