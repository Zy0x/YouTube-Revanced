/**
 * RVX Patcher - MicroG / GmsCore Manager & Stock APK Downloader
 * Handles MicroG variant selection, installation link/trigger,
 * package detection, and stock YouTube APK downloading.
 */

const MICROG_CACHE_KEY = 'rvx_microg_release_cache_v2';
const MICROG_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

const MICROG_VARIANTS = {
  morphe: {
    name: 'Morphe MicroG RE',
    pkg: 'app.revanced.android.gms',
    repo: 'MorpheApp/MicroG-RE',
    defaultTag: 'v7.6.1',
    url: 'https://github.com/MorpheApp/MicroG-RE/releases/latest',
    matchAsset: name => /^microg-[^/]+\.apk$/i.test(name) && !/-(noicon|arm64-v8a|armeabi-v7a)/i.test(name)
  },
  revanced: {
    name: 'ReVanced GmsCore',
    pkg: 'app.revanced.android.gms',
    repo: 'ReVanced/GmsCore',
    defaultTag: 'v0.3.13.2.250932',
    url: 'https://github.com/ReVanced/GmsCore/releases/latest',
    matchAsset: name => /^app\.revanced\.android\.gms-.*-signed\.apk$/i.test(name) && !/-hw-/i.test(name)
  },
  reseam: {
    name: 'Reseam GmsCore',
    pkg: 'app.revanced.android.gms',
    repo: 'Reseam/gmscore',
    defaultTag: 'v0.3.18.252432-r2',
    url: 'https://github.com/Reseam/gmscore/releases/latest',
    matchAsset: name => /^reseam-gmscore-.*\.apk$/i.test(name) && !/-huawei\.apk$/i.test(name)
  },
  huawei: {
    name: 'GmsCore (Huawei/Honor)',
    pkg: 'app.revanced.android.gms',
    repo: 'ReVanced/GmsCore',
    defaultTag: 'v0.3.13.2.250932',
    url: 'https://github.com/ReVanced/GmsCore/releases/latest',
    matchAsset: name => /^app\.revanced\.android\.gms-.*-hw-signed\.apk$/i.test(name)
  },
  vanced: {
    name: 'Vanced MicroG (Legacy)',
    pkg: 'com.mgoogle.android.gms',
    repo: 'TeamVanced/VancedMicroG',
    defaultTag: 'v0.2.24.220220',
    url: 'https://github.com/TeamVanced/VancedMicroG/releases/latest',
    matchAsset: name => /\.apk$/i.test(name)
  }
};

function selectMicrogAssetUrl(variantKey, releaseData) {
  const variant = MICROG_VARIANTS[variantKey];
  if (!variant) return null;
  const assets = Array.isArray(releaseData?.assets) ? releaseData.assets : [];
  const matched = assets.find(a => typeof a?.name === 'string' && typeof a?.browser_download_url === 'string' && variant.matchAsset(a.name));
  return {
    tag: typeof releaseData?.tag_name === 'string' && releaseData.tag_name.trim() ? releaseData.tag_name.trim() : variant.defaultTag,
    url: matched?.browser_download_url || releaseData?.html_url || variant.url,
    directApk: Boolean(matched?.browser_download_url)
  };
}

function getPreferredMicrogVariant(state = typeof STATE !== 'undefined' ? STATE : {}) {
  let engine = String(state?.patchEngine || '').toLowerCase();
  if (!engine && typeof getActivePatchEngine === 'function') {
    engine = String(getActivePatchEngine() || '').toLowerCase();
  }
  const activeSrc = state?.selectedSource
    || (Array.isArray(state?.sources) ? state.sources.find(s => s.id === state.currentSource) : null);
  const sourceText = `${activeSrc?.id || ''} ${activeSrc?.name || ''} ${activeSrc?.repository || activeSrc?.repo || ''}`.toLowerCase();
  if (engine === 'reseam' || sourceText.includes('reseam')) return 'reseam';
  if (engine === 'morphe' || sourceText.includes('morphe')) return 'morphe';
  return 'morphe';
}

function readMicrogReleaseCache() {
  try {
    const raw = globalThis.localStorage?.getItem(MICROG_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeMicrogReleaseCache(cache) {
  try {
    globalThis.localStorage?.setItem(MICROG_CACHE_KEY, JSON.stringify(cache));
  } catch {}
}

async function fetchRepoLatestMicrog(repo) {
  const cache = readMicrogReleaseCache();
  const cached = cache[repo];
  if (cached && Date.now() - Number(cached.fetchedAt || 0) < MICROG_CACHE_TTL_MS && Array.isArray(cached.assets)) {
    return cached;
  }
  const resp = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json' }
  });
  if (!resp.ok) return cached || null;
  const data = await resp.json();
  const normalized = {
    tag_name: data?.tag_name || '',
    html_url: data?.html_url || '',
    published_at: data?.published_at || '',
    body: typeof data?.body === 'string' ? data.body : '',
    assets: Array.isArray(data?.assets)
      ? data.assets.map(a => ({
          name: a?.name || '',
          size: Number(a?.size || 0),
          browser_download_url: a?.browser_download_url || ''
        }))
      : [],
    fetchedAt: Date.now()
  };
  cache[repo] = normalized;
  writeMicrogReleaseCache(cache);
  return normalized;
}

function applyMicrogVariantMetadata(modal, cacheByRepo) {
  if (!modal) return;
  Object.keys(MICROG_VARIANTS).forEach(key => {
    const variant = MICROG_VARIANTS[key];
    const resolved = selectMicrogAssetUrl(key, cacheByRepo?.[variant.repo]);
    const tagEl = modal.querySelector(`[data-microg-ver="${key}"]`);
    if (tagEl && resolved?.tag) {
      tagEl.textContent = resolved.tag.startsWith('v') ? resolved.tag : `v${resolved.tag}`;
    }
  });
}

async function hydrateMicrogLatestReleases(modal) {
  const cache = readMicrogReleaseCache();
  applyMicrogVariantMetadata(modal, cache);
  const repos = [...new Set(Object.values(MICROG_VARIANTS).map(v => v.repo))];
  await Promise.all(repos.map(async repo => {
    try {
      const latest = await fetchRepoLatestMicrog(repo);
      if (latest) cache[repo] = latest;
    } catch {}
  }));
  applyMicrogVariantMetadata(modal, cache);
}

function detectInstalledMicrog() {
  const bridge = window.RVXNativeBridge;
  if (bridge?.isPackageInstalled) {
    const packages = [
      { pkg: 'app.revanced.android.gms', name: 'GmsCore (ReVanced / Morphe RE)' },
      { pkg: 'app.morphe.android.gms', name: 'Morphe GmsCore' },
      { pkg: 'app.reseam.android.gms', name: 'Reseam GmsCore' },
      { pkg: 'com.mgoogle.android.gms', name: 'Vanced MicroG / mMicroG' }
    ];
    for (const item of packages) {
      if (bridge.isPackageInstalled(item.pkg)) {
        return item;
      }
    }
  }
  if (STATE.daemonOnline && STATE.daemonStatus?.is_android && STATE.daemonStatus?.microg_installed) {
    return {
      pkg: STATE.daemonStatus.microg_package,
      name: STATE.daemonStatus.microg_variant || 'GmsCore'
    };
  }
  return null;
}

function openMicrogManagerModal() {
  const modal = document.getElementById('smartMicrogModal');
  if (!modal) return;

  const detectTitle = document.getElementById('microgDetectTitle');
  const detectSub = document.getElementById('microgModalMsg');
  const detectIcon = document.getElementById('microgDetectIcon');

  const detected = detectInstalledMicrog();
  const canInspect = Boolean(window.RVXNativeBridge?.isPackageInstalled || (STATE.daemonOnline && STATE.daemonStatus?.is_android));
  if (detected) {
    if (detectTitle) detectTitle.textContent = `Installed: ${detected.name}`;
    if (detectSub) detectSub.textContent = `Package ${detected.pkg} is active on your device and ready for Google sign-in.`;
    if (detectIcon) detectIcon.textContent = '✓';
  } else if (!canInspect) {
    if (detectTitle) detectTitle.textContent = 'Unable to check GmsCore yet';
    if (detectSub) detectSub.textContent = 'Open via the app or module WebUI to inspect installed packages. You can also download GmsCore below.';
    if (detectIcon) detectIcon.textContent = 'i';
  } else {
    if (detectTitle) detectTitle.textContent = 'GmsCore not installed';
    if (detectSub) detectSub.textContent = 'Non-Root mode requires GmsCore to sign in to a Google account.';
    if (detectIcon) detectIcon.textContent = '!';
  }

  const defaultVariant = getPreferredMicrogVariant();
  const variantCards = modal.querySelectorAll('.microg-variant-card');
  const setActiveCard = key => {
    variantCards.forEach(c => {
      const radio = c.querySelector('input[type="radio"]');
      const match = radio?.value === key;
      c.classList.toggle('active', match);
      if (radio) radio.checked = match;
    });
  };
  setActiveCard(defaultVariant);
  variantCards.forEach(card => {
    card.onclick = () => {
      const radio = card.querySelector('input[type="radio"]');
      if (radio?.value) setActiveCard(radio.value);
    };
  });

  hydrateMicrogLatestReleases(modal);

  modal.querySelectorAll('.microg-info-btn').forEach(btn => {
    btn.onclick = event => {
      event.preventDefault();
      event.stopPropagation();
      const key = btn.getAttribute('data-microg-info');
      if (key) openMicrogDetailsModal(key);
    };
  });

  const btnDownload = document.getElementById('btnMicrogDownloadInstall');
  if (btnDownload) {
    btnDownload.onclick = async () => {
      if (btnDownload.disabled) return;
      btnDownload.disabled = true;
      try {
        const selectedRadio = modal.querySelector('input[name="microg_choice"]:checked');
        const variantKey = selectedRadio?.value || defaultVariant;
        const variant = MICROG_VARIANTS[variantKey] || MICROG_VARIANTS.morphe;
        let resolved = selectMicrogAssetUrl(variantKey, readMicrogReleaseCache()?.[variant.repo]);
        if (!resolved?.directApk) {
          try {
            const latest = await Promise.race([
              fetchRepoLatestMicrog(variant.repo),
              new Promise(resolve => setTimeout(() => resolve(null), 3500))
            ]);
            if (latest) resolved = selectMicrogAssetUrl(variantKey, latest);
          } catch {}
        }
        const targetUrl = resolved?.url || variant.url;

        if (window.RVXNativeBridge?.openBrowser) {
          window.RVXNativeBridge.openBrowser(targetUrl);
        } else {
          window.open(targetUrl, '_blank');
        }
        if (typeof showToast === 'function') {
          showToast(`Opening download: ${variant.name} (${resolved?.tag || variant.defaultTag})…`);
        }
        modal.classList.add('hidden');
      } finally {
        btnDownload.disabled = false;
      }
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

function formatMicrogBytes(bytes) {
  const n = Number(bytes || 0);
  if (!Number.isFinite(n) || n <= 0) return 'Unknown size';
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${n} B`;
}

function formatMicrogDate(iso) {
  if (!iso) return 'Release date unavailable';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
}

function openExternalMicrogUrl(url, toastText) {
  if (window.RVXNativeBridge?.openBrowser) {
    window.RVXNativeBridge.openBrowser(url);
  } else {
    window.open(url, '_blank');
  }
  if (toastText && typeof showToast === 'function') {
    showToast(toastText);
  }
}

function formatMicrogNotes(raw) {
  const cleaned = String(raw || '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/pull\/(\d+)/g, 'PR #$1')
    .replace(/https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/compare\/([^\s]+)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return cleaned;
}

function renderMicrogDetailsBody(detailsModal, variant, releaseData) {
  const metaEl = document.getElementById('microgDetailsMeta');
  const notesEl = document.getElementById('microgDetailsNotes');
  const assetsEl = document.getElementById('microgDetailsAssets');
  const btnGithub = document.getElementById('btnMicrogDetailsGithub');

  const tag = releaseData?.tag_name || variant.defaultTag;
  const published = formatMicrogDate(releaseData?.published_at);
  if (metaEl) {
    metaEl.replaceChildren();
    [
      ['Version', tag],
      ['Release Date', published],
      ['Package ID', variant.pkg],
      ['Repository', variant.repo]
    ].forEach(([key, val]) => {
      const box = document.createElement('div');
      box.className = 'microg-meta-item';
      const kEl = document.createElement('div');
      kEl.className = 'microg-meta-k';
      kEl.textContent = key;
      const vEl = document.createElement('div');
      vEl.className = 'microg-meta-v';
      vEl.textContent = val;
      box.append(kEl, vEl);
      metaEl.appendChild(box);
    });
  }

  if (notesEl) {
    const formatted = formatMicrogNotes(releaseData?.body);
    notesEl.textContent = formatted || 'Release notes are not cached locally yet. Open the GitHub page to view full details.';
  }

  if (assetsEl) {
    assetsEl.replaceChildren();
    const apkAssets = (Array.isArray(releaseData?.assets) ? releaseData.assets : []).filter(a => /\.apk$/i.test(a?.name || ''));
    if (!apkAssets.length) {
      const empty = document.createElement('div');
      empty.className = 'microg-asset-size';
      empty.textContent = 'APK asset list not loaded yet. Use the Open Release on GitHub button below.';
      assetsEl.appendChild(empty);
    } else {
      apkAssets.forEach(asset => {
        const row = document.createElement('div');
        row.className = 'microg-asset-row';

        const info = document.createElement('div');
        info.className = 'microg-asset-info';
        const nameEl = document.createElement('div');
        nameEl.className = 'microg-asset-name';
        nameEl.textContent = asset.name;
        const sizeEl = document.createElement('div');
        sizeEl.className = 'microg-asset-size';
        sizeEl.textContent = formatMicrogBytes(asset.size);
        info.append(nameEl, sizeEl);

        const dlBtn = document.createElement('button');
        dlBtn.type = 'button';
        dlBtn.className = 'microg-asset-btn';
        dlBtn.textContent = 'Download';
        dlBtn.onclick = () => openExternalMicrogUrl(asset.browser_download_url, `Opening download: ${asset.name}...`);

        row.append(info, dlBtn);
        assetsEl.appendChild(row);
      });
    }
  }

  if (btnGithub) {
    const githubUrl = releaseData?.html_url || variant.url;
    btnGithub.onclick = () => openExternalMicrogUrl(githubUrl, `Opening GitHub ${variant.repo}...`);
  }
}

async function openMicrogDetailsModal(variantKey) {
  const variant = MICROG_VARIANTS[variantKey];
  const detailsModal = document.getElementById('microgDetailsModal');
  if (!variant || !detailsModal) return;

  const titleEl = document.getElementById('microgDetailsTitle');
  if (titleEl) titleEl.textContent = `Release Info · ${variant.name}`;

  const btnClose = document.getElementById('btnCloseMicrogDetails');
  if (btnClose) btnClose.onclick = () => detailsModal.classList.add('hidden');

  const cache = readMicrogReleaseCache();
  renderMicrogDetailsBody(detailsModal, variant, cache?.[variant.repo] || null);
  detailsModal.classList.remove('hidden');

  try {
    const latest = await fetchRepoLatestMicrog(variant.repo);
    if (latest && !detailsModal.classList.contains('hidden')) {
      renderMicrogDetailsBody(detailsModal, variant, latest);
    }
  } catch {}
}

globalThis.RVX_MICROG = {
  MICROG_VARIANTS,
  selectMicrogAssetUrl,
  getPreferredMicrogVariant,
  formatMicrogBytes,
  formatMicrogDate
};

function isGmsCorePatchName(name) {
  return /\b(gmscore|microg)\b/i.test(String(name || ''));
}

function findGmsCorePatch() {
  return (STATE.patches || []).find(p => isGmsCorePatchName(p?.name)) || null;
}

function enforceNonRootGmsCore() {
  if (STATE.targetMode !== 'non-root') return false;
  const gmsPatch = findGmsCorePatch();
  if (!gmsPatch || !STATE.selectedPatches) return false;
  if (!STATE.selectedPatches.has(gmsPatch.name)) {
    STATE.selectedPatches.add(gmsPatch.name);
    return true;
  }
  return false;
}

function adjustMicrogForMode(mode) {
  const foundPatch = findGmsCorePatch();
  if (!foundPatch || !STATE.selectedPatches) return;

  if (mode === 'root') {
    STATE.selectedPatches.delete(foundPatch.name);
  } else if (mode === 'non-root') {
    STATE.selectedPatches.add(foundPatch.name);
  }
}

function requestRootGmsCoreConfirmation(patchName, onConfirmed) {
  const modal = document.getElementById('rootGmsConfirmModal');
  const stepEl = document.getElementById('rootGmsConfirmStep');
  const titleEl = document.getElementById('rootGmsConfirmTitle');
  const msgEl = document.getElementById('rootGmsConfirmMsg');
  const btnCancel = document.getElementById('btnRootGmsCancel');
  const btnProceed = document.getElementById('btnRootGmsProceed');
  const btnClose = document.getElementById('btnCloseRootGmsConfirm');

  if (!modal || !btnProceed || !btnCancel) return;

  let confirmStep = 1;
  const closeModal = () => {
    modal.classList.add('hidden');
    if (typeof syncPwaHistory === 'function') syncPwaHistory();
  };

  const renderStep = () => {
    if (confirmStep === 1) {
      if (stepEl) stepEl.textContent = 'Confirmation 1 of 2 · Root Mode';
      if (titleEl) titleEl.textContent = 'Enable GmsCore in Root Mode?';
      if (msgEl) msgEl.textContent = `You selected Root installation mode. The "${patchName}" patch is usually unnecessary in Root mode and may cause mount conflicts or Google sign-in issues.`;
      btnCancel.textContent = 'Cancel (Recommended)';
      btnProceed.textContent = 'Continue confirmation';
      btnProceed.classList.remove('is-danger-confirm');
    } else {
      if (stepEl) stepEl.textContent = 'Confirmation 2 of 2 · Final Warning';
      if (titleEl) titleEl.textContent = 'Still enable GmsCore?';
      if (msgEl) msgEl.textContent = `Enabling "${patchName}" in Root mode risks making the app fail to install or behave unstably. Continue only if you fully understand the risk.`;
      btnCancel.textContent = 'Cancel';
      btnProceed.textContent = 'Yes, enable GmsCore';
      btnProceed.classList.add('is-danger-confirm');
    }
  };

  btnCancel.onclick = closeModal;
  if (btnClose) btnClose.onclick = closeModal;
  modal.onclick = (event) => { if (event.target === modal) closeModal(); };
  btnProceed.onclick = () => {
    if (confirmStep === 1) {
      confirmStep = 2;
      renderStep();
      return;
    }
    closeModal();
    if (typeof onConfirmed === 'function') onConfirmed();
  };

  renderStep();
  modal.classList.remove('hidden');
  if (typeof syncPwaHistory === 'function') syncPwaHistory();
}

function checkMicrogSmartWarning(patchName, newCheckedState) {
  if (!isGmsCorePatchName(patchName)) return;
  if (STATE.targetMode === 'non-root' && newCheckedState === false) {
    enforceNonRootGmsCore();
  }
}
