/**
 * RVX Patcher - MicroG / GmsCore Manager & Stock APK Downloader
 * Handles MicroG variant selection, installation link/trigger,
 * package detection, and stock YouTube APK downloading.
 */

const MICROG_VARIANTS = {
  revanced: {
    name: 'ReVanced GmsCore',
    pkg: 'app.revanced.android.gms',
    url: 'https://github.com/ReVanced/GmsCore/releases/latest/download/app.revanced.android.gms-24.10.17-signed.apk'
  },
  inotia00: {
    name: 'mMicroG by Inotia00',
    pkg: 'app.revanced.android.gms',
    url: 'https://github.com/inotia00/mMicroG/releases/latest/download/microg.apk'
  },
  huawei: {
    name: 'GmsCore (Huawei/Honor)',
    pkg: 'app.revanced.android.gms',
    url: 'https://github.com/ReVanced/GmsCore/releases/latest/download/app.revanced.android.gms-24.10.17-hw-signed.apk'
  },
  vanced: {
    name: 'Vanced MicroG',
    pkg: 'com.mgoogle.android.gms',
    url: 'https://github.com/TeamVanced/VancedMicroG/releases/download/v0.2.24.220220/microg.apk'
  }
};

function openMicrogManagerModal() {
  const modal = document.getElementById('smartMicrogModal');
  if (!modal) return;

  const detectTitle = document.getElementById('microgDetectTitle');
  const detectSub = document.getElementById('microgModalMsg');
  const detectIcon = document.getElementById('microgDetectIcon');

  let installedPkg = null;
  let installedName = null;
  if (window.RVXNativeBridge?.isPackageInstalled) {
    if (window.RVXNativeBridge.isPackageInstalled('app.revanced.android.gms')) {
      installedPkg = 'app.revanced.android.gms';
      installedName = 'ReVanced GmsCore';
    } else if (window.RVXNativeBridge.isPackageInstalled('com.mgoogle.android.gms')) {
      installedPkg = 'com.mgoogle.android.gms';
      installedName = 'Vanced MicroG / mMicroG';
    }
  }

  if (!installedPkg && STATE.daemonOnline && STATE.daemonStatus?.is_android && STATE.daemonStatus?.microg_installed) { installedPkg = STATE.daemonStatus.microg_package; installedName = STATE.daemonStatus.microg_variant || 'GmsCore'; }
  const canInspect = Boolean(window.RVXNativeBridge?.isPackageInstalled || (STATE.daemonOnline && STATE.daemonStatus?.is_android));
  if (installedPkg) {
    if (detectTitle) detectTitle.textContent = `Terpasang: ${installedName}`;
    if (detectSub) detectSub.textContent = 'MicroG sudah aktif di perangkat Anda. YouTube RVX siap digunakan untuk login Google.';
    if (detectIcon) detectIcon.textContent = '✓';
  } else if (!canInspect) {
    if (detectTitle) detectTitle.textContent = 'GmsCore belum dapat diperiksa';
    if (detectSub) detectSub.textContent = 'Buka melalui aplikasi atau WebUI modul untuk memeriksa paket yang terpasang. Anda juga dapat mengunduh GmsCore di bawah.';
    if (detectIcon) detectIcon.textContent = 'i';
  } else {
    if (detectTitle) detectTitle.textContent = 'GmsCore belum terpasang';
    if (detectSub) detectSub.textContent = 'YouTube RVX Non-Root wajib memerlukan MicroG agar tidak crash dan dapat masuk ke akun Google Anda.';
    if (detectIcon) detectIcon.textContent = '!';
  }

  const variantCards = modal.querySelectorAll('.microg-variant-card');
  variantCards.forEach(card => {
    card.onclick = () => {
      variantCards.forEach(c => c.classList.remove('active'));
      card.classList.add('active');
      const radio = card.querySelector('input[type="radio"]');
      if (radio) radio.checked = true;
    };
  });

  const btnDownload = document.getElementById('btnMicrogDownloadInstall');
  if (btnDownload) {
    btnDownload.onclick = () => {
      const selectedRadio = modal.querySelector('input[name="microg_choice"]:checked');
      const variantKey = selectedRadio?.value || 'revanced';
      const variant = MICROG_VARIANTS[variantKey] || MICROG_VARIANTS.revanced;

      if (window.RVXNativeBridge?.openBrowser) {
        window.RVXNativeBridge.openBrowser(variant.url);
      } else {
        window.open(variant.url, '_blank');
      }
      if (typeof showToast === 'function') {
        showToast(`Membuka unduhan: ${variant.name}...`);
      }
      modal.classList.add('hidden');
    };
  }

  const btnIgnore = document.getElementById('btnMicrogIgnore');
  if (btnIgnore) {
    btnIgnore.onclick = () => modal.classList.add('hidden');
  }

  const btnClose = document.getElementById('btnCloseMicrogModal');
  if (btnClose) {
    btnClose.onclick = () => modal.classList.add('hidden');
  }

  modal.classList.remove('hidden');
}

function adjustMicrogForMode(mode) {
  const microgPatchNames = ['gmscore-support', 'microg-support', 'GmsCore Support', 'MicroG Support'];
  const foundPatch = STATE.patches.find(p =>
    microgPatchNames.some(m => p.name.toLowerCase().includes('microg') || p.name.toLowerCase().includes('gmscore'))
  );

  if (!foundPatch) return;

  if (mode === 'root') {
    // Mode Root: disable MicroG
    STATE.selectedPatches.delete(foundPatch.name);
  } else {
    // Mode Non-Root: enable MicroG
    STATE.selectedPatches.add(foundPatch.name);
  }
}

function checkMicrogSmartWarning(patchName, newCheckedState) {
  const isMicrog = patchName.toLowerCase().includes('microg') || patchName.toLowerCase().includes('gmscore');
  if (!isMicrog) return;

  const modal = document.getElementById('smartMicrogModal');
  const title = document.getElementById('microgModalTitle');
  const msg = document.getElementById('microgModalMsg');
  const btnFix = document.getElementById('btnMicrogAutoFix');
  const btnIgnore = document.getElementById('btnMicrogIgnore');

  if (!modal) return;

  if (STATE.targetMode === 'root' && newCheckedState === true) {
    if (title) title.textContent = 'Peringatan: Mode Root Terpilih';
    if (msg) msg.textContent = 'Anda sedang menggunakan Mode Root. Patch GmsCore/MicroG biasanya tidak diperlukan untuk perangkat Root dan dapat menyebabkan konflik atau crash. Ingin perbaiki otomatis (uncheck)?';
    if (btnFix) {
      btnFix.textContent = 'Perbaiki Otomatis (Uncheck)';
      btnFix.onclick = () => {
        STATE.selectedPatches.delete(patchName);
        renderMorphePatchList(STATE.activeScreen === 'wizard' ? 'wizardPatchCategoriesContainer' : 'patchCategoriesContainer');
        modal.classList.add('hidden');
      };
    }
    if (btnIgnore) {
      btnIgnore.onclick = () => modal.classList.add('hidden');
    }
    modal.classList.remove('hidden');
  } else if (STATE.targetMode === 'non-root' && newCheckedState === false) {
    if (title) title.textContent = 'Peringatan: Mode Non-Root Terpilih';
    if (msg) msg.textContent = 'Anda berada di Mode Non-Root. Tanpa patch GmsCore/MicroG, aplikasi tidak akan bisa login ke Akun Google pada perangkat tanpa root. Ingin centang otomatis kembali?';
    if (btnFix) {
      btnFix.textContent = 'Centang Otomatis (Check)';
      btnFix.onclick = () => {
        STATE.selectedPatches.add(patchName);
        renderMorphePatchList(STATE.activeScreen === 'wizard' ? 'wizardPatchCategoriesContainer' : 'patchCategoriesContainer');
        modal.classList.add('hidden');
      };
    }
    if (btnIgnore) {
      btnIgnore.onclick = () => modal.classList.add('hidden');
    }
    modal.classList.remove('hidden');
  }
}
