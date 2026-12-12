/* ==========================================================================
   YouTube RVX — Build Engine & Advanced Options Manager
   Categorized engine configuration separated from application source patches:
     1. Keystore & Digital Signature (Persistent, Custom, Unsigned)
     2. CPU Architecture & Native Library Stripping (--striplibs)
     3. Bytecode Compilation Mode (--bytecode-mode, Morphe CLI only)
     4. Build Tolerance & Flow Control (--continue-on-error, -f, --disable-purge)
     5. Root Persistence & Mount Control (Root mode only)
   ========================================================================== */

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

function getMorpheEngineSummaryText() {
  const opts = STATE.morpheEngineOptions || {};
  const parts = [];

  if (opts.keystoreMode === 'unsigned') {
    parts.push('Unsigned');
  } else if (opts.keystoreMode === 'custom') {
    parts.push('Keystore Kustom');
  } else {
    parts.push('Keystore Persisten');
  }

  if (opts.stripLibs && Array.isArray(opts.selectedArchs) && opts.selectedArchs.length > 0) {
    parts.push(opts.selectedArchs.join(', '));
  } else {
    parts.push('Universal (Semua Arch)');
  }

  if (!isReseamEngineActive()) {
    parts.push(opts.bytecodeMode || 'STRIP_FAST');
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

  let stepIdx = 0;
  const nextStepCode = () => String(++stepIdx).padStart(2, '0');
  const stepKeystore = nextStepCode();
  const stepArch = nextStepCode();
  const stepBytecode = isReseam ? null : nextStepCode();
  const stepResilience = nextStepCode();
  const stepRoot = STATE.targetMode === 'root' ? nextStepCode() : null;

  container.innerHTML = `
    <div class="morphe-engine-layout">
      <!-- KEYSTORE & SIGNING -->
      <section class="engine-card" aria-labelledby="headingEngineKeystore">
        <div class="engine-card-header">
          <span class="engine-step-badge">${stepKeystore} · Penandatanganan Digital</span>
          <h4 id="headingEngineKeystore">Keystore &amp; Tanda Tangan APK</h4>
          <p class="engine-subtext">Pilih kunci kriptografis untuk menandatangani APK hasil patch agar pembaruan berikutnya tetap kompatibel.</p>
        </div>
        <div class="engine-radio-group" role="radiogroup" aria-label="Mode Keystore">
          <label class="engine-radio-item ${opts.keystoreMode === 'persistent' ? 'active' : ''}">
            <input type="radio" name="optKeystoreMode" value="persistent" ${opts.keystoreMode === 'persistent' ? 'checked' : ''}>
            <div class="engine-radio-content">
              <div class="engine-radio-title-row">
                <strong>Keystore Persisten</strong>
                <span class="engine-inline-pill is-recommended">Rekomendasi</span>
              </div>
              <small>Memakai kunci lokal yang sama agar update berikutnya bisa langsung ditimpa tanpa uninstall.</small>
            </div>
          </label>
          <label class="engine-radio-item ${opts.keystoreMode === 'custom' ? 'active' : ''}">
            <input type="radio" name="optKeystoreMode" value="custom" ${opts.keystoreMode === 'custom' ? 'checked' : ''}>
            <div class="engine-radio-content">
              <strong>Keystore Kustom</strong>
              <small>Gunakan berkas kunci Anda sendiri (.keystore, .jks, atau .p12).</small>
            </div>
          </label>
          <label class="engine-radio-item ${opts.keystoreMode === 'unsigned' ? 'active' : ''}">
            <input type="radio" name="optKeystoreMode" value="unsigned" ${opts.keystoreMode === 'unsigned' ? 'checked' : ''}>
            <div class="engine-radio-content">
              <strong>APK Tanpa Tanda Tangan</strong>
              <small>Menghasilkan APK mentah (--unsigned) untuk root mount atau ditandatangani manual.</small>
            </div>
          </label>
        </div>

        <div id="engineCustomKeystorePanel" class="engine-subpanel ${opts.keystoreMode === 'custom' ? '' : 'hidden'}">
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
              <label class="engine-label" for="inputEngineKeystorePass">Kata Sandi Keystore</label>
              <input type="password" id="inputEngineKeystorePass" class="morphe-input" placeholder="Opsional jika kosong" value="${escapeHtml(opts.keystorePassword || '')}">
            </div>
          </div>
        </div>

        <div id="enginePersistentKeystoreInfo" class="engine-keystore-box ${opts.keystoreMode === 'persistent' ? '' : 'hidden'}">
          <div class="engine-keystore-head">
            <span class="engine-keystore-label">Lokasi keystore bersama</span>
            <span class="engine-status-pill is-ok">Sinkron otomatis</span>
          </div>
          <div class="engine-keystore-path" title="/sdcard/RVX-Patcher/keystore/morphe.keystore">/sdcard/RVX-Patcher/keystore/morphe.keystore</div>
          <div class="engine-action-row">
            <button type="button" id="btnExportKeystore" class="engine-action-btn">Cadangkan / Salin Path</button>
            <button type="button" id="btnImportKeystore" class="engine-action-btn">Impor Keystore</button>
          </div>
        </div>

        <div class="engine-field-row engine-field-spaced">
          <label class="engine-label" for="inputEngineSignerName">Nama Penandatangan APK</label>
          <input type="text" id="inputEngineSignerName" class="morphe-input" placeholder="Morphe" value="${escapeHtml(opts.signerName || 'Morphe')}">
        </div>
      </section>

      <!-- CPU ARCHITECTURE & STRIP LIBS -->
      <section class="engine-card" aria-labelledby="headingEngineArch">
        <div class="engine-card-header">
          <span class="engine-step-badge">${stepArch} · Pustaka Native</span>
          <h4 id="headingEngineArch">Optimalisasi Arsitektur CPU</h4>
          <p class="engine-subtext">Pangkas pustaka native (.so) yang tidak dipakai perangkat Anda untuk menghemat ukuran APK (~50–60 MB).</p>
        </div>
        <div class="engine-toggle-row">
          <label class="engine-toggle-label" for="toggleEngineStripLibs">
            <span>Aktifkan pemangkasan arsitektur</span>
            <small>Hanya menyertakan pustaka CPU yang dipilih di bawah (--striplibs).</small>
          </label>
          <input type="checkbox" id="toggleEngineStripLibs" class="engine-switch" ${opts.stripLibs ? 'checked' : ''}>
        </div>
        <div id="engineArchChipsContainer" class="engine-chips-wrapper ${opts.stripLibs ? '' : 'disabled'}">
          ${archs.map(arch => `
            <button type="button" class="engine-chip-btn ${selectedArchs.has(arch) ? 'active' : ''}" data-arch="${arch}" aria-pressed="${selectedArchs.has(arch) ? 'true' : 'false'}">
              <span class="chip-check" aria-hidden="true">${selectedArchs.has(arch) ? '✓' : '+'}</span>
              <span>${arch}</span>
              ${arch === 'arm64-v8a' ? '<span class="chip-badge">Umum</span>' : ''}
            </button>
          `).join('')}
        </div>
      </section>

      ${stepBytecode ? `
      <!-- BYTECODE COMPILER MODE (Morphe CLI only) -->
      <section class="engine-card" aria-labelledby="headingEngineBytecode">
        <div class="engine-card-header">
          <span class="engine-step-badge">${stepBytecode} · Kompiler DEX</span>
          <h4 id="headingEngineBytecode">Mode Kompilasi Bytecode</h4>
          <p class="engine-subtext">Pilih strategi rekompilasi berkas DEX untuk mesin Morphe CLI.</p>
        </div>
        <div class="engine-radio-group" role="radiogroup" aria-label="Mode Kompilasi Bytecode">
          <label class="engine-radio-item ${opts.bytecodeMode === 'STRIP_FAST' ? 'active' : ''}">
            <input type="radio" name="optBytecodeMode" value="STRIP_FAST" ${opts.bytecodeMode === 'STRIP_FAST' ? 'checked' : ''}>
            <div class="engine-radio-content">
              <div class="engine-radio-title-row">
                <strong>STRIP_FAST</strong>
                <span class="engine-inline-pill is-recommended">Bawaan</span>
              </div>
              <small>Kompilasi paralel cepat dengan stripping kelas termodifikasi.</small>
            </div>
          </label>
          <label class="engine-radio-item ${opts.bytecodeMode === 'STRIP_SAFE' ? 'active' : ''}">
            <input type="radio" name="optBytecodeMode" value="STRIP_SAFE" ${opts.bytecodeMode === 'STRIP_SAFE' ? 'checked' : ''}>
            <div class="engine-radio-content">
              <strong>STRIP_SAFE (Aman / Bertahap)</strong>
              <small>Metode bertahap untuk APK dengan proteksi kode yang rumit.</small>
            </div>
          </label>
          <label class="engine-radio-item ${opts.bytecodeMode === 'FULL' ? 'active' : ''}">
            <input type="radio" name="optBytecodeMode" value="FULL" ${opts.bytecodeMode === 'FULL' ? 'checked' : ''}>
            <div class="engine-radio-content">
              <strong>FULL (Rekompresi Penuh)</strong>
              <small>Membangun ulang seluruh kelas bytecode dari awal (lebih lambat).</small>
            </div>
          </label>
        </div>
      </section>
      ` : ''}

      <!-- BUILD RESILIENCE & DEBUG -->
      <section class="engine-card" aria-labelledby="headingEngineResilience">
        <div class="engine-card-header">
          <span class="engine-step-badge">${stepResilience} · Alur Eksekusi &amp; Toleransi</span>
          <h4 id="headingEngineResilience">Ketahanan Build &amp; Debug</h4>
          <p class="engine-subtext">Atur perilaku mesin build saat menemukan peringatan atau berkas sementara.</p>
        </div>
        <div class="engine-toggle-list">
          <div class="engine-toggle-row">
            <label class="engine-toggle-label" for="toggleEngineContinueOnError">
              <span>Lanjutkan jika ada patch gagal</span>
              <small>Nonaktif secara bawaan. Jika aktif, APK bisa kehilangan fitur dari patch yang gagal.</small>
            </label>
            <input type="checkbox" id="toggleEngineContinueOnError" class="engine-switch" ${opts.continueOnError ? 'checked' : ''}>
          </div>
          <div class="engine-toggle-row">
            <label class="engine-toggle-label" for="toggleEngineForce">
              <span>Abaikan cek kompatibilitas versi APK</span>
              <small>Memaksa patching meski versi APK tidak tercantum resmi di rekomendasi sumber (-f).</small>
            </label>
            <input type="checkbox" id="toggleEngineForce" class="engine-switch" ${opts.force ? 'checked' : ''}>
          </div>
          <div class="engine-toggle-row">
            <label class="engine-toggle-label" for="toggleEngineDisablePurge">
              <span>Simpan berkas kerja sementara</span>
              <small>Menyimpan berkas DEX dan XML hasil dekompilasi untuk keperluan analitik atau debug.</small>
            </label>
            <input type="checkbox" id="toggleEngineDisablePurge" class="engine-switch" ${opts.disablePurge ? 'checked' : ''}>
          </div>
        </div>

        ${!isReseam ? `
        <div class="engine-field-row engine-field-divider">
          <label class="engine-label" for="inputSecondaryBundle">
            <span>Bundle Patch Sekunder (Eksperimental)</span>
            <small class="engine-field-help">Path berkas .mpp tambahan untuk dimuat bersamaan.</small>
          </label>
          <input type="text" id="inputSecondaryBundle" class="morphe-input" placeholder="/sdcard/.../extra-patches.mpp" value="${escapeHtml(opts.secondaryBundlePath || '')}">
        </div>
        ` : ''}
      </section>

      ${stepRoot ? `
      <!-- ROOT PERSISTENCE & UMOUNT (Root mode only) -->
      <section class="engine-card" aria-labelledby="headingEngineRootMount">
        <div class="engine-card-header">
          <span class="engine-step-badge">${stepRoot} · Root Persistence</span>
          <h4 id="headingEngineRootMount">Manajemen Mount &amp; Boot Script</h4>
          <p class="engine-subtext">Status bind-mount aktif di sistem serta script boot otomatis Magisk, KernelSU, atau APatch.</p>
        </div>
        <div class="engine-keystore-box">
          <div class="engine-keystore-head">
            <span class="engine-keystore-label">Status boot persistence</span>
            <span id="rootPersistenceBadge" class="engine-status-pill is-info">service.d &amp; post-fs-data.d</span>
          </div>
          <div class="engine-action-row">
            <button type="button" id="btnTriggerUmount" class="engine-action-btn is-danger">Lepas Mount (Umount)</button>
            <button type="button" id="btnCheckMountStatus" class="engine-action-btn">Cek Status Mount</button>
          </div>
        </div>
      </section>
      ` : ''}
    </div>
  `;

  bindMorpheEngineEvents(container);
}

function bindMorpheEngineEvents(container) {
  if (!container) return;

  container.querySelectorAll('input[name="optKeystoreMode"]').forEach(radio => {
    radio.onchange = () => {
      STATE.morpheEngineOptions.keystoreMode = radio.value;
      container.querySelectorAll('.engine-radio-item').forEach(el => {
        const input = el.querySelector('input[name="optKeystoreMode"]');
        if (input) el.classList.toggle('active', input.value === radio.value);
      });
      const subpanel = document.getElementById('engineCustomKeystorePanel');
      if (subpanel) subpanel.classList.toggle('hidden', radio.value !== 'custom');
      const infoPersist = document.getElementById('enginePersistentKeystoreInfo');
      if (infoPersist) infoPersist.classList.toggle('hidden', radio.value !== 'persistent');
      saveMorpheEngineOptions();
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
    };
  }

  const toggleStripLibs = document.getElementById('toggleEngineStripLibs');
  const chipsWrapper = document.getElementById('engineArchChipsContainer');
  if (toggleStripLibs) {
    toggleStripLibs.onchange = () => {
      STATE.morpheEngineOptions.stripLibs = toggleStripLibs.checked;
      chipsWrapper?.classList.toggle('disabled', !toggleStripLibs.checked);
      saveMorpheEngineOptions();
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
    };
  });

  container.querySelectorAll('input[name="optBytecodeMode"]').forEach(radio => {
    radio.onchange = () => {
      STATE.morpheEngineOptions.bytecodeMode = radio.value;
      container.querySelectorAll('.engine-radio-item').forEach(el => {
        const input = el.querySelector('input[name="optBytecodeMode"]');
        if (input) el.classList.toggle('active', input.value === radio.value);
      });
      saveMorpheEngineOptions();
    };
  });

  const toggleContinue = document.getElementById('toggleEngineContinueOnError');
  if (toggleContinue) {
    toggleContinue.onchange = () => {
      STATE.morpheEngineOptions.continueOnError = toggleContinue.checked;
      saveMorpheEngineOptions();
    };
  }
  const toggleForce = document.getElementById('toggleEngineForce');
  if (toggleForce) {
    toggleForce.onchange = () => {
      STATE.morpheEngineOptions.force = toggleForce.checked;
      saveMorpheEngineOptions();
    };
  }
  const togglePurge = document.getElementById('toggleEngineDisablePurge');
  if (togglePurge) {
    togglePurge.onchange = () => {
      STATE.morpheEngineOptions.disablePurge = togglePurge.checked;
      saveMorpheEngineOptions();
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
            btnUmount.textContent = 'Lepas Mount (Umount)';
          }
        }, 4000);
        return;
      }
      btnUmount.dataset.armed = '0';
      btnUmount.textContent = 'Lepas Mount (Umount)';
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
