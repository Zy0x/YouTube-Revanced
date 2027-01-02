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
  return blocks.join('') || '<p class="notes-empty">This release includes no changelog notes.</p>';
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
  if (!latest) return 'Latest · date unavailable';
  const rawVersion = latest.tag_name || latest.name || 'Unknown version';
  const version = typeof formatReleaseDisplayTag === 'function'
    ? formatReleaseDisplayTag(latest, rawVersion)
    : rawVersion;
  const date = formatCompactReleaseDate(latest.published_at || latest.created_at);
  const prefix = latest.isLocalBundle ? 'Local' : 'Latest';
  return `${prefix} · ${version}${date ? ` · ${date}` : ''}`;
}

function renderSourceLatestRelease(source) {
  const latest = getKnownLatestSourceRelease(source);
  if (!latest) return `<span class="source-item-latest" data-source-latest="${escapeHtml(source.id)}"><span class="source-item-latest-version">Latest · date unavailable</span></span>`;
  const rawVersion = latest.tag_name || latest.name || 'Unknown version';
  const version = typeof formatReleaseDisplayTag === 'function'
    ? formatReleaseDisplayTag(latest, rawVersion)
    : rawVersion;
  const cleanVersion = latest.isLocalBundle ? version.replace(/\s*\(Local\)$/i, '') : version;
  const date = formatCompactReleaseDate(latest.published_at || latest.created_at);
  const prefix = latest.isLocalBundle ? 'Local' : 'Latest';
  return `<span class="source-item-latest" data-source-latest="${escapeHtml(source.id)}"><span class="source-item-latest-version">${prefix} · ${escapeHtml(cleanVersion)}</span>${date ? `<time class="source-item-latest-date">${escapeHtml(date)}</time>` : ''}</span>`;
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
  if (typeof value === 'boolean') return value ? 'Enabled (true)' : 'Disabled (false)';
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
      title: opt?.title || opt?.name || opt?.key || 'Option',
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
    msg.textContent = normalizedQuery ? 'No patches or options match your search.' : 'No patches for this filter yet.';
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
    title.textContent = patch.name || patch.id || 'Unnamed patch';
    head.appendChild(title);

    const options = normalizeSourceDetailOptions(patch);
    const compat = sourcePatchCompatibility(patch);
    const matchesTarget = Boolean(packageName && patchMatchesPackage(patch, packageName));
    const badges = document.createElement('div');
    badges.className = 'source-details-patch-badges';
    if (options.length) {
      const optBadge = document.createElement('span');
      optBadge.className = 'source-details-patch-badge is-opts';
      optBadge.textContent = `${options.length} ${options.length === 1 ? 'option' : 'options'}`;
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
    description.textContent = patch.description || 'No description provided for this patch.';
    card.appendChild(description);

    const compatible = document.createElement('p');
    compatible.className = 'wizard-source-patch-compat';
    compatible.textContent = compat.length
      ? `Apps: ${compat.join(', ')}${packageName && compat.includes(packageName) ? ' · matches selection' : ''}`
      : 'Apps: All supported apps';
    card.appendChild(compatible);

    if (options.length) {
      const optsBox = document.createElement('div');
      optsBox.className = 'source-details-options-box';
      const optsHead = document.createElement('div');
      optsHead.className = 'source-details-options-head';
      const optTitle = document.createElement('strong');
      optTitle.textContent = `Options (${options.length})`;
      const optHint = document.createElement('small');
      optHint.textContent = 'Configurable in Patch features';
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
          defEl.textContent = `Default: ${option.defaultLabel}`;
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
          choiceEl.textContent = `Options: ${option.choices.slice(0, 8).join(', ')}${option.choices.length > 8 ? ` (+${option.choices.length - 8})` : ''}`;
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
    if (badge) { badge.textContent = 'Unavailable'; badge.className = 'source-details-notes-badge'; }
    if (meta) meta.textContent = 'No release notes available from this source yet.';
    if (body) body.textContent = '';
    if (expandBtn) expandBtn.classList.add('hidden');
    return;
  }

  const rawTag = chosen.tag_name || chosen.name || 'Unknown version';
  const tag = typeof formatReleaseDisplayTag === 'function'
    ? formatReleaseDisplayTag(chosen, rawTag)
    : rawTag;
  const isDev = Boolean(chosen.prerelease);
  const dateText = formatCompactReleaseDate(chosen.published_at || chosen.created_at) || 'Date unavailable';
  if (badge) {
    badge.textContent = `${tag} · ${chosen.isLocalBundle ? 'Local' : isDev ? 'Dev' : 'Stable'}`;
    badge.className = `source-details-notes-badge ${isDev ? 'is-dev' : 'is-stable'}`;
  }
  if (meta) {
    meta.textContent = `Version ${tag} (${chosen.isLocalBundle ? 'Local bundle' : isDev ? 'Pre-release / Dev' : 'Stable Release'} · ${dateText})`;
  }
  const rawBody = normalizeReleaseBodyToMarkdown(chosen.body || '');
  if (body) {
    if (rawBody) {
      body.innerHTML = renderReleaseNotesMarkdown(rawBody);
    } else {
      body.textContent = 'This release summary does not include full release notes. Use Open GitHub Releases below to view the full changelog.';
    }
    const isLong = rawBody.length > 260 || rawBody.split('\n').length > 5;
    body.classList.toggle('is-collapsed', isLong);
    if (expandBtn) {
      expandBtn.classList.toggle('hidden', !isLong);
      expandBtn.textContent = 'Show full notes';
      expandBtn.onclick = () => {
        const collapsed = body.classList.toggle('is-collapsed');
        expandBtn.textContent = collapsed ? 'Show full notes' : 'Hide details';
      };
    }
  }
}

function renderSourceDetailsLocalOverrides(source, onChanged = null) {
  const card = document.getElementById('wizardSourceDetailsLocalCard');
  const countBadge = document.getElementById('wizardSourceDetailsLocalCount');
  const listEl = document.getElementById('wizardSourceDetailsLocalList');
  const input = document.getElementById('inputDetailsImportLocalBundle');
  const inspectBtn = document.getElementById('btnDetailsInspectLocalBundle');
  const statusEl = document.getElementById('detailsLocalBundleStatus');
  if (!card || !source) return;
  card.classList.toggle('hidden', Boolean(source.isLocalBundle));
  if (source.isLocalBundle) return;

  const locals = typeof getLocalBundlesForSource === 'function' ? getLocalBundlesForSource(source.id) : [];
  if (countBadge) countBadge.textContent = locals.length ? `${locals.length} loaded` : 'None';
  if (listEl) {
    listEl.replaceChildren();
    locals.forEach(entry => {
      const row = document.createElement('div');
      row.className = 'source-local-override-item';
      const meta = document.createElement('div');
      meta.className = 'source-local-override-meta';
      const title = document.createElement('strong');
      title.textContent = entry.name || entry.fileName || entry.id;
      const sub = document.createElement('small');
      const shortSha = entry.sha256 ? ` · sha:${String(entry.sha256).slice(0, 8)}` : '';
      const countText = entry.patchCount ? ` · ${entry.patchCount} patches` : '';
      sub.textContent = `${entry.format === 'reseam' ? 'Reseam' : 'Morphe'} · ${entry.fileName || ''}${shortSha}${countText}`;
      meta.append(title, sub);

      const actions = document.createElement('div');
      actions.className = 'tag-local-row-actions';
      if (entry.inspected === false && typeof inspectLocalBundleWithRuntime === 'function') {
        const inspectRowBtn = document.createElement('button');
        inspectRowBtn.type = 'button';
        inspectRowBtn.className = 'btn-tag-inspect-local';
        inspectRowBtn.textContent = 'Load patches';
        inspectRowBtn.setAttribute('aria-label', `Load patch list for ${entry.name || entry.fileName}`);
        inspectRowBtn.onclick = async () => {
          inspectRowBtn.disabled = true;
          inspectRowBtn.textContent = 'Loading…';
          try {
            const data = await inspectLocalBundleWithRuntime(entry.bundleUrl, true);
            if (!data.inspected || !Array.isArray(data.patches) || !data.patches.length) {
              throw new Error(data.message || 'Could not read patch list from this bundle.');
            }
            attachLocalBundleToSource(source.id, {
              ...entry,
              format: data.format || entry.format,
              publicKey: data.publicKey || entry.publicKey || '',
              bundleVersion: data.bundleVersion || entry.bundleVersion || '',
              inspected: true,
              patches: data.patches
            });
            if (statusEl) statusEl.textContent = `Loaded ${data.patches.length} patches.`;
            renderSourceDetailsLocalOverrides(source, onChanged);
            if (typeof onChanged === 'function') onChanged();
          } catch (err) {
            if (statusEl) statusEl.textContent = err.message || 'Failed to inspect local bundle.';
            inspectRowBtn.disabled = false;
            inspectRowBtn.textContent = 'Load patches';
          }
        };
        actions.appendChild(inspectRowBtn);
      }

      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'btn-tag-remove-local';
      rmBtn.textContent = 'Remove';
      rmBtn.setAttribute('aria-label', `Remove local bundle ${entry.name || entry.fileName}`);
      rmBtn.onclick = async () => {
        if (rmBtn.dataset.confirmDelete !== 'true') {
          rmBtn.dataset.confirmDelete = 'true';
          rmBtn.classList.add('is-confirming');
          rmBtn.textContent = 'Tap again';
          clearTimeout(Number(rmBtn.dataset.confirmTimer || 0));
          rmBtn.dataset.confirmTimer = String(setTimeout(() => {
            delete rmBtn.dataset.confirmDelete;
            rmBtn.classList.remove('is-confirming');
            rmBtn.textContent = 'Remove';
          }, 4000));
          return;
        }
        clearTimeout(Number(rmBtn.dataset.confirmTimer || 0));
        if (typeof deletePerSourceLocalBundle === 'function') {
          await deletePerSourceLocalBundle(source.id, entry.id);
        }
        renderSourceDetailsLocalOverrides(source, onChanged);
        if (typeof onChanged === 'function') onChanged();
      };
      actions.appendChild(rmBtn);
      row.append(meta, actions);
      listEl.appendChild(row);
    });
  }

  if (statusEl && !statusEl.dataset.keep) statusEl.textContent = '';
  if (input) {
    input.onchange = async event => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file || typeof handlePerSourceLocalBundleImport !== 'function') return;
      const labelEl = document.querySelector('#btnDetailsImportLocalBundle span');
      if (statusEl) statusEl.dataset.keep = '1';
      await handlePerSourceLocalBundleImport(source, file, {
        statusEl,
        buttonLabelEl: labelEl,
        inspectBtn,
        onAttached: () => {
          renderSourceDetailsLocalOverrides(source, onChanged);
          if (typeof onChanged === 'function') onChanged();
        }
      });
      if (statusEl) delete statusEl.dataset.keep;
    };
  }
  if (inspectBtn) {
    inspectBtn.classList.add('hidden');
    inspectBtn.onclick = async () => {
      const bundleUrl = inspectBtn.dataset.bundleUrl || '';
      const bundleId = inspectBtn.dataset.bundleId || '';
      if (!bundleUrl || typeof inspectLocalBundleWithRuntime !== 'function') return;
      const existing = locals.find(item => item.bundleUrl === bundleUrl || item.id === bundleId);
      inspectBtn.disabled = true;
      inspectBtn.textContent = 'Preparing runtime & reading patches…';
      try {
        const data = await inspectLocalBundleWithRuntime(bundleUrl, true);
        if (!data.inspected || !Array.isArray(data.patches) || !data.patches.length) {
          throw new Error(data.message || 'Could not read patch list from this bundle.');
        }
        attachLocalBundleToSource(source.id, {
          id: existing?.id || bundleId,
          bundleUrl,
          format: data.format || existing?.format,
          name: existing?.name,
          fileName: existing?.fileName,
          size: existing?.size,
          sha256: existing?.sha256,
          publicKey: data.publicKey || existing?.publicKey || '',
          bundleVersion: data.bundleVersion || existing?.bundleVersion || '',
          inspected: true,
          patches: data.patches
        });
        inspectBtn.classList.add('hidden');
        if (statusEl) statusEl.textContent = `Loaded ${data.patches.length} patches.`;
        renderSourceDetailsLocalOverrides(source, onChanged);
        if (typeof onChanged === 'function') onChanged();
      } catch (err) {
        if (statusEl) statusEl.textContent = err.message || 'Failed to inspect local bundle.';
      } finally {
        inspectBtn.disabled = false;
        inspectBtn.textContent = 'Load patch list (prepare runtime)';
      }
    };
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
  const appDisplayName = STATE.currentApp?.name || packageName || 'selected app';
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
    engineBadge.textContent = engine === 'reseam' ? 'Reseam Engine' : 'Morphe Engine';
    engineBadge.classList.remove('hidden');
  }
  if (compatTitle) compatTitle.textContent = packageName ? `Compatibility for ${appDisplayName}` : 'Source patch coverage';
  if (compatPill) compatPill.textContent = 'Checking…';
  if (compatNote) compatNote.textContent = 'Loading latest release and patch list…';
  if (patchCountBadge) patchCountBadge.textContent = '';
  if (patchSearchInput) patchSearchInput.value = '';
  if (patchClearBtn) patchClearBtn.hidden = true;
  if (btnScopeApp) {
    btnScopeApp.textContent = packageName ? `${appDisplayName} only` : 'App-specific';
    btnScopeApp.hidden = !packageName;
    btnScopeApp.classList.toggle('active', activeScope === 'app');
    btnScopeApp.setAttribute('aria-pressed', String(activeScope === 'app'));
  }
  if (btnScopeAll) {
    btnScopeAll.classList.toggle('active', activeScope === 'all');
    btnScopeAll.setAttribute('aria-pressed', String(activeScope === 'all'));
  }
  if (copyBtn) {
    copyBtn.textContent = source.repository ? 'Copy repo slug' : 'Copy manifest URL';
    copyBtn.onclick = () => {
      const val = source.repository || source.manifestUrl || source.id || '';
      navigator.clipboard?.writeText(val).catch(() => {});
      copyBtn.textContent = 'Copied ✓';
      setTimeout(() => { copyBtn.textContent = source.repository ? 'Copy repo slug' : 'Copy manifest URL'; }, 1400);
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
      releaseLink.textContent = validRepo ? 'Open GitHub Releases ↗' : 'Open Manifest ↗';
    } else {
      releaseLink.removeAttribute('href');
    }
  }

  list.replaceChildren();
  status.textContent = 'Loading releases and patch list…';
  renderSourceDetailsLocalOverrides(source, () => {
    if (typeof renderWizardSourcePickerList === 'function') renderWizardSourcePickerList();
    if (typeof renderWizardActiveSource === 'function') renderWizardActiveSource();
    if (typeof renderStep2ChannelSection === 'function') renderStep2ChannelSection();
  });
  setSourceDetailsTab('summary');
  document.getElementById('btnSourceDetailsTabSummary').onclick = () => setSourceDetailsTab('summary');
  document.getElementById('btnSourceDetailsTabPatches').onclick = () => setSourceDetailsTab('patches');
  modal.classList.remove('hidden');
  requestAnimationFrame(() => title.focus());

  try {
    const releases = source.repository ? await loadSourceReleaseList(source, false, { summaryOnly: false }) : [];
    if (requestId !== wizardSourceDetailsRequestId || modal.classList.contains('hidden')) return;

    const { stable, dev, latest } = splitLatestSourceChannelReleases(source, releases);
    const formatRel = rel => typeof formatReleaseDisplayTag === 'function'
      ? formatReleaseDisplayTag(rel, rel?.tag_name || rel?.name || 'Available')
      : (rel?.tag_name || rel?.name || 'Available');
    document.getElementById('wizardSourceDetailsStableTag').textContent = stable ? formatRel(stable) : 'None';
    document.getElementById('wizardSourceDetailsStableDate').textContent = stable
      ? (formatCompactReleaseDate(stable.published_at || stable.created_at) || 'Date unavailable')
      : 'No stable release';
    document.getElementById('wizardSourceDetailsDevTag').textContent = dev ? formatRel(dev) : 'None';
    document.getElementById('wizardSourceDetailsDevDate').textContent = dev
      ? (formatCompactReleaseDate(dev.published_at || dev.created_at) || 'Date unavailable')
      : 'No dev release';

    if (engineBadge) {
      const engine = typeof getReleaseEngineFormat === 'function' ? getReleaseEngineFormat(source, latest) : 'morphe';
      engineBadge.textContent = engine === 'reseam' ? 'Reseam Engine' : 'Morphe Engine';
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
    const isLocalLatest = Boolean(latest?.isLocalBundle || String(tag).startsWith('local:'));
    let data = null;
    if (isLocalLatest) {
      const localEntry = typeof getLocalBundlesForSource === 'function'
        ? getLocalBundlesForSource(source.id).find(item => item.tag === tag || item.id === latest?.localBundleId)
        : null;
      const localPatches = Array.isArray(localEntry?.patches) && localEntry.patches.length
        ? localEntry.patches
        : (Array.isArray(latest?.patches) && latest.patches.length ? latest.patches : null);
      if (localPatches) {
        data = { patches: localPatches };
      } else if (STATE.currentSource === source.id && STATE.patchTag === tag && Array.isArray(STATE.patches) && STATE.patches.length) {
        data = { patches: STATE.patches };
      } else {
        throw new Error('Local bundle patches are not loaded yet. Tap "Load patches" under Local patch bundle override to inspect them.');
      }
    } else {
      const releaseUrl = tag ? sourceReleaseManifestUrl(source, tag) : '';
      if (releaseUrl) data = await fetchManifestWithFallback(releaseUrl);
      if (!getManifestPatchList(data, tag) && tag) {
        const bundleId = resolveSourceRegistryBundleId(source, tag);
        if (bundleId && STATE.daemonOnline) {
          data = await fetchJsonSafe(`${STATE.daemonUrl}/api/v1/sources/catalog/patches?bundle=${encodeURIComponent(bundleId)}`);
        }
      }
      if (!getManifestPatchList(data, tag) && source.manifestUrl) data = await fetchManifestWithFallback(source.manifestUrl);
    }
    if (requestId !== wizardSourceDetailsRequestId || modal.classList.contains('hidden')) return;

    const patches = getManifestPatchList(data, tag);
    if (!patches) throw new Error('Patch manifest could not be loaded from this source.');
    loadedPatches = patches;
    const matching = packageName ? loadedPatches.filter(p => patchMatchesPackage(p, packageName)) : loadedPatches;
    const withOpts = matching.filter(p => normalizeSourceDetailOptions(p).length > 0).length;
    if (patchCountBadge) patchCountBadge.textContent = `(${loadedPatches.length})`;
    if (compatPill) {
      compatPill.textContent = packageName
        ? `${matching.length} matching ${matching.length === 1 ? 'patch' : 'patches'}`
        : `${loadedPatches.length} ${loadedPatches.length === 1 ? 'patch' : 'patches'}`;
    }
    if (compatNote) {
      let recText = '';
      if (packageName && typeof extractVersionsForApp === 'function') {
        const rec = extractVersionsForApp(matching, packageName)?.recommendedVersion;
        if (rec) recText = `Recommended APK: v${rec} · `;
      }
      compatNote.textContent = packageName
        ? `${recText}${matching.length} of ${loadedPatches.length} patches support ${appDisplayName} (${withOpts} with options).`
        : `${loadedPatches.length} total patches available (${withOpts} have configuration options).`;
    }

    const refreshPatchTab = () => {
      const q = patchSearchInput?.value || '';
      if (patchClearBtn) patchClearBtn.hidden = !q.trim();
      const shown = renderWizardSourcePatchDetails(loadedPatches, packageName, appDisplayName, activeScope, q);
      status.textContent = `${shown} ${shown === 1 ? 'patch' : 'patches'} shown${packageName && activeScope === 'app' ? ` for ${appDisplayName}` : ' (all apps)'}`;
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
    if (compatPill) compatPill.textContent = 'Failed to load';
    if (compatNote) compatNote.textContent = error?.message || 'Patch info could not be loaded.';
    status.textContent = error?.message || 'Patch info could not be loaded.';
  }
}

function updatePendingReleaseAction(tag) {
  const button = document.getElementById('btnConfirmPatchTag');
  const status = document.getElementById('wizardReleasePendingStatus');
  if (!button) return;
  const selected = String(tag || '').trim();
  button.disabled = !selected || Boolean(STATE.channelLoading);
  const label = button.querySelector('span');
  if (label) label.textContent = 'Continue to APK version';
  if (status) {
    if (!selected) {
      status.textContent = 'Not selected';
    } else {
      const matchedRel = (STATE.patchReleases || []).find(item => (item.tag_name || item.name) === selected);
      const displaySelected = typeof formatReleaseDisplayTag === 'function'
        ? formatReleaseDisplayTag(matchedRel, selected)
        : selected;
      status.textContent = `Selected: ${displaySelected}`;
    }
  }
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
    ? 'This source does not provide release data.'
    : canLoadMore
      ? `No matching releases found in ${totalReleases} loaded entries.`
      : 'No releases match your filter or search.';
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
    hint.textContent = 'Try loading older releases to search earlier versions.';
  } else {
    hint.textContent = `${totalLoaded} releases loaded`;
  }
  wrap.appendChild(hint);

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'btnLoadOlderReleases';
  btn.className = 'wizard-app-load-more';
  btn.disabled = Boolean(paging.loading);
  btn.textContent = paging.loading
    ? 'Loading previous releases…'
    : paging.error
      ? 'Try loading older releases'
      : 'Load older releases';
  btn.addEventListener('click', async () => {
    if (btn.disabled) return;
    btn.disabled = true;
    btn.textContent = 'Loading previous releases…';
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
