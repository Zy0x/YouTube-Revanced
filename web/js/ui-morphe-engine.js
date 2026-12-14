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
  includeUpdateNotifier: false
};

function saveMorpheEngineOptions() {
  try {
    RVX_STORAGE.local.setItem('rvx_morphe_engine_config', JSON.stringify(STATE.morpheEngineOptions));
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
  if (STATE.targetMode === 'non-root' && !isReseam && Boolean(o.includeUpdateNotifier)) return true;
  if (!isReseam && Boolean((o.secondaryBundlePath || '').trim())) return true;
  return false;
}

function getMorpheEngineSummaryText() {
  const opts = STATE.morpheEngineOptions || {};
  const parts = [];

  if (opts.keystoreMode === 'unsigned') {
    parts.push('Tanpa Tanda Tangan');
  } else if (opts.keystoreMode === 'custom') {
    parts.push('Keystore Kustom');
  } else {
    parts.push('Keystore Persisten');
  }

  if (opts.stripLibs && Array.isArray(opts.selectedArchs) && opts.selectedArchs.length > 0) {
    parts.push(opts.selectedArchs.join(', '));
  } else {
    parts.push('Semua arsitektur');
  }

  if (!isReseamEngineActive()) {
    parts.push(opts.bytecodeMode || 'STRIP_FAST');
    if (STATE.targetMode === 'non-root' && opts.includeUpdateNotifier) {
      parts.push('Notif Update GitHub');
    }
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
          <span class="engine-summary-kicker">${isModified ? 'Pengaturan disesuaikan' : 'Pengaturan bawaan aktif'}</span>
          <strong class="engine-summary-val" id="engineSummaryLiveText">${escapeHtml(getMorpheEngineSummaryText())}</strong>
        </div>
        ${isModified ? '<button type="button" id="btnResetEngineDefaults" class="engine-reset-btn">Atur ulang</button>' : ''}
      </div>

      <!-- 01: TANDA TANGAN APK -->
      <section class="engine-section" aria-labelledby="headingEngineKeystore">
        <div class="engine-section-head">
          <h4 id="headingEngineKeystore">Tanda Tangan APK</h4>
          <p class="engine-subtext">Menjaga identitas APK agar pembaruan berikutnya tetap bisa langsung dipasang.</p>
        </div>
        <div class="engine-group-card">
          <div class="engine-list-group" role="radiogroup" aria-label="Mode Keystore">
            <label class="engine-list-row engine-radio-row ${opts.keystoreMode === 'persistent' ? 'active' : ''}">
              <input type="radio" name="optKeystoreMode" value="persistent" ${opts.keystoreMode === 'persistent' ? 'checked' : ''}>
              <div class="engine-row-copy">
                <div class="engine-radio-title-row">
                  <strong>Keystore Persisten</strong>
                  <span class="engine-inline-pill is-recommended">Rekomendasi</span>
                </div>
                <small>Update berikutnya bisa langsung ditimpa tanpa menghapus aplikasi lama.</small>
              </div>
            </label>
            <label class="engine-list-row engine-radio-row ${opts.keystoreMode === 'custom' ? 'active' : ''}">
              <input type="radio" name="optKeystoreMode" value="custom" ${opts.keystoreMode === 'custom' ? 'checked' : ''}>
              <div class="engine-row-copy">
                <strong>Keystore Kustom</strong>
                <small>Gunakan berkas kunci milik Anda sendiri (.keystore, .jks, atau .p12).</small>
              </div>
            </label>
            <label class="engine-list-row engine-radio-row ${opts.keystoreMode === 'unsigned' ? 'active' : ''}">
              <input type="radio" name="optKeystoreMode" value="unsigned" ${opts.keystoreMode === 'unsigned' ? 'checked' : ''}>
              <div class="engine-row-copy">
                <strong>Tanpa Tanda Tangan</strong>
                <small>Hasilkan APK mentah untuk pemasangan root atau tanda tangan manual.</small>
              </div>
            </label>
          </div>

          <div id="engineCustomKeystorePanel" class="engine-inline-panel ${opts.keystoreMode === 'custom' ? '' : 'hidden'}">
            <div class="engine-field-row">
              <label class="engine-label" for="inputEngineKeystorePath">Lokasi Berkas Keystore</label>
              <input type="text" id="inputEngineKeystorePath" class="morphe-input" placeholder="/sdcard/.../kunci.keystore" value="${escapeHtml(opts.customKeystorePath || '')}">
            </div>
            <div class="engine-fields-grid">
              <div class="engine-field-row">
                <label class="engine-label" for="inputEngineKeystoreAlias">Key Alias</label>
                <input type="text" id="inputEngineKeystoreAlias" class="morphe-input" placeholder="Morphe Key" value="${escapeHtml(opts.keystoreAlias || '')}">
              </div>
              <div class="engine-field-row">
                <label class="engine-label" for="inputEngineKeystorePass">Kata Sandi</label>
                <input type="password" id="inputEngineKeystorePass" class="morphe-input" placeholder="Opsional jika kosong" value="${escapeHtml(opts.keystorePassword || '')}">
              </div>
            </div>
          </div>

          ${opts.keystoreMode !== 'unsigned' ? `
          <details class="engine-disclosure" id="engineKeystoreManage">
            <summary class="engine-disclosure-summary">
              <span>Kelola keystore &amp; nama penandatangan</span>
              <span class="engine-disclosure-chevron" aria-hidden="true">▾</span>
            </summary>
            <div class="engine-disclosure-body">
              ${opts.keystoreMode === 'persistent' ? `
              <div id="enginePersistentKeystoreInfo" class="engine-ks-manage">
                <div class="engine-keystore-head">
                  <span class="engine-keystore-label">Lokasi keystore lokal</span>
                  <span class="engine-status-pill is-ok">Sinkron otomatis</span>
                </div>
                <div class="engine-keystore-path-row">
                  <code class="engine-keystore-path-text">/sdcard/<wbr>RVX-Patcher/<wbr>keystore/<wbr>morphe.keystore</code>
                  <button type="button" id="btnExportKeystore" class="engine-mini-btn">Salin</button>
                </div>
                <button type="button" id="btnImportKeystore" class="engine-action-btn engine-action-full">Impor berkas keystore (.keystore / .jks / .p12)</button>
              </div>
              ` : ''}
              <div class="engine-field-row">
                <label class="engine-label" for="inputEngineSignerName">Nama Penandatangan APK</label>
                <input type="text" id="inputEngineSignerName" class="morphe-input" placeholder="Morphe" value="${escapeHtml(opts.signerName || 'Morphe')}">
              </div>
            </div>
          </details>
          ` : ''}
        </div>
      </section>

      <!-- 02: UKURAN APK & PROSESOR -->
      <section class="engine-section" aria-labelledby="headingEngineArch">
        <div class="engine-section-head">
          <h4 id="headingEngineArch">Ukuran APK &amp; Prosesor</h4>
          <p class="engine-subtext">Hemat ruang penyimpanan dengan hanya menyertakan dukungan prosesor perangkat Anda.</p>
        </div>
        <div class="engine-group-card">
          <div class="engine-list-row engine-toggle-row">
            <label class="engine-row-copy engine-toggle-label" for="toggleEngineStripLibs">
              <strong>Pangkas arsitektur CPU lain</strong>
              <small>Mengurangi ukuran APK hingga ~50 MB dengan memilih prosesor target.</small>
            </label>
            <input type="checkbox" id="toggleEngineStripLibs" class="engine-switch" ${opts.stripLibs ? 'checked' : ''}>
          </div>
          <div id="engineArchChipsContainer" class="engine-arch-panel ${opts.stripLibs ? '' : 'hidden'}">
            <span class="engine-arch-caption">Pilih arsitektur yang dipertahankan:</span>
            <div class="engine-chips-wrapper">
              ${archs.map(arch => `
                <button type="button" class="engine-chip-btn ${selectedArchs.has(arch) ? 'active' : ''}" data-arch="${arch}" aria-pressed="${selectedArchs.has(arch) ? 'true' : 'false'}">
                  <span class="chip-check" aria-hidden="true">${selectedArchs.has(arch) ? '✓' : '+'}</span>
                  <span>${arch}</span>
                  ${arch === 'arm64-v8a' ? '<span class="chip-badge">Umum</span>' : ''}
                </button>
              `).join('')}
            </div>
          </div>
        </div>
      </section>

      ${!isReseam ? `
      <!-- 03: MODE KOMPILASI BYTECODE (Morphe CLI only) -->
      <section class="engine-section" aria-labelledby="headingEngineBytecode">
        <div class="engine-section-head">
          <h4 id="headingEngineBytecode">Mode Kompilasi Bytecode</h4>
          <p class="engine-subtext">Strategi penyusunan ulang kode aplikasi pada mesin Morphe CLI.</p>
        </div>
        <div class="engine-group-card">
          <div class="engine-list-group" role="radiogroup" aria-label="Mode Kompilasi Bytecode">
            <label class="engine-list-row engine-radio-row ${opts.bytecodeMode === 'STRIP_FAST' ? 'active' : ''}">
              <input type="radio" name="optBytecodeMode" value="STRIP_FAST" ${opts.bytecodeMode === 'STRIP_FAST' ? 'checked' : ''}>
              <div class="engine-row-copy">
                <div class="engine-radio-title-row">
                  <strong>Cepat (STRIP_FAST)</strong>
                  <span class="engine-inline-pill is-recommended">Bawaan</span>
                </div>
                <small>Kompilasi paralel berkecepatan tinggi untuk penggunaan sehari-hari.</small>
              </div>
            </label>
            <label class="engine-list-row engine-radio-row ${opts.bytecodeMode === 'STRIP_SAFE' ? 'active' : ''}">
              <input type="radio" name="optBytecodeMode" value="STRIP_SAFE" ${opts.bytecodeMode === 'STRIP_SAFE' ? 'checked' : ''}>
              <div class="engine-row-copy">
                <strong>Aman / Bertahap (STRIP_SAFE)</strong>
                <small>Lebih stabil untuk APK yang memiliki proteksi kode rumit.</small>
              </div>
            </label>
            <label class="engine-list-row engine-radio-row ${opts.bytecodeMode === 'FULL' ? 'active' : ''}">
              <input type="radio" name="optBytecodeMode" value="FULL" ${opts.bytecodeMode === 'FULL' ? 'checked' : ''}>
              <div class="engine-row-copy">
                <strong>Penuh (FULL)</strong>
                <small>Membangun ulang seluruh bytecode dari awal (proses lebih lama).</small>
              </div>
            </label>
          </div>
        </div>
      </section>
      ` : ''}

      ${STATE.targetMode === 'non-root' ? `
      <!-- 03B: NOTIFIKASI UPDATE GITHUB (Non-root, Opsional per Aplikasi) -->
      <section class="engine-section" aria-labelledby="headingEngineUpdateNotifier">
        <div class="engine-section-head">
          <h4 id="headingEngineUpdateNotifier">Notifikasi Update GitHub</h4>
          <p class="engine-subtext">Cek pembaruan rilis Non-root otomatis via Atom/CDN (anti-limit GitHub).</p>
        </div>
        <div class="engine-group-card">
          ${!isReseam ? `
          <div class="engine-list-row engine-toggle-row">
            <label class="engine-row-copy engine-toggle-label" for="toggleEngineUpdateNotifier">
              <div class="engine-radio-title-row">
                <strong>Sertakan Notifikasi Update GitHub</strong>
                <span class="engine-inline-pill">Opsional</span>
              </div>
              <small>Aktifkan hanya jika APK Non-root untuk ${escapeHtml(STATE.currentApp?.name || 'aplikasi ini')} Anda publikasikan di <code>Zy0x/YouTube-Revanced</code> (misalnya YouTube).</small>
            </label>
            <input type="checkbox" id="toggleEngineUpdateNotifier" class="engine-switch" ${opts.includeUpdateNotifier ? 'checked' : ''}>
          </div>
          ` : `
          <div class="engine-list-row">
            <div class="engine-row-copy">
              <strong>Khusus sumber Morphe (.mpp)</strong>
              <small>Add-on Notifikasi Update GitHub belum mendukung bundel Reseam (.reseam).</small>
            </div>
          </div>
          `}
        </div>
      </section>
      ` : ''}

      <!-- OPSI PENGEMBANG & DEBUG (Collapsible) -->
      <section class="engine-section" aria-labelledby="headingEngineResilience">
        <div class="engine-group-card">
          <details class="engine-disclosure engine-disclosure-standalone" id="engineDevDisclosure" ${devActiveCount > 0 ? 'open' : ''}>
            <summary class="engine-disclosure-summary">
              <div class="engine-row-copy">
                <div class="engine-radio-title-row">
                  <strong id="headingEngineResilience">Opsi pengembang &amp; debug</strong>
                  ${devActiveCount > 0 ? `<span class="engine-inline-pill is-recommended">${devActiveCount} aktif</span>` : ''}
                </div>
                <small>Toleransi gagal patch, paksa versi APK, dan simpan berkas kerja sementara.</small>
              </div>
              <span class="engine-disclosure-chevron" aria-hidden="true">▾</span>
            </summary>
            <div class="engine-list-group engine-disclosure-list">
              <div class="engine-list-row engine-toggle-row">
                <label class="engine-row-copy engine-toggle-label" for="toggleEngineContinueOnError">
                  <strong>Lanjutkan jika ada patch gagal</strong>
                  <small>Nonaktif secara bawaan. Jika aktif, fitur dari patch yang gagal tidak ikut terpasang.</small>
                </label>
                <input type="checkbox" id="toggleEngineContinueOnError" class="engine-switch" ${opts.continueOnError ? 'checked' : ''}>
              </div>
              <div class="engine-list-row engine-toggle-row">
                <label class="engine-row-copy engine-toggle-label" for="toggleEngineForce">
                  <strong>Abaikan cek kompatibilitas versi APK</strong>
                  <small>Tetap lanjutkan patching walau versi APK tidak tercantum di daftar rekomendasi.</small>
                </label>
                <input type="checkbox" id="toggleEngineForce" class="engine-switch" ${opts.force ? 'checked' : ''}>
              </div>
              <div class="engine-list-row engine-toggle-row">
                <label class="engine-row-copy engine-toggle-label" for="toggleEngineDisablePurge">
                  <strong>Simpan berkas kerja sementara</strong>
                  <small>Pertahankan berkas hasil bongkar APK untuk keperluan pemeriksaan atau debug.</small>
                </label>
                <input type="checkbox" id="toggleEngineDisablePurge" class="engine-switch" ${opts.disablePurge ? 'checked' : ''}>
              </div>
              ${!isReseam ? `
              <div class="engine-inline-panel">
                <div class="engine-field-row">
                  <label class="engine-label" for="inputSecondaryBundle">
                    <span>Bundle Patch Sekunder (Eksperimental)</span>
                    <small class="engine-field-help">Path berkas .mpp tambahan untuk dimuat bersamaan.</small>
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
          <h4 id="headingEngineRootMount">Manajemen Mount Root</h4>
          <p class="engine-subtext">Kelola status bind-mount aktif dan skrip boot otomatis Magisk, KernelSU, atau APatch.</p>
        </div>
        <div class="engine-group-card engine-root-card">
          <div class="engine-keystore-head">
            <span class="engine-keystore-label">Status boot persistence</span>
            <span id="rootPersistenceBadge" class="engine-status-pill is-info">service.d &amp; post-fs-data.d</span>
          </div>
          <div class="engine-action-row">
            <button type="button" id="btnTriggerUmount" class="engine-action-btn is-danger">Lepas Mount</button>
            <button type="button" id="btnCheckMountStatus" class="engine-action-btn">Cek Status</button>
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
      notifyEngineToast('Pengaturan lanjutan dikembalikan ke bawaan.');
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
      refreshEngineSummaryUi(container);
      notifyEngineToast(toggleUpdateNotifier.checked
        ? `Notifikasi Update GitHub diaktifkan untuk ${STATE.currentApp?.name || 'aplikasi ini'}.`
        : 'Notifikasi Update GitHub dinonaktifkan.');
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
      const ksPath = '/sdcard/RVX-Patcher/keystore/morphe.keystore';
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(ksPath);
          notifyEngineToast('Path keystore disalin ke clipboard.');
          return;
        }
      } catch (_) {}
      notifyEngineToast(`Keystore tersimpan di ${ksPath}`);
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
      ksInput.onchange = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        STATE.morpheEngineOptions.keystoreMode = 'custom';
        STATE.morpheEngineOptions.customKeystorePath = file.name;
        saveMorpheEngineOptions();
        renderMorpheEnginePanel(container);
        notifyEngineToast(`Keystore kustom dipilih: ${file.name}`);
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
        btnUmount.textContent = 'Ketuk lagi untuk konfirmasi';
        setTimeout(() => {
          if (btnUmount.dataset.armed === '1') {
            btnUmount.dataset.armed = '0';
            btnUmount.textContent = 'Lepas Mount';
          }
        }, 4000);
        return;
      }
      btnUmount.dataset.armed = '0';
      btnUmount.textContent = 'Lepas Mount';
      try {
        const res = await fetch(`${STATE.daemonUrl}/api/v1/patch/umount`, {
          method: 'POST',
          headers: typeof daemonAuthHeaders === 'function' ? daemonAuthHeaders() : {}
        });
        const data = await res.json();
        notifyEngineToast(data.success ? (data.message || 'Berhasil melepas mount.') : (data.error || 'Gagal melepas mount.'));
      } catch (err) {
        notifyEngineToast(`Gagal melepas mount: ${err.message}`);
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
            badge.textContent = `Aktif (${data.mounted_packages?.join(', ') || 'Mounted'})`;
            badge.classList.add('is-ok');
          } else {
            badge.textContent = 'Tidak ada mount aktif';
            badge.classList.add('is-danger');
          }
        }
        notifyEngineToast(data.is_mounted ? 'Mount terdeteksi aktif pada sistem.' : 'Tidak ada mount aktif saat ini.');
      } catch (err) {
        notifyEngineToast(`Gagal memeriksa status mount: ${err.message}`);
      }
    };
  }
}
