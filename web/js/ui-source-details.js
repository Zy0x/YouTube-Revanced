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

function decodeHtmlEntityText(raw) {
  return String(raw || '')
    .replace(/&quot;|&#34;/gi, '"')
    .replace(/&apos;|&#0?39;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

function normalizeReleaseBodyToMarkdown(rawBody) {
  const text = String(rawBody || '').trim();
  if (!text || !/<(?:h[1-6]|p|ul|ol|li|a|br|strong|b|em|i|code|pre|div)\b/i.test(text)) return text;

  // Normalize quoted HTML attributes when Atom bodies arrive from older cached entries.
  const htmlInput = text
    .replace(/(\b(?:href|title|rel|data-[a-z0-9-]+))=&quot;([^"]*)&quot;/gi, '$1="$2"')
    .replace(/(\b(?:href|title|rel|data-[a-z0-9-]+))=(?:&apos;|&#0?39;)([^']*)(?:&apos;|&#0?39;)/gi, "$1='$2'");

  if (typeof DOMParser === 'undefined') {
    return htmlInput
      .replace(/<a\b[^>]*href\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a>/gi, (match, qHref, aHref, labelHtml) => {
        const href = decodeHtmlEntityText(qHref || aHref || '').trim().replace(/\s+/g, '');
        const label = decodeHtmlEntityText(labelHtml.replace(/<[^>]+>/g, '')).trim() || href;
        return /^https?:\/\//i.test(href) ? `[${label.replace(/([[\]])/g, '\\$1')}](${href})` : label;
      })
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(?:p|div|ul|ol|h[1-6])>/gi, '\n')
      .replace(/<li\b[^>]*>/gi, '\n- ')
      .replace(/<[^>]+>/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  const doc = new DOMParser().parseFromString(htmlInput, 'text/html');
  const walk = node => {
    if (!node) return '';
    if (node.nodeType === 3) return node.nodeValue || '';
    if (node.nodeType !== 1) return '';
    const tag = node.tagName.toLowerCase();
    const inner = Array.from(node.childNodes).map(walk).join('');
    if (tag === 'br') return '\n';
    if (/^h[1-4]$/.test(tag)) return `\n${'#'.repeat(Number(tag[1]))} ${inner.replace(/\s*\n+\s*/g, ' ').trim()}\n`;
    if (tag === 'li') return `\n- ${inner.replace(/\s*\n+\s*/g, ' ').trim()}`;
    if (tag === 'ul' || tag === 'ol' || tag === 'p' || tag === 'div') return inner.trim() ? `\n${inner.trim()}\n` : '';
    if (tag === 'strong' || tag === 'b') return `**${inner}**`;
    if (tag === 'em' || tag === 'i') return `*${inner}*`;
    if (tag === 'code') return `\`${inner}\``;
    if (tag === 'a') {
      const href = String(node.getAttribute('href') || '').trim().replace(/^["']|["']$/g, '').replace(/\s+/g, '');
      const label = inner.trim().replace(/([[\]])/g, '\\$1') || href;
      return /^https?:\/\//i.test(href) ? `[${label}](${href})` : inner;
    }
    return inner;
  };
  return walk(doc.body).replace(/\n{3,}/g, '\n\n').trim();
}

function renderReleaseNotesMarkdown(markdown) {
  const normalizedMarkdown = normalizeReleaseBodyToMarkdown(markdown);
  const renderInline = (value) => {
    const tokens = [];
    const stash = (html) => {
      const token = `\u0000${tokens.length}\u0000`;
      tokens.push(html);
      return token;
    };
    const expandTokens = (str) => {
      let out = str;
      while (/\u0000\d+\u0000/.test(out)) {
        out = out.replace(/\u0000(\d+)\u0000/g, (match, index) => tokens[Number(index)] || '');
      }
      return out;
    };
    let text = escapeHtml(value);

    // Protect inline code spans before linkifying URLs or formatting emphasis.
    text = text.replace(/`([^`]+)`/g, (match, code) => stash(`<code>${code}</code>`));

    // Render explicit [label](https://...) hyperlinks; url is already HTML-escaped by escapeHtml(value).
    text = text.replace(/\[((?:\\\]|[^\]])+)\]\((https?:\/\/[^\s<>()]+(?:\([^\s<>()]*\)[^\s<>()]*)*)\)/g, (match, rawLabel, url) => {
      const cleanLabel = rawLabel.replace(/\\([[\]])/g, '$1');
      const formattedLabel = expandTokens(
        cleanLabel
          .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
          .replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, '$1<em>$2</em>')
      );
      return stash(`<a href="${url}" target="_blank" rel="noopener noreferrer">${formattedLabel}</a>`);
    });

    // Auto-link bare HTTP(S) URLs while keeping trailing sentence punctuation outside the anchor.
    text = text.replace(/(https?:\/\/[^\s<>\u0000]+)/g, (match) => {
      let url = match;
      let suffix = '';
      while (/[.,!?:)]$/.test(url)) {
        if (url.endsWith(')')) {
          const opens = (url.match(/\(/g) || []).length;
          const closes = (url.match(/\)/g) || []).length;
          if (closes <= opens) break;
        }
        if (url.endsWith(':') && /:\d+$/.test(url.slice(0, -1))) break;
        suffix = url.slice(-1) + suffix;
        url = url.slice(0, -1);
      }
      if (!/^https?:\/\/[^\s<>]+$/i.test(url)) return match;
      return `${stash(`<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`)}${suffix}`;
    });

    text = text
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, '$1<em>$2</em>');
    return expandTokens(text);
  };

  const lines = normalizedMarkdown.replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let paragraph = [];
  let list = [];
  const flushParagraph = () => {
    if (paragraph.length) blocks.push(`<p>${paragraph.map(renderInline).join('<br>')}</p>`);
    paragraph = [];
  };
  const flushList = () => {
    if (list.length) blocks.push(`<ul>${list.map(item => `<li>${renderInline(item)}</li>`).join('')}</ul>`);
    list = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    const heading = trimmed.match(/^(#{1,4})\s+(.+)$/);
    const bullet = trimmed.match(/^(?:[-*+]|\d+\.)\s+(.+)$/);
    if (!trimmed) {
      flushParagraph();
      flushList();
    } else if (heading) {
      flushParagraph();
      flushList();
      const level = Math.min(heading[1].length + 1, 5);
      blocks.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
    } else if (bullet) {
      flushParagraph();
      list.push(bullet[1]);
    } else {
      flushList();
      paragraph.push(trimmed);
    }
  }
  flushParagraph();
  flushList();
  return blocks.join('') || '<p class="notes-empty">Rilis ini tidak menyertakan catatan changelog.</p>';
}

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
  if (compat && typeof compat === 'object') {
    if (compat.kind === 'universal') return [];
    if (Array.isArray(compat.packages)) return compat.packages.map(p => p?.package || p?.packageName || p?.name || '').filter(Boolean);
    return Object.keys(compat);
  }
  return [];
}

function patchMatchesPackage(patch, packageName) {
  if (!packageName) return true;
  if (typeof filterPatchesForApp === 'function') return filterPatchesForApp([patch], packageName).length > 0;
  const knownName = typeof KNOWN_APP_METADATA === 'object' ? (KNOWN_APP_METADATA[packageName]?.name || '').toLowerCase() : '';
  const compat = sourcePatchCompatibility(patch);
  return compat.length === 0 || compat.some(entry => entry === packageName || (knownName && entry.toLowerCase() === knownName));
}

function formatSourceOptionDefault(value) {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value === 'boolean') return value ? 'Aktif (true)' : 'Nonaktif (false)';
  if (Array.isArray(value)) return value.length ? value.join(', ') : '';
  if (typeof value === 'object') return value.value !== undefined ? formatSourceOptionDefault(value.value) : JSON.stringify(value);
  return String(value);
}

function normalizeSourceDetailOptions(patch) {
  const rawList = Array.isArray(patch?.options) ? patch.options : [];
  return rawList.map(opt => {
    const rawChoices = opt?.values ?? opt?.valid_values ?? opt?.possibleValues;
    const choices = Array.isArray(rawChoices)
      ? rawChoices.map(c => (c && typeof c === 'object' ? (c.label || c.name || c.value || '') : String(c))).filter(Boolean)
      : rawChoices && typeof rawChoices === 'object'
        ? Object.keys(rawChoices)
        : [];
    const defRaw = opt?.default !== undefined ? opt.default : opt?.default_value;
    return {
      title: opt?.title || opt?.name || opt?.key || 'Opsi',
      description: opt?.description || '',
      defaultLabel: formatSourceOptionDefault(defRaw),
      choices
    };
  });
}

function renderWizardSourcePatchDetails(patches, packageName, appDisplayName = '', scope = 'app', query = '') {
  const container = document.getElementById('wizardSourcePatchList');
  if (!container) return 0;
  container.replaceChildren();
  const normalizedQuery = String(query || '').trim().toLowerCase();
  const filtered = patches.filter(patch => {
    if (packageName && scope === 'app' && !patchMatchesPackage(patch, packageName)) return false;
    if (!normalizedQuery) return true;
    const compat = sourcePatchCompatibility(patch).join(' ');
    const optsText = normalizeSourceDetailOptions(patch).map(o => `${o.title} ${o.defaultLabel} ${o.choices.join(' ')} ${o.description}`).join(' ');
    return `${patch.name || ''} ${patch.description || ''} ${compat} ${optsText}`.toLowerCase().includes(normalizedQuery);
  });

  if (!filtered.length) {
    const empty = document.createElement('div');
    empty.className = 'wizard-source-patch-card';
    const msg = document.createElement('p');
    msg.textContent = normalizedQuery ? 'Tidak ada patch atau opsi yang cocok dengan pencarian.' : 'Belum ada patch untuk filter ini.';
    empty.appendChild(msg);
    container.appendChild(empty);
    return 0;
  }

  const fragment = document.createDocumentFragment();
  filtered.forEach(patch => {
    const card = document.createElement('article');
    card.className = 'wizard-source-patch-card';
    const head = document.createElement('div');
    head.className = 'source-details-patch-head';
    const title = document.createElement('h4');
    title.textContent = patch.name || patch.id || 'Patch tanpa nama';
    head.appendChild(title);

    const options = normalizeSourceDetailOptions(patch);
    const compat = sourcePatchCompatibility(patch);
    const matchesTarget = Boolean(packageName && patchMatchesPackage(patch, packageName));
    const badges = document.createElement('div');
    badges.className = 'source-details-patch-badges';
    if (options.length) {
      const optBadge = document.createElement('span');
      optBadge.className = 'source-details-patch-badge is-opts';
      optBadge.textContent = `${options.length} opsi`;
      badges.appendChild(optBadge);
    }
    if (matchesTarget && appDisplayName) {
      const appBadge = document.createElement('span');
      appBadge.className = 'source-details-patch-badge is-app';
      appBadge.textContent = compat.length === 0 ? 'Universal' : appDisplayName;
      badges.appendChild(appBadge);
    }
    if (badges.childElementCount) head.appendChild(badges);
    card.appendChild(head);

    const description = document.createElement('p');
    description.textContent = patch.description || 'Tidak ada deskripsi untuk patch ini.';
    card.appendChild(description);

    const compatible = document.createElement('p');
    compatible.className = 'wizard-source-patch-compat';
    compatible.textContent = compat.length
      ? `Aplikasi: ${compat.join(', ')}${packageName && compat.includes(packageName) ? ' · cocok dengan pilihan' : ''}`
      : 'Aplikasi: Semua aplikasi yang didukung';
    card.appendChild(compatible);

    if (options.length) {
      const optsBox = document.createElement('div');
      optsBox.className = 'source-details-options-box';
      const optsHead = document.createElement('div');
      optsHead.className = 'source-details-options-head';
      const optTitle = document.createElement('strong');
      optTitle.textContent = `Opsi (${options.length})`;
      const optHint = document.createElement('small');
      optHint.textContent = 'Dapat diatur di Fitur patch';
      optsHead.append(optTitle, optHint);
      optsBox.appendChild(optsHead);

      const optionList = document.createElement('ul');
      optionList.className = 'source-details-options-list';
      options.forEach(option => {
        const li = document.createElement('li');
        li.className = 'source-details-option-item';
        const top = document.createElement('div');
        top.className = 'source-details-option-top';
        const nameEl = document.createElement('strong');
        nameEl.textContent = option.title;
        top.appendChild(nameEl);
        if (option.defaultLabel) {
          const defEl = document.createElement('span');
          defEl.className = 'source-details-option-default';
          defEl.textContent = `Bawaan: ${option.defaultLabel}`;
          top.appendChild(defEl);
        }
        li.appendChild(top);
        if (option.description) {
          const descEl = document.createElement('p');
          descEl.className = 'source-details-option-desc';
          descEl.textContent = option.description;
          li.appendChild(descEl);
        }
        if (option.choices.length) {
          const choiceEl = document.createElement('p');
          choiceEl.className = 'source-details-option-choices';
          choiceEl.textContent = `Pilihan: ${option.choices.slice(0, 8).join(', ')}${option.choices.length > 8 ? ` (+${option.choices.length - 8})` : ''}`;
          li.appendChild(choiceEl);
        }
        optionList.appendChild(li);
      });
      optsBox.appendChild(optionList);
      card.appendChild(optsBox);
    }
    fragment.appendChild(card);
  });
  container.appendChild(fragment);
  return filtered.length;
}

function splitLatestSourceChannelReleases(source, releases = []) {
  const valid = (Array.isArray(releases) ? releases : []).filter(r => r && !r.draft)
    .slice()
    .sort((a, b) => new Date(b.published_at || b.created_at || 0) - new Date(a.published_at || a.created_at || 0));
  const fallback = source?.catalogRelease && !source.catalogRelease.draft ? source.catalogRelease : null;
  if (!valid.length && fallback) valid.push(fallback);
  const stable = valid.find(r => !r.prerelease) || null;
  const dev = valid.find(r => Boolean(r.prerelease)) || null;
  return { stable, dev, latest: valid[0] || fallback || null };
}

function setSourceDetailsTab(tab) {
  const showPatches = tab === 'patches';
  document.getElementById('wizardSourceDetailsSummaryPanel')?.classList.toggle('hidden', showPatches);
  document.getElementById('wizardSourceDetailsPatchesPanel')?.classList.toggle('hidden', !showPatches);
  const btnSum = document.getElementById('btnSourceDetailsTabSummary');
  const btnPat = document.getElementById('btnSourceDetailsTabPatches');
  if (btnSum) {
    btnSum.classList.toggle('active', !showPatches);
    btnSum.setAttribute('aria-selected', String(!showPatches));
  }
  if (btnPat) {
    btnPat.classList.toggle('active', showPatches);
    btnPat.setAttribute('aria-selected', String(showPatches));
  }
  const scrollBody = document.getElementById('wizardSourceDetailsBody');
  if (scrollBody) scrollBody.scrollTop = 0;
}

function renderSourceDetailsChannelNotes(channel, stableRelease, devRelease) {
  const chosen = channel === 'stable' ? (stableRelease || devRelease) : (devRelease || stableRelease);
  const resolvedChannel = chosen ? (chosen.prerelease ? 'dev' : 'stable') : channel;
  const badge = document.getElementById('wizardSourceDetailsNotesBadge');
  const meta = document.getElementById('wizardSourceDetailsNotesMeta');
  const body = document.getElementById('wizardSourceDetailsNotesBody');
  const expandBtn = document.getElementById('btnToggleDetailsNotes');

  document.getElementById('btnDetailsChannelStable')?.classList.toggle('is-selected', resolvedChannel === 'stable');
  document.getElementById('btnDetailsChannelDev')?.classList.toggle('is-selected', resolvedChannel === 'dev');
  const btnNotesStable = document.getElementById('btnDetailsNotesStable');
  const btnNotesDev = document.getElementById('btnDetailsNotesDev');
  if (btnNotesStable) {
    btnNotesStable.disabled = !stableRelease;
    btnNotesStable.classList.toggle('active', resolvedChannel === 'stable');
  }
  if (btnNotesDev) {
    btnNotesDev.disabled = !devRelease;
    btnNotesDev.classList.toggle('active', resolvedChannel === 'dev');
  }

  if (!chosen) {
    if (badge) { badge.textContent = 'Belum ada'; badge.className = 'source-details-notes-badge'; }
    if (meta) meta.textContent = 'Belum ada catatan rilis yang tersedia dari sumber ini.';
    if (body) body.textContent = '';
    if (expandBtn) expandBtn.classList.add('hidden');
    return;
  }

  const tag = chosen.tag_name || chosen.name || 'Versi tidak diketahui';
  const isDev = Boolean(chosen.prerelease);
  const dateText = formatCompactReleaseDate(chosen.published_at || chosen.created_at) || 'Tanggal tidak tersedia';
  if (badge) {
    badge.textContent = `${tag} · ${isDev ? 'Dev' : 'Stabil'}`;
    badge.className = `source-details-notes-badge ${isDev ? 'is-dev' : 'is-stable'}`;
  }
  if (meta) {
    meta.textContent = `Versi ${tag} (${isDev ? 'Pra-rilis / Dev' : 'Rilis Stabil'} · ${dateText})`;
  }
  const rawBody = normalizeReleaseBodyToMarkdown(chosen.body || '');
  if (body) {
    if (rawBody) {
      body.innerHTML = renderReleaseNotesMarkdown(rawBody);
    } else {
      body.textContent = 'Ringkasan rilis ini belum menyertakan catatan perubahan lengkap. Gunakan tombol Buka GitHub Releases di bawah untuk melihat changelog lengkap.';
    }
    const isLong = rawBody.length > 260 || rawBody.split('\n').length > 5;
    body.classList.toggle('is-collapsed', isLong);
    if (expandBtn) {
      expandBtn.classList.toggle('hidden', !isLong);
      expandBtn.textContent = 'Lihat lengkap';
      expandBtn.onclick = () => {
        const collapsed = body.classList.toggle('is-collapsed');
        expandBtn.textContent = collapsed ? 'Lihat lengkap' : 'Tutup detail';
      };
    }
  }
}

async function openWizardSourceDetails(source, returnFocus = null) {
  const modal = document.getElementById('modalWizardSourceDetails');
  if (!modal || !source) return;
  const requestId = ++wizardSourceDetailsRequestId;
  modal.dataset.returnFocus = returnFocus?.id || '';

  const title = document.getElementById('wizardSourceDetailsTitle');
  const subtitle = document.getElementById('wizardSourceDetailsSub');
  const engineBadge = document.getElementById('wizardSourceDetailsEngineBadge');
  const descWrap = document.getElementById('wizardSourceDetailsDescWrap');
  const descEl = document.getElementById('wizardSourceDetailsDesc');
  const compatTitle = document.getElementById('wizardSourceDetailsCompatTitle');
  const compatPill = document.getElementById('wizardSourceDetailsCompatPill');
  const compatNote = document.getElementById('wizardSourceDetailsCompatNote');
  const patchCountBadge = document.getElementById('wizardSourceDetailsPatchCountBadge');
  const status = document.getElementById('wizardSourceDetailsStatus');
  const list = document.getElementById('wizardSourcePatchList');
  const patchSearchInput = document.getElementById('inputSearchSourceDetailsPatch');
  const patchClearBtn = document.getElementById('btnClearSourceDetailsPatchSearch');
  const releaseLink = document.getElementById('linkWizardSourceReleases');
  const copyBtn = document.getElementById('btnCopyWizardSourceUrl');
  const btnScopeApp = document.getElementById('btnDetailsScopeApp');
  const btnScopeAll = document.getElementById('btnDetailsScopeAll');

  const packageName = STATE.currentApp?.packageName || '';
  const appDisplayName = STATE.currentApp?.name || packageName || 'aplikasi terpilih';
  let loadedPatches = [];
  let activeScope = packageName ? 'app' : 'all';
  let notesChannel = 'dev';

  title.textContent = source.name || getSourceDisplayName(source.id);
  subtitle.textContent = source.repository || source.manifestUrl || source.id;
  if (descWrap && descEl) {
    const desc = String(source.description || '').trim();
    descWrap.classList.toggle('hidden', !desc);
    descEl.textContent = desc;
  }
  if (engineBadge) {
    const engine = typeof getReleaseEngineFormat === 'function' ? getReleaseEngineFormat(source, getKnownLatestSourceRelease(source)) : 'morphe';
    engineBadge.textContent = engine === 'reseam' ? 'Mesin Reseam' : 'Mesin Morphe';
    engineBadge.classList.remove('hidden');
  }
  if (compatTitle) compatTitle.textContent = packageName ? `Kecocokan untuk ${appDisplayName}` : 'Cakupan patch sumber';
  if (compatPill) compatPill.textContent = 'Memeriksa…';
  if (compatNote) compatNote.textContent = 'Memuat rilis terbaru dan daftar patch…';
  if (patchCountBadge) patchCountBadge.textContent = '';
  if (patchSearchInput) patchSearchInput.value = '';
  if (patchClearBtn) patchClearBtn.hidden = true;
  if (btnScopeApp) {
    btnScopeApp.textContent = packageName ? `Khusus ${appDisplayName}` : 'Khusus aplikasi';
    btnScopeApp.hidden = !packageName;
    btnScopeApp.classList.toggle('active', activeScope === 'app');
    btnScopeApp.setAttribute('aria-pressed', String(activeScope === 'app'));
  }
  if (btnScopeAll) {
    btnScopeAll.classList.toggle('active', activeScope === 'all');
    btnScopeAll.setAttribute('aria-pressed', String(activeScope === 'all'));
  }
  if (copyBtn) {
    copyBtn.textContent = source.repository ? 'Salin slug repo' : 'Salin URL manifest';
    copyBtn.onclick = () => {
      const val = source.repository || source.manifestUrl || source.id || '';
      navigator.clipboard?.writeText(val).catch(() => {});
      copyBtn.textContent = 'Tersalin ✓';
      setTimeout(() => { copyBtn.textContent = source.repository ? 'Salin slug repo' : 'Salin URL manifest'; }, 1400);
    };
  }
  if (releaseLink) {
    const validRepo = /^[\w.-]+\/[\w.-]+$/.test(source.repository || '');
    const href = validRepo
      ? `https://github.com/${source.repository}/releases`
      : (/^https:\/\//i.test(source.manifestUrl || '') ? source.manifestUrl : '');
    releaseLink.classList.toggle('hidden', !href);
    if (href) {
      releaseLink.href = href;
      releaseLink.textContent = validRepo ? 'Buka GitHub Releases ↗' : 'Buka Manifest ↗';
    } else {
      releaseLink.removeAttribute('href');
    }
  }

  list.replaceChildren();
  status.textContent = 'Memuat rilis dan daftar patch…';
  setSourceDetailsTab('summary');
  document.getElementById('btnSourceDetailsTabSummary').onclick = () => setSourceDetailsTab('summary');
  document.getElementById('btnSourceDetailsTabPatches').onclick = () => setSourceDetailsTab('patches');
  modal.classList.remove('hidden');
  requestAnimationFrame(() => title.focus());

  try {
    const releases = source.repository ? await loadSourceReleaseList(source, false, { summaryOnly: false }) : [];
    if (requestId !== wizardSourceDetailsRequestId || modal.classList.contains('hidden')) return;

    const { stable, dev, latest } = splitLatestSourceChannelReleases(source, releases);
    document.getElementById('wizardSourceDetailsStableTag').textContent = stable ? (stable.tag_name || stable.name || 'Ada') : 'Belum ada';
    document.getElementById('wizardSourceDetailsStableDate').textContent = stable
      ? (formatCompactReleaseDate(stable.published_at || stable.created_at) || 'Tanggal belum tersedia')
      : 'Tidak ada rilis stabil';
    document.getElementById('wizardSourceDetailsDevTag').textContent = dev ? (dev.tag_name || dev.name || 'Ada') : 'Belum ada';
    document.getElementById('wizardSourceDetailsDevDate').textContent = dev
      ? (formatCompactReleaseDate(dev.published_at || dev.created_at) || 'Tanggal belum tersedia')
      : 'Tidak ada rilis dev';

    if (engineBadge) {
      const engine = typeof getReleaseEngineFormat === 'function' ? getReleaseEngineFormat(source, latest) : 'morphe';
      engineBadge.textContent = engine === 'reseam' ? 'Mesin Reseam' : 'Mesin Morphe';
    }

    notesChannel = (latest && !latest.prerelease) || (!dev && stable) ? 'stable' : 'dev';
    const selectNotesChannel = ch => {
      notesChannel = ch;
      renderSourceDetailsChannelNotes(notesChannel, stable, dev);
    };
    selectNotesChannel(notesChannel);
    document.getElementById('btnDetailsChannelStable').onclick = () => { if (stable) selectNotesChannel('stable'); };
    document.getElementById('btnDetailsChannelDev').onclick = () => { if (dev) selectNotesChannel('dev'); };
    document.getElementById('btnDetailsNotesStable').onclick = () => { if (stable) selectNotesChannel('stable'); };
    document.getElementById('btnDetailsNotesDev').onclick = () => { if (dev) selectNotesChannel('dev'); };

    const tag = latest?.tag_name || latest?.name || '';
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
    loadedPatches = patches;
    const matching = packageName ? loadedPatches.filter(p => patchMatchesPackage(p, packageName)) : loadedPatches;
    const withOpts = matching.filter(p => normalizeSourceDetailOptions(p).length > 0).length;
    if (patchCountBadge) patchCountBadge.textContent = `(${loadedPatches.length})`;
    if (compatPill) {
      compatPill.textContent = packageName ? `${matching.length} patch cocok` : `${loadedPatches.length} patch`;
    }
    if (compatNote) {
      let recText = '';
      if (packageName && typeof extractVersionsForApp === 'function') {
        const rec = extractVersionsForApp(matching, packageName)?.recommendedVersion;
        if (rec) recText = `Rekomendasi APK: v${rec} · `;
      }
      compatNote.textContent = packageName
        ? `${recText}${matching.length} dari ${loadedPatches.length} patch mendukung ${appDisplayName} (${withOpts} beropsi).`
        : `${loadedPatches.length} total patch tersedia (${withOpts} memiliki opsi konfigurasi).`;
    }

    const refreshPatchTab = () => {
      const q = patchSearchInput?.value || '';
      if (patchClearBtn) patchClearBtn.hidden = !q.trim();
      const shown = renderWizardSourcePatchDetails(loadedPatches, packageName, appDisplayName, activeScope, q);
      status.textContent = `${shown} patch ditampilkan${packageName && activeScope === 'app' ? ` khusus ${appDisplayName}` : ' (semua aplikasi)'}`;
    };
    if (patchSearchInput) patchSearchInput.oninput = refreshPatchTab;
    if (patchClearBtn) {
      patchClearBtn.onclick = () => {
        if (patchSearchInput) patchSearchInput.value = '';
        refreshPatchTab();
        patchSearchInput?.focus({ preventScroll: true });
      };
    }
    if (btnScopeApp) {
      btnScopeApp.onclick = () => {
        activeScope = 'app';
        btnScopeApp.classList.add('active');
        btnScopeApp.setAttribute('aria-pressed', 'true');
        btnScopeAll?.classList.remove('active');
        btnScopeAll?.setAttribute('aria-pressed', 'false');
        refreshPatchTab();
      };
    }
    if (btnScopeAll) {
      btnScopeAll.onclick = () => {
        activeScope = 'all';
        btnScopeAll.classList.add('active');
        btnScopeAll.setAttribute('aria-pressed', 'true');
        btnScopeApp?.classList.remove('active');
        btnScopeApp?.setAttribute('aria-pressed', 'false');
        refreshPatchTab();
      };
    }
    refreshPatchTab();
  } catch (error) {
    if (requestId !== wizardSourceDetailsRequestId) return;
    if (compatPill) compatPill.textContent = 'Gagal memuat';
    if (compatNote) compatNote.textContent = error?.message || 'Informasi patch tidak dapat dimuat.';
    status.textContent = error?.message || 'Informasi patch tidak dapat dimuat.';
  }
}

function updatePendingReleaseAction(tag) {
  const button = document.getElementById('btnConfirmPatchTag');
  const status = document.getElementById('wizardReleasePendingStatus');
  if (!button) return;
  const selected = String(tag || '').trim();
  button.disabled = !selected || Boolean(STATE.channelLoading);
  const label = button.querySelector('span');
  if (label) label.textContent = 'Lanjut ke versi APK';
  if (status) status.textContent = selected ? `Rilis dipilih: ${selected}` : 'Belum dipilih';
}

function syncReleasePickerSearchToggle(queryText = null) {
  if (typeof syncHeaderSearchToggleForStep !== 'function') return;
  const modal = document.getElementById('modalPatchTagPicker');
  const scrollable = document.getElementById('modalTagsScrollBody') || document.getElementById('modalTagsList');
  const anchor = document.getElementById('wizardReleaseSearchAnchor');
  const searchInput = document.getElementById('inputSearchPatchTag');
  const active = Boolean(STATE.wizardStep === 2 && modal && !modal.classList.contains('hidden') && scrollable && anchor);
  syncHeaderSearchToggleForStep({
    step: 'releases',
    scrollable,
    anchor,
    searchInput,
    query: queryText ?? searchInput?.value ?? '',
    clearButton: document.getElementById('btnClearPatchTagSearch'),
    onClear: () => {
      if (typeof tagPickerSearch !== 'undefined') tagPickerSearch = '';
      if (typeof renderFilteredTagsList === 'function') renderFilteredTagsList();
    },
    isActive: () => active
  });
}

function renderEmptyReleasePickerState(listContainer, activeSrc, totalReleases = 0) {
  if (!listContainer) return;
  const canLoadMore = Boolean(activeSrc && typeof getSourceReleasePaginationState === 'function' && getSourceReleasePaginationState(activeSrc).hasMore);
  const message = totalReleases === 0
    ? 'Sumber ini tidak menyediakan data rilis.'
    : canLoadMore
      ? `Belum ada rilis yang cocok di ${totalReleases} entri yang dimuat.`
      : 'Tidak ada rilis yang cocok dengan filter atau pencarian.';
  listContainer.innerHTML = `<div class="tag-picker-item" style="justify-content:center;color:#94A3B8;padding:24px 12px;"><span class="morphe-muted-hint">${escapeHtml(message)}</span></div>`;
  appendReleaseLoadMoreFooter(listContainer, activeSrc, 0);
}

function appendReleaseLoadMoreFooter(listContainer, activeSrc, filteredCount = 0) {
  if (!listContainer || !activeSrc || typeof getSourceReleasePaginationState !== 'function' || typeof loadOlderSourceReleases !== 'function') return;
  const paging = getSourceReleasePaginationState(activeSrc);
  if (!paging.hasMore && !paging.loading && !paging.error) return;

  const wrap = document.createElement('div');
  wrap.className = 'tag-load-more-wrap';
  const totalLoaded = Array.isArray(STATE.patchReleases) ? STATE.patchReleases.length : 0;

  const hint = document.createElement('p');
  hint.className = 'tag-load-more-hint';
  if (paging.error) {
    hint.textContent = paging.error;
    hint.classList.add('is-error');
  } else if (filteredCount === 0 && totalLoaded > 0) {
    hint.textContent = 'Coba muat halaman rilis sebelumnya untuk mencari versi yang lebih lama.';
  } else {
    hint.textContent = `${totalLoaded} rilis dimuat`;
  }
  wrap.appendChild(hint);

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'btnLoadOlderReleases';
  btn.className = 'wizard-app-load-more';
  btn.disabled = Boolean(paging.loading);
  btn.textContent = paging.loading
    ? 'Memuat rilis sebelumnya…'
    : paging.error
      ? 'Coba muat rilis lebih lama lagi'
      : 'Muat rilis lebih lama';
  btn.addEventListener('click', async () => {
    if (btn.disabled) return;
    btn.disabled = true;
    btn.textContent = 'Memuat rilis sebelumnya…';
    const result = await loadOlderSourceReleases(activeSrc);
    if (STATE.currentSource === activeSrc.id && Array.isArray(result?.releases)) {
      const bundleReleases = typeof sourceReleaseBundleAsset === 'function'
        ? result.releases.filter(release => sourceReleaseBundleAsset(activeSrc, release))
        : result.releases;
      if (bundleReleases.length > 0) STATE.patchReleases = bundleReleases;
    }
    if (typeof renderFilteredTagsList === 'function') renderFilteredTagsList();
  });
  wrap.appendChild(btn);
  listContainer.appendChild(wrap);
}
