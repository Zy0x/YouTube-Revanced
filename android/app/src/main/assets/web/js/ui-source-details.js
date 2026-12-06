function getSourceBadgeClass(badge) {
  if (!badge) return 'badge-source-morphe';
  const b = String(badge).toLowerCase();
  if (b.includes('recommend')) return 'badge-source-recommended';
  if (b.includes('classic')) return 'badge-source-classic';
  if (b.includes('morphe')) return 'badge-source-morphe';
  if (b.includes('upstream')) return 'badge-source-upstream';
  if (b.includes('daily')) return 'badge-source-daily';
  if (b.includes('community')) return 'badge-source-community';
  if (b.includes('enhanced')) return 'badge-source-enhanced';
  if (b.includes('lightweight')) return 'badge-source-lightweight';
  if (b.includes('custom')) return 'badge-source-custom';
  return 'badge-source-morphe';
}

let wizardSourceDetailsRequestId = 0;

function getKnownSourceReleases(source) {
  const releases = STATE.sourceReleases[source?.id];
  if (Array.isArray(releases) && releases.length) return releases.filter(release => !release.draft);
  return source?.catalogRelease && !source.catalogRelease.draft ? [source.catalogRelease] : [];
}

function getKnownLatestSourceRelease(source) {
  return getKnownSourceReleases(source).slice().sort((a, b) =>
    new Date(b.published_at || b.created_at || 0) - new Date(a.published_at || a.created_at || 0)
  )[0] || null;
}

function formatSourceLatestRelease(source, release = null) {
  const latest = release || getKnownLatestSourceRelease(source);
  if (!latest) return 'Rilis terbaru · tanggal belum tersedia';
  const version = latest.tag_name || latest.name || 'Versi tidak diketahui';
  const date = formatCompactReleaseDate(latest.published_at || latest.created_at);
  return `Rilis terbaru · ${version}${date ? ` · ${date}` : ''}`;
}

function renderSourceLatestRelease(source) {
  const latest = getKnownLatestSourceRelease(source);
  if (!latest) return `<span class="source-item-latest" data-source-latest="${escapeHtml(source.id)}"><span class="source-item-latest-version">Rilis terbaru · tanggal belum tersedia</span></span>`;
  const version = latest.tag_name || latest.name || 'Versi tidak diketahui';
  const date = formatCompactReleaseDate(latest.published_at || latest.created_at);
  return `<span class="source-item-latest" data-source-latest="${escapeHtml(source.id)}"><span class="source-item-latest-version">Rilis terbaru · ${escapeHtml(version)}</span>${date ? `<time class="source-item-latest-date">${escapeHtml(date)}</time>` : ''}</span>`;
}

function sourcePatchCompatibility(patch) {
  const compat = patch?.compatiblePackages;
  if (Array.isArray(compat)) return compat.map(item => typeof item === 'string' ? item : (item?.name || item?.packageName || '')).filter(Boolean);
  if (compat && typeof compat === 'object') return Object.keys(compat);
  return [];
}

function renderWizardSourcePatchDetails(patches, packageName) {
  const container = document.getElementById('wizardSourcePatchList');
  if (!container) return;
  container.replaceChildren();
  const fragment = document.createDocumentFragment();
  patches.forEach(patch => {
    const card = document.createElement('article');
    card.className = 'wizard-source-patch-card';
    const title = document.createElement('h4');
    title.textContent = patch.name || patch.id || 'Patch tanpa nama';
    card.appendChild(title);
    const description = document.createElement('p');
    description.textContent = patch.description || 'Tidak ada deskripsi untuk patch ini.';
    card.appendChild(description);
    const compat = sourcePatchCompatibility(patch);
    if (compat.length) {
      const compatible = document.createElement('p');
      compatible.className = 'wizard-source-patch-compat';
      compatible.textContent = `Aplikasi: ${compat.join(', ')}${packageName && compat.some(value => value === packageName) ? ' · cocok dengan pilihan' : ''}`;
      card.appendChild(compatible);
    }
    const options = Array.isArray(patch.options) ? patch.options : [];
    if (options.length) {
      const optionTitle = document.createElement('strong');
      optionTitle.className = 'wizard-source-patch-options-title';
      optionTitle.textContent = `Opsi (${options.length})`;
      card.appendChild(optionTitle);
      const optionList = document.createElement('ul');
      options.forEach(option => {
        const li = document.createElement('li');
        const optionName = option?.title || option?.name || option?.key || 'Opsi';
        const optionDescription = option?.description ? ` — ${option.description}` : '';
        li.textContent = `${optionName}${optionDescription}`;
        optionList.appendChild(li);
      });
      card.appendChild(optionList);
    }
    fragment.appendChild(card);
  });
  container.appendChild(fragment);
}

async function openWizardSourceDetails(source, returnFocus = null) {
  const modal = document.getElementById('modalWizardSourceDetails');
  if (!modal || !source) return;
  const requestId = ++wizardSourceDetailsRequestId;
  modal.dataset.returnFocus = returnFocus?.id || '';
  const title = document.getElementById('wizardSourceDetailsTitle');
  const subtitle = document.getElementById('wizardSourceDetailsSub');
  const meta = document.getElementById('wizardSourceDetailsMeta');
  const status = document.getElementById('wizardSourceDetailsStatus');
  const list = document.getElementById('wizardSourcePatchList');
  title.textContent = source.name || getSourceDisplayName(source.id);
  subtitle.textContent = source.repository || source.manifestUrl || source.id;
  meta.replaceChildren();
  list.replaceChildren();
  status.textContent = 'Memuat rilis dan daftar patch…';
  modal.classList.remove('hidden');
  requestAnimationFrame(() => title.focus());

  try {
    const releases = source.repository ? await loadSourceReleaseList(source) : [];
    const release = releases.find(item => !item.draft) || source.catalogRelease || null;
    const tag = release?.tag_name || release?.name || '';
    const releaseDate = formatCompactReleaseDate(release?.published_at || release?.created_at) || 'Tanggal tidak tersedia';
    const releaseMeta = document.createElement('span');
    releaseMeta.textContent = `Rilis terbaru: ${tag || 'tidak diketahui'} · ${releaseDate}`;
    meta.appendChild(releaseMeta);
    if (source.description) {
      const description = document.createElement('span');
      description.textContent = source.description;
      meta.appendChild(description);
    }

    let data = null;
    const releaseUrl = tag ? sourceReleaseManifestUrl(source, tag) : '';
    if (releaseUrl) data = await fetchManifestWithFallback(releaseUrl);
    if (!getManifestPatchList(data, tag) && tag) {
      const bundleId = resolveSourceRegistryBundleId(source, tag);
      if (bundleId && STATE.daemonOnline) {
        data = await fetchJsonSafe(`${STATE.daemonUrl}/api/v1/sources/catalog/patches?bundle=${encodeURIComponent(bundleId)}`);
      }
    }
    if (!getManifestPatchList(data, tag) && source.manifestUrl) data = await fetchManifestWithFallback(source.manifestUrl);
    if (requestId !== wizardSourceDetailsRequestId || modal.classList.contains('hidden')) return;
    const patches = getManifestPatchList(data, tag);
    if (!patches) throw new Error('Manifest patch tidak dapat dimuat dari sumber ini.');
    const packageName = STATE.currentApp?.packageName || '';
    renderWizardSourcePatchDetails(patches, packageName);
    status.textContent = `${patches.length} patch lengkap${packageName ? ` · untuk semua aplikasi, pilihan saat ini ${STATE.currentApp?.name || packageName}` : ''}`;
  } catch (error) {
    if (requestId !== wizardSourceDetailsRequestId) return;
    status.textContent = error?.message || 'Informasi patch tidak dapat dimuat.';
  }
}
