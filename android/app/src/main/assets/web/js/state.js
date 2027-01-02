/**
 * YouTube RVX — State Management & Constants
 * Version: 2.1.15
 */

const STATE = {
  uiMode: RVX_STORAGE.local.getItem('rvx_ui_mode') || 'morphe',
  activeScreen: 'home', // 'home' | 'version' | 'patches' | 'progress' | 'wizard'
  tuiScreen: 'main',
  tuiSelectedIndex: 0,

  // Setup Wizard & Returning User Dashboard State
  setupCompleted: RVX_STORAGE.local.getItem('rvx_setup_completed') === 'true',
  wizardStep: 1, // App, source, version, mode, patches, advanced, storage, review.
  wizardStorageDraft: null,
  wizardStorageValidated: false,
  wizardStorageBusy: false,
  wizardReviewKey: '',
  wizardReviewLoading: false,
  wizardReviewError: '',
  targetMode: null, // user must explicitly choose 'root' or 'non-root'
  appConfigs: {},

  // Multi-Application MPP Support
  allManifestPatches: [],
  availableApps: [],
  currentApp: null,

  sources: [],
  registryApps: [],
  sourceManifestCache: {},
  sourceManifestCacheKey: {},
  sourceManifestLoadToken: {},
  sourceManifestStatus: {},
  sourceReleases: {},
  currentSource: null,
  patchTag: '',
  patchReleases: [],
  channelLoading: false,
  channelLoadToken: 0,
  currentVersion: '',
  showAllVersions: false,
  sourceVersions: [],
  selectedExternalVersion: null,
  otherVersions: [],
  otherVersionsTotal: 0,
  otherVersionsNextOffset: 0,
  otherVersionsQuery: '',
  otherVersionsChannel: 'all',
  otherVersionsLoading: false,
  otherVersionsRefreshedAt: 0,
  stepRefreshState: {},
  preReleasePatches: RVX_STORAGE.local.getItem('rvx_pre_release_patches') !== 'false',
  experimentalAppVersions: RVX_STORAGE.local.getItem('rvx_experimental_app_versions') === 'true',
  recommendedVersion: '',
  installedVersion: null,
  catalogVersions: [],
  availableVersions: [],
  versionSearch: '',
  versionDisplayLimit: 4,

  patches: [],
  selectedPatches: new Set(),
  selectedOptions: {},
  selectedOptionsByPatch: {},
  goldenPreset: null,
  filterEnabledOnly: false,
  patchSearchQuery: '',
  patchListFilter: 'all',
  patchSortOrder: 'az',
  editingPatchName: null,
  modeEditorExpanded: true,
  morpheEngineOptions: (() => {
    try {
      const saved = JSON.parse(RVX_STORAGE.local.getItem('rvx_morphe_engine_config') || '{}');
      return {
        keystoreMode: saved.keystoreMode || 'persistent',
        customKeystorePath: saved.customKeystorePath || '',
        keystorePassword: '',
        keystoreAlias: saved.keystoreAlias || '',
        keystoreEntryPassword: '',
        signerName: saved.signerName || 'Morphe',
        stripLibs: saved.stripLibs === true,
        selectedArchs: Array.isArray(saved.selectedArchs) && saved.selectedArchs.length > 0 ? saved.selectedArchs : ['arm64-v8a'],
        bytecodeMode: saved.bytecodeMode || 'STRIP_FAST',
        continueOnError: saved.executionPolicyVersion === 2 && saved.continueOnError === true,
        force: saved.executionPolicyVersion === 2 && saved.force === true,
        executionPolicyVersion: 2,
        disablePurge: saved.disablePurge === true,
        includeUpdateNotifier: saved.includeUpdateNotifier === true,
        updateNotifierTag: typeof saved.updateNotifierTag === 'string' ? saved.updateNotifierTag.trim() : '',
        hideCompatDialog: saved.hideCompatDialog === true,
      };
    } catch (_) {
      return {
        keystoreMode: 'persistent',
        customKeystorePath: '',
        keystorePassword: '',
        keystoreAlias: '',
        keystoreEntryPassword: '',
        signerName: 'Morphe',
        stripLibs: false,
        selectedArchs: ['arm64-v8a'],
        bytecodeMode: 'STRIP_FAST',
        continueOnError: false,
        force: false,
        executionPolicyVersion: 2,
        disablePurge: false,
        includeUpdateNotifier: false,
        updateNotifierTag: '',
        hideCompatDialog: false,
      };
    }
  })(),
  patchOptionsDraft: {},
  patchOptionFiles: {},
  patchOptionsReturnFocusId: '',
  optionPreviewCache: {},
  forceOptionPreviewRefresh: false,

  // MicroG smart prompt tracking
  microgWarningDismissed: false,

  authToken: RVX_STORAGE.local.getItem('rvx_gh_pat') || '',
  authUser: null,
  engineMode: window.RVX_RUNTIME?.isRootWebUI ? 'local' : 'browser',
  runtimeCapabilities: null,
  portableEngineManifest: null,
  portableEngineStatus: null,
  selectedRelease: null,
  selectedApkFile: null,
  stockApkMode: 'auto', // 'auto' | 'custom'
  customStockApk: null, // { path, name, packageName, version, size }
  forceRedownloadStock: false,
  browserDownloadPlan: null,
  browserPatchAbortController: null,
  registrySchemaVersion: 0,
  registryGeneratedAt: '',
  daemonOnline: false,
  daemonUrl: '',
  daemonVersion: '2.1.15',
  daemonStatus: null,
  deviceAccessMode: 'browser-only',
  pendingLocalPatchPayload: null,
  storageLocations: [],
  storageSelection: null,
  storageBrowseKind: '',
  storageBrowsePath: '',
  storageBrowseParent: '',
  storageBrowseReturnFocusId: '',
  pendingDownloadPlan: null,
  eventSource: null,
  buildSession: { status: 'idle', key: '', path: '', blob: null, error: '' },
  activePreset: '',
  patchGroup: '',
  homeAppQuery: '',
  logHistory: []
};

const SVG_CHECK = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
const SVG_GEAR = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`;
const SVG_THUMB = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"/></svg>`;

const DEFAULT_SOURCES = [
  {
    id: 'anddea',
    name: 'Anddea Patches',
    repository: 'anddea/revanced-patches',
    manifestUrl: 'https://raw.githubusercontent.com/anddea/revanced-patches/refs/heads/main/patches-list.json',
    bundleAssetPattern: '*.reseam,*.mpp',
    defaultReleaseType: 'dev',
    isDefault: true,
    isPreinstalled: true,
    badge: 'Recommended',
    avatarText: 'A',
    avatarColor: '#EF4444',
    avatarGradient: 'linear-gradient(135deg, #EF4444 0%, #991B1B 100%)',
    description: 'Comprehensive YouTube RVX customization features with the most active regular updates'
  },
  {
    id: 'morphe',
    name: 'Morphe Official',
    repository: 'MorpheApp/morphe-patches',
    manifestUrl: 'https://raw.githubusercontent.com/MorpheApp/morphe-patches/refs/heads/main/patches-list.json',
    bundleAssetPattern: '*.reseam,*.mpp',
    defaultReleaseType: 'latest',
    isDefault: false,
    isPreinstalled: true,
    badge: 'Morphe Team',
    avatarText: 'M',
    avatarColor: '#3B82F6',
    avatarGradient: 'linear-gradient(135deg, #3B82F6 0%, #1D4ED8 100%)',
    description: 'Official patches curated by the Morphe Manager ecosystem team'
  },
  {
    id: 'piko',
    name: 'Piko Patches',
    repository: 'crimera/piko',
    manifestUrl: 'https://raw.githubusercontent.com/crimera/piko/refs/heads/main/patches-list.json',
    bundleAssetPattern: '*.reseam,*.mpp',
    defaultReleaseType: 'latest',
    isDefault: false,
    isPreinstalled: true,
    badge: 'X & Instagram',
    avatarText: 'P',
    avatarColor: '#6366F1',
    avatarGradient: 'linear-gradient(135deg, #6366F1 0%, #4338CA 100%)',
    description: 'Community patches for Twitter/X and Instagram'
  }
];

const FALLBACK_YOUTUBE_VERSIONS = [
  { version: '21.13.164', isBeta: false },
  { version: '21.12.39', isBeta: false },
  { version: '21.11.37', isBeta: false },
  { version: '20.51.39', isBeta: false }
];

const KNOWN_APP_METADATA = {
  'com.google.android.youtube': {
    name: 'YouTube',
    alias: 'YouTube',
    accentColor: '#FF0033',
    gradient: 'linear-gradient(135deg, #7A121D 0%, #2B0B0E 100%)',
    iconSvg: `<svg viewBox="0 0 24 24" width="28" height="28" fill="#FFFFFF"><path d="M10 15l5.19-3L10 9v6m11.56-7.83c.13.47.22 1.1.28 1.9.07.8.1 1.49.1 2.09L22 12c0 2.19-.16 3.8-.44 4.83-.25.9-.83 1.48-1.73 1.73-.47.13-1.33.22-2.65.28-1.3.07-2.49.1-3.59.1L12 19c-4.19 0-6.8-.16-7.83-.44-.9-.25-1.48-.83-1.73-1.73-.13-.47-.22-1.1-.28-1.9-.07-.8-.1-1.49-.1-2.09L2 12c0-2.19.16-3.8.44-4.83.25-.9.83-1.48 1.73-1.73.47-.13 1.33-.22 2.65-.28 1.3-.07 2.49-.1 3.59-.1L12 5c4.19 0 6.8.16 7.83.44.9.25 1.48.83 1.73 1.73z"/></svg>`
  },
  'com.google.android.apps.youtube.music': {
    name: 'YouTube Music',
    alias: 'YouTubeMusic',
    accentColor: '#FF0000',
    gradient: 'linear-gradient(135deg, #780E1A 0%, #1A0507 100%)',
    iconSvg: `<svg viewBox="0 0 24 24" width="28" height="28" fill="#FFFFFF"><circle cx="12" cy="12" r="10" fill="none" stroke="#FFFFFF" stroke-width="2"/><polygon points="10,8 16,12 10,16"/></svg>`
  },
  'com.reddit.frontpage': {
    name: 'Reddit',
    alias: 'Reddit',
    accentColor: '#FF4500',
    gradient: 'linear-gradient(135deg, #7C2B0D 0%, #1E0C04 100%)',
    iconSvg: `<svg viewBox="0 0 24 24" width="28" height="28" fill="#FFFFFF"><circle cx="12" cy="12" r="9" fill="none" stroke="#FFFFFF" stroke-width="2"/><circle cx="9" cy="11" r="1.5"/><circle cx="15" cy="11" r="1.5"/><path d="M8.5 15c1 1.2 2.3 1.8 3.5 1.8s2.5-.6 3.5-1.8" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round"/></svg>`
  },
  'com.twitter.android': {
    name: 'Twitter / X',
    alias: 'Twitter',
    accentColor: '#1D9BF0',
    gradient: 'linear-gradient(135deg, #163654 0%, #081420 100%)',
    iconSvg: `<svg viewBox="0 0 24 24" width="26" height="26" fill="#FFFFFF"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>`
  },
  'com.zhiliaoapp.musically': {
    name: 'TikTok',
    alias: 'TikTok',
    accentColor: '#00F2FE',
    gradient: 'linear-gradient(135deg, #0C4348 0%, #051A1D 100%)',
    iconSvg: `<svg viewBox="0 0 24 24" width="26" height="26" fill="#FFFFFF"><path d="M12.5 2v12.2a3.8 3.8 0 1 1-3.5-3.8c.4 0 .8.1 1.2.2V6.3c1.5 1.2 3.4 1.9 5.5 1.9V4.5a6.5 6.5 0 0 1-3.2-2.5z"/></svg>`
  },
  'com.instagram.android': {
    name: 'Instagram',
    alias: 'Instagram',
    accentColor: '#E1306C',
    gradient: 'linear-gradient(135deg, #6B1B47 0%, #200715 100%)',
    iconSvg: `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="20" height="20" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"/></svg>`
  },
  'tv.twitch.android.app': {
    name: 'Twitch',
    alias: 'Twitch',
    accentColor: '#9146FF',
    gradient: 'linear-gradient(135deg, #3D1A72 0%, #15062A 100%)',
    iconSvg: `<svg viewBox="0 0 24 24" width="26" height="26" fill="#FFFFFF"><path d="M2.149 0l-1.612 4.119v16.036h5.361v3.845h3.845l3.845-3.845h4.298l6.114-6.114V0H2.149zm19.141 13.065l-3.376 3.376h-4.975l-3.376 3.376v-3.376H4.382V2.149h16.908v10.916zm-9.395-6.837h2.149v6.114h-2.149V6.228zm5.361 0h2.149v6.114h-2.149V6.228z"/></svg>`
  },
  'com.spotify.music': {
    name: 'Spotify',
    alias: 'Spotify',
    accentColor: '#1DB954',
    gradient: 'linear-gradient(135deg, #0F5128 0%, #061F10 100%)',
    iconSvg: `<svg viewBox="0 0 24 24" width="26" height="26" fill="#FFFFFF"><circle cx="12" cy="12" r="10"/><path d="M8 9.5c3-1 6-1 8.5.5M8.5 12.5c2.5-.8 5-.8 7 .5M9 15.5c2-.5 4-.5 5.5.5" stroke="#000000" stroke-width="2" stroke-linecap="round"/></svg>`
  },
  'com.duolingo': {
    name: 'Duolingo',
    alias: 'Duolingo',
    accentColor: '#58CC02',
    gradient: 'linear-gradient(135deg, #2D6B00 0%, #0F2500 100%)',
    iconSvg: `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="9" cy="11" r="2" fill="#FFFFFF"/><circle cx="15" cy="11" r="2" fill="#FFFFFF"/><path d="M10 16c1 1 3 1 4 0"/></svg>`
  },
  'com.strava': {
    name: 'Strava',
    alias: 'Strava',
    accentColor: '#FC4C02',
    gradient: 'linear-gradient(135deg, #7A2400 0%, #260B00 100%)',
    iconSvg: `<svg viewBox="0 0 24 24" width="26" height="26" fill="#FFFFFF"><path d="M15.387 17.944l-2.089-4.116h-3.065L15.387 24l5.15-10.172h-3.066m-7.008-5.599l2.836 5.598h4.172L10.463 0l-7.925 15.57h4.172"/></svg>`
  },
  'com.facebook.katana': {
    name: 'Facebook',
    alias: 'Facebook',
    accentColor: '#1877F2',
    gradient: 'linear-gradient(135deg, #174EA6 0%, #071B3E 100%)'
  },
  'com.instagram.barcelona': {
    name: 'Threads',
    alias: 'Threads',
    accentColor: '#202124',
    gradient: 'linear-gradient(135deg, #303134 0%, #111214 100%)'
  },
  'org.telegram.messenger': {
    name: 'Telegram',
    alias: 'Telegram',
    accentColor: '#229ED9',
    gradient: 'linear-gradient(135deg, #176A93 0%, #082A3B 100%)'
  },
  'com.google.android.inputmethod.latin': {
    name: 'Gboard',
    alias: 'Gboard',
    accentColor: '#4285F4',
    gradient: 'linear-gradient(135deg, #295AA8 0%, #0D2347 100%)'
  },
  'com.lemon.lvoverseas': {
    name: 'CapCut',
    alias: 'CapCut',
    accentColor: '#202124',
    gradient: 'linear-gradient(135deg, #303134 0%, #111214 100%)'
  }
};

const APP_PRIORITY_ORDER = [
  'com.google.android.youtube',
  'com.google.android.apps.youtube.music',
  'com.zhiliaoapp.musically',
  'com.instagram.android',
  'com.twitter.android',
  'com.reddit.frontpage',
  'com.spotify.music',
  'com.facebook.katana',
  'com.instagram.barcelona',
  'tv.twitch.android.app',
  'org.telegram.messenger',
  'com.google.android.inputmethod.latin',
  'com.lemon.lvoverseas',
  'com.strava',
  'com.duolingo'
];

function compareAppsByPriority(a, b) {
  const indexA = APP_PRIORITY_ORDER.indexOf(a.packageName);
  const indexB = APP_PRIORITY_ORDER.indexOf(b.packageName);
  if (indexA !== -1 && indexB !== -1) return indexA - indexB;
  if (indexA !== -1) return -1;
  if (indexB !== -1) return 1;
  return a.name.localeCompare(b.name);
}

const GENERIC_APP_SVG = `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="9" cy="9" r="1.5"/><line x1="9" y1="15" x2="15" y2="15"/></svg>`;

function resolveAppMeta(pkgId, fallbackName = null) {
  const normId = String(pkgId || '').trim();
  if (KNOWN_APP_METADATA[normId]) {
    return { ...KNOWN_APP_METADATA[normId], packageName: normId };
  }
  for (const [key, meta] of Object.entries(KNOWN_APP_METADATA)) {
    if (meta.name.toLowerCase() === normId.toLowerCase() || meta.alias.toLowerCase() === normId.toLowerCase()) {
      return { ...meta, packageName: key };
    }
  }

  let derivedName = fallbackName;
  if (!derivedName) {
    const parts = normId.split('.');
    derivedName = capitalize(parts[parts.length - 1] || normId);
  }

  return {
    packageName: normId,
    name: derivedName,
    alias: derivedName.replace(/\s+/g, ''),
    accentColor: '#63B3ED',
    gradient: 'linear-gradient(135deg, #2D3748 0%, #1A202C 100%)',
    iconSvg: GENERIC_APP_SVG
  };
}

function normalizePackageId(pkgId) {
  const value = String(pkgId || '').trim();
  if (!value || Object.prototype.hasOwnProperty.call(KNOWN_APP_METADATA, value)) return value;
  const normalizedName = value.toLowerCase();
  const known = Object.entries(KNOWN_APP_METADATA).find(([, meta]) =>
    meta.name.toLowerCase() === normalizedName || meta.alias.toLowerCase() === normalizedName
  );
  return known ? known[0] : value;
}

function isSourceCompatibleWithApp(sourceId, pkgName) {
  if (!pkgName) return false;
  const sourceStatus = STATE.sourceManifestStatus[sourceId];
  return sourceStatus?.status === 'ready' && sourceStatus.packageNames instanceof Set
    ? sourceStatus.packageNames.has(pkgName)
    : false;
}

function getCompatibleSourcesForApp(pkgName) {
  if (!pkgName) return [];
  const list = STATE.sources && STATE.sources.length ? STATE.sources : DEFAULT_SOURCES;
  return list.filter(s => isSourceCompatibleWithApp(s.id, pkgName));
}

function getAllSupportedApps() {
  if (typeof extractSupportedApps !== 'function') return [];
  const appsByPackage = new Map();

  Object.entries(STATE.sourceManifestCache || {}).forEach(([sourceId, patches]) => {
    const manifestStatus = STATE.sourceManifestStatus[sourceId];
    if (manifestStatus?.status !== 'ready') return;
    if (!Array.isArray(patches)) return;
    extractSupportedApps(patches).forEach(app => {
      const entry = appsByPackage.get(app.packageName) || {
        ...app,
        patchCount: 0,
        patchNames: new Set(),
        sourcesCount: 0,
        supportingSources: [],
        sourceIds: new Set()
      };
      (app.patchNames || []).forEach(name => entry.patchNames.add(name));
      entry.patchCount = entry.patchNames.size;
      const knownVersionsCount = entry.availableVersionsCount || 0;
      if (app.recommendedVersion && (!entry.recommendedVersion || (app.availableVersionsCount || 0) > knownVersionsCount)) {
        entry.recommendedVersion = app.recommendedVersion;
      }
      entry.availableVersionsCount = Math.max(knownVersionsCount, app.availableVersionsCount || 0);
      if (!entry.sourceIds.has(sourceId)) {
        entry.sourceIds.add(sourceId);
        entry.sourcesCount += 1;
        const source = STATE.sources.find(item => item.id === sourceId);
        entry.supportingSources.push(source?.name || sourceId);
      }
      appsByPackage.set(app.packageName, entry);
    });
  });

  const registryMetadata = new Map((STATE.registryApps || []).map(app => [app.packageName, app]));
  // Registry compatibility is already verified catalog data. Use it for every
  // matched source so the app picker does not need to download every manifest.
  (STATE.sources || []).filter(source => Array.isArray(source.registryPackages)).forEach(source => {
    (source.registryPackages || []).forEach(packageName => {
      const registryApp = registryMetadata.get(packageName) || {};
      const meta = resolveAppMeta(packageName, registryApp.name || null);
      const versions = Array.isArray(registryApp.versions) ? registryApp.versions.filter(Boolean) : [];
      const entry = appsByPackage.get(packageName) || {
        ...meta,
        iconUrl: registryApp.iconUrl || null,
        packageName,
        patchCount: 0,
        patchNames: new Set(),
        sourcesCount: 0,
        supportingSources: [],
        sourceIds: new Set(),
        recommendedVersion: versions.slice().sort((a, b) =>
          String(b).localeCompare(String(a), undefined, { numeric: true, sensitivity: 'base' })
        )[0] || '',
        availableVersionsCount: versions.length,
        catalogCoverageUnknown: true
      };
      if (!entry.iconUrl && registryApp.iconUrl) entry.iconUrl = registryApp.iconUrl;
      if (!entry.sourceIds.has(source.id)) {
        entry.sourceIds.add(source.id);
        entry.sourcesCount += 1;
        entry.supportingSources.push(source.name || source.id);
      }
      entry.catalogCoverageUnknown = true;
      appsByPackage.set(packageName, entry);
    });
  });

  return Array.from(appsByPackage.values()).map(app => ({
    ...app,
    patchNames: Array.from(app.patchNames),
    sourceIds: Array.from(app.sourceIds)
  })).sort(compareAppsByPriority);
}

// Master catalog of all supported apps
STATE.availableApps = [];

function capitalize(str) {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function setText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

function loadPersistedSources() {
  try {
    const raw = RVX_STORAGE.local.getItem('rvx_sources_v2');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (_) {}
  return JSON.parse(JSON.stringify(DEFAULT_SOURCES));
}

function savePersistedSources(sources) {
  try {
    RVX_STORAGE.local.setItem('rvx_sources_v2', JSON.stringify(sources.filter(source => !source.isDiscovered)));
  } catch (_) {}
}

function addCustomSource(source) {
  if (!source || (!source.repository && !source.manifestUrl)) return null;
  const rawInput = (source.repository || source.manifestUrl || '').trim();
  const cleanRepo = rawInput.replace(/^https?:\/\/github\.com\//i, '').replace(/\/$/, '');

  const isUrl = cleanRepo.startsWith('http://') || cleanRepo.startsWith('https://');
  const id = (source.id || (isUrl ? 'custom_' + Date.now().toString(36) : cleanRepo.replace(/[\/\.-]/g, '_').toLowerCase())).slice(0, 32);
  const name = (source.name || (isUrl ? 'Custom Feed' : cleanRepo.split('/')[1] || cleanRepo)).trim();

  const manifestUrl = isUrl
    ? cleanRepo
    : `https://raw.githubusercontent.com/${cleanRepo}/refs/heads/main/patches-list.json`;

  const newSource = {
    id,
    name,
    repository: isUrl ? '' : cleanRepo,
    manifestUrl,
    bundleAssetPattern: '*.reseam,*.mpp',
    defaultReleaseType: source.defaultReleaseType || 'latest',
    isDefault: false,
    isPreinstalled: false,
    badge: 'Custom',
    avatarText: name.charAt(0).toUpperCase() || 'C',
    avatarColor: '#14B8A6',
    avatarGradient: 'linear-gradient(135deg, #14B8A6 0%, #0F766E 100%)',
    description: source.description || (isUrl ? `Custom URL: ${cleanRepo}` : `GitHub: ${cleanRepo}`)
  };

  const existingIdx = STATE.sources.findIndex(s => s.id === id);
  if (existingIdx !== -1) {
    STATE.sources[existingIdx] = newSource;
  } else {
    STATE.sources.push(newSource);
  }
  delete STATE.sourceManifestCache[id];
  delete STATE.sourceManifestCacheKey[id];
  delete STATE.sourceManifestLoadToken[id];
  delete STATE.sourceManifestStatus[id];
  delete STATE.sourceReleases[id];

  savePersistedSources(STATE.sources);
  return newSource;
}

const SOURCE_LOCAL_BUNDLES_KEY = 'rvx_source_local_bundles';

function loadSourceLocalBundlesMap() {
  try {
    const raw = RVX_STORAGE.local.getItem(SOURCE_LOCAL_BUNDLES_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (_) {
    return {};
  }
}

function saveSourceLocalBundlesMap(map) {
  try {
    RVX_STORAGE.local.setItem(SOURCE_LOCAL_BUNDLES_KEY, JSON.stringify(map && typeof map === 'object' ? map : {}));
  } catch (_) {}
}

function getLocalBundlesForSource(sourceId) {
  if (!sourceId) return [];
  const map = loadSourceLocalBundlesMap();
  const list = map[sourceId];
  return Array.isArray(list) ? list.filter(entry => entry && entry.id && entry.bundleUrl) : [];
}

function isLocalBundleUrlReferenced(bundleUrl) {
  const target = String(bundleUrl || '').trim();
  if (!target) return false;
  if ((STATE.sources || []).some(src => src?.isLocalBundle && src.bundleUrl === target)) return true;
  const map = loadSourceLocalBundlesMap();
  return Object.values(map).some(list =>
    Array.isArray(list) && list.some(entry => entry?.bundleUrl === target)
  );
}

function buildPerSourceLocalRelease(entry) {
  const id = String(entry?.id || '').trim();
  const url = String(entry?.bundleUrl || '').trim();
  const format = String(entry?.format || '').toLowerCase() === 'reseam' || url.toLowerCase().endsWith('.reseam')
    ? 'reseam'
    : 'morphe';
  const fileName = String(entry?.fileName || (format === 'reseam' ? 'patches.reseam' : 'patches.mpp')).trim();
  const size = Number(entry?.size || 0) || 0;
  const sha256 = String(entry?.sha256 || '').trim();
  const publicKey = String(entry?.publicKey || '').trim();
  const tag = String(entry?.tag || `local:${id}`).trim();
  const displayName = String(entry?.name || fileName).trim();
  return {
    tag_name: tag,
    name: displayName,
    prerelease: false,
    draft: false,
    isLocalBundle: true,
    localBundleId: id,
    localBundleFileName: fileName,
    localBundleFormat: format,
    localBundleSha256: sha256,
    localBundleInspected: entry?.inspected !== false,
    localBundlePatchCount: Number(entry?.patchCount || 0) || 0,
    bundleVersion: String(entry?.bundleVersion || '').trim(),
    reseamPublicKey: publicKey,
    published_at: entry?.importedAt || new Date().toISOString(),
    assets: url ? [{ name: fileName, browser_download_url: url, size }] : [],
    capabilities: {
      nativeMpp: {
        available: Boolean(url),
        url,
        sha256,
        size,
        publicKey
      }
    }
  };
}

function mergeLocalReleasesForSource(sourceId, releases) {
  const remote = Array.isArray(releases) ? releases.filter(rel => rel && !rel.isLocalBundle) : [];
  const locals = getLocalBundlesForSource(sourceId).map(buildPerSourceLocalRelease);
  const seen = new Set(locals.map(rel => rel.tag_name));
  return [...locals, ...remote.filter(rel => !seen.has(rel.tag_name))];
}

function attachLocalBundleToSource(sourceId, info) {
  if (!sourceId || !info?.bundleUrl) return null;
  const source = (STATE.sources || []).find(s => s.id === sourceId);
  if (!source) return null;
  const id = String(info.id || Date.now().toString(36)).replace(/[^a-z0-9_-]/gi, '').toLowerCase().slice(0, 64);
  if (!id) return null;
  const format = String(info.format || '').toLowerCase() === 'reseam' || String(info.bundleUrl).toLowerCase().endsWith('.reseam')
    ? 'reseam'
    : 'morphe';
  const fileName = String(info.fileName || (format === 'reseam' ? 'patches.reseam' : 'patches.mpp')).trim();
  const displayName = String(info.name || fileName.replace(/\.(mpp|reseam)$/i, '') || 'Local bundle').trim().slice(0, 48);
  const patches = Array.isArray(info.patches) ? info.patches : [];
  const inspected = Boolean(info.inspected) && patches.length > 0;
  const entry = {
    id,
    tag: `local:${id}`,
    bundleUrl: String(info.bundleUrl).trim(),
    format,
    name: displayName,
    fileName,
    size: Number(info.size || 0) || 0,
    sha256: String(info.sha256 || '').trim(),
    publicKey: String(info.publicKey || '').trim(),
    bundleVersion: String(info.bundleVersion || '').trim(),
    importedAt: new Date().toISOString(),
    inspected,
    patchCount: patches.length
  };

  const map = loadSourceLocalBundlesMap();
  const list = Array.isArray(map[sourceId]) ? map[sourceId].filter(item => item && item.id !== id && item.bundleUrl !== entry.bundleUrl) : [];
  list.unshift(entry);
  map[sourceId] = list;
  saveSourceLocalBundlesMap(map);

  STATE.sourceReleases[sourceId] = mergeLocalReleasesForSource(sourceId, STATE.sourceReleases[sourceId] || []);
  if (STATE.currentSource === sourceId) {
    STATE.patchReleases = STATE.sourceReleases[sourceId];
  }

  if (inspected) {
    const normalized = typeof normalizeManifestPatch === 'function'
      ? patches.filter(p => p && p.hidden !== true).map(normalizeManifestPatch)
      : patches.filter(p => p && p.hidden !== true);
    const cacheKey = `local:${entry.bundleUrl}`;
    const storageKey = `${sourceId}::${cacheKey}`;
    if (typeof readPersistedManifestCache === 'function' && typeof writePersistedManifestCache === 'function') {
      const mc = readPersistedManifestCache();
      mc[storageKey] = {
        sourceId,
        cacheKey,
        sourceTag: entry.tag,
        dataOrigin: 'local-bundle',
        reseamPublicKey: entry.publicKey || '',
        fetchedAt: Date.now(),
        patches: normalized
      };
      writePersistedManifestCache(mc);
    }
    if (STATE.currentSource === sourceId && STATE.patchTag === entry.tag) {
      STATE.sourceManifestCache[sourceId] = normalized;
      STATE.sourceManifestCacheKey[sourceId] = cacheKey;
      STATE.sourceManifestStatus[sourceId] = {
        status: 'ready',
        packageNames: typeof extractSupportedApps === 'function'
          ? new Set(extractSupportedApps(normalized).map(app => app.packageName))
          : new Set(),
        loading: false,
        sourceTag: entry.tag,
        dataOrigin: 'local-bundle'
      };
    }
  }
  return entry;
}

function removeLocalBundleFromSource(sourceId, bundleId) {
  if (!sourceId || !bundleId) return null;
  const map = loadSourceLocalBundlesMap();
  const list = Array.isArray(map[sourceId]) ? map[sourceId] : [];
  const removed = list.find(item => item && (item.id === bundleId || item.tag === bundleId)) || null;
  if (!removed) return null;
  const remaining = list.filter(item => item && item.id !== removed.id);
  if (remaining.length > 0) map[sourceId] = remaining;
  else delete map[sourceId];
  saveSourceLocalBundlesMap(map);

  const existing = Array.isArray(STATE.sourceReleases[sourceId]) ? STATE.sourceReleases[sourceId] : [];
  STATE.sourceReleases[sourceId] = existing.filter(rel => rel && rel.tag_name !== removed.tag && rel.localBundleId !== removed.id);
  if (STATE.currentSource === sourceId) {
    STATE.patchReleases = STATE.sourceReleases[sourceId];
    if (STATE.patchTag === removed.tag) {
      STATE.patchTag = '';
      STATE.selectedRelease = null;
      STATE.patches = [];
      STATE.allManifestPatches = [];
      STATE.selectedPatches.clear();
    }
  }
  const cacheKey = `local:${removed.bundleUrl}`;
  if (STATE.sourceManifestCacheKey[sourceId] === cacheKey) {
    delete STATE.sourceManifestCache[sourceId];
    delete STATE.sourceManifestCacheKey[sourceId];
  }
  if (typeof readPersistedManifestCache === 'function' && typeof writePersistedManifestCache === 'function') {
    const mc = readPersistedManifestCache();
    delete mc[`${sourceId}::${cacheKey}`];
    writePersistedManifestCache(mc);
  }
  return removed;
}

function buildLocalBundleRelease(source) {
  const url = String(source?.bundleUrl || '').trim();
  const fileName = String(source?.fileName || (source?.bundleFormat === 'reseam' ? 'patches.reseam' : 'patches.mpp'));
  const size = Number(source?.bundleSize || 0) || 0;
  const sha256 = String(source?.sha256 || '').trim();
  const publicKey = String(source?.reseamPublicKey || '').trim();
  return {
    tag_name: 'local',
    name: source?.name ? `${source.name} (local)` : 'Local bundle',
    prerelease: false,
    draft: false,
    isLocalBundle: true,
    localBundleSha256: sha256,
    localBundleFileName: fileName,
    localBundleFormat: source?.bundleFormat || (url.toLowerCase().endsWith('.reseam') ? 'reseam' : 'morphe'),
    bundleVersion: String(source?.bundleVersion || '').trim(),
    reseamPublicKey: publicKey,
    published_at: source?.importedAt || new Date().toISOString(),
    assets: url ? [{ name: fileName, browser_download_url: url, size }] : [],
    capabilities: {
      nativeMpp: {
        available: Boolean(url),
        url,
        sha256,
        size,
        publicKey
      }
    }
  };
}

function addLocalBundleSource(info) {
  if (!info?.bundleUrl) return null;
  const id = `local_${String(info.id || Date.now().toString(36)).replace(/[^a-z0-9_-]/gi, '').toLowerCase()}`.slice(0, 48);
  const name = String(info.name || info.fileName || 'Local Bundle').trim().slice(0, 48);
  const format = String(info.format || '').toLowerCase() === 'reseam' ? 'reseam' : 'morphe';
  const fileName = String(info.fileName || (format === 'reseam' ? 'patches.reseam' : 'patches.mpp')).trim();
  const size = Number(info.size || 0) || 0;
  const sha256 = String(info.sha256 || '').trim();
  const publicKey = String(info.publicKey || '').trim();
  const bundleVersion = String(info.bundleVersion || '').trim();
  const importedAt = new Date().toISOString();

  const newSource = {
    id,
    name,
    repository: '',
    manifestUrl: '',
    isLocalBundle: true,
    bundleUrl: String(info.bundleUrl).trim(),
    bundleFormat: format,
    bundleSize: size,
    sha256,
    reseamPublicKey: publicKey,
    bundleVersion,
    fileName,
    importedAt,
    bundleAssetPattern: format === 'reseam' ? '*.reseam' : '*.mpp',
    bundleStatus: 'ready',
    defaultReleaseType: 'local',
    isDefault: false,
    isPreinstalled: false,
    badge: 'Local',
    avatarText: name.charAt(0).toUpperCase() || 'L',
    avatarColor: '#10B981',
    avatarGradient: 'linear-gradient(135deg, #10B981 0%, #047857 100%)',
    description: `Local file: ${fileName}`
  };

  const existingIdx = STATE.sources.findIndex(s => s.id === id);
  if (existingIdx !== -1) {
    STATE.sources[existingIdx] = newSource;
  } else {
    STATE.sources.push(newSource);
  }
  const rel = buildLocalBundleRelease(newSource);
  STATE.sourceReleases[id] = [rel];

  if (Array.isArray(info.patches) && info.patches.length > 0) {
    const normalized = typeof normalizeManifestPatch === 'function'
      ? info.patches.map(normalizeManifestPatch)
      : info.patches;
    const packageNames = typeof extractSupportedApps === 'function'
      ? new Set(extractSupportedApps(normalized).map(app => app.packageName))
      : new Set();
    const cacheKey = `local:${newSource.bundleUrl}`;
    STATE.sourceManifestCache[id] = normalized;
    STATE.sourceManifestCacheKey[id] = cacheKey;
    STATE.sourceManifestStatus[id] = {
      status: 'ready',
      packageNames,
      loading: false,
      sourceTag: 'local',
      dataOrigin: 'local-bundle'
    };
    if (typeof readPersistedManifestCache === 'function' && typeof writePersistedManifestCache === 'function') {
      const mc = readPersistedManifestCache();
      mc[`${id}::${cacheKey}`] = {
        sourceId: id,
        cacheKey,
        sourceTag: 'local',
        dataOrigin: 'local-bundle',
        reseamPublicKey: publicKey,
        fetchedAt: Date.now(),
        patches: normalized
      };
      writePersistedManifestCache(mc);
    }
  } else {
    delete STATE.sourceManifestCache[id];
    delete STATE.sourceManifestCacheKey[id];
    STATE.sourceManifestStatus[id] = {
      status: 'unverified',
      packageNames: new Set(),
      loading: false,
      error: info.message || 'Patch metadata not inspected yet.'
    };
  }

  savePersistedSources(STATE.sources);
  STATE.availableApps = getAllSupportedApps();
  return newSource;
}

let pendingOrphanedLocalBundleUrls = [];

function drainOrphanedLocalBundleUrls() {
  const out = Array.from(new Set(pendingOrphanedLocalBundleUrls.filter(u => u && !isLocalBundleUrlReferenced(u))));
  pendingOrphanedLocalBundleUrls = [];
  return out;
}

function deleteCustomSource(sourceId) {
  const idx = STATE.sources.findIndex(s => s.id === sourceId);
  if (idx === -1) return false;
  const target = STATE.sources[idx];
  const candidateUrls = [];
  if (target?.isLocalBundle && target.bundleUrl) candidateUrls.push(target.bundleUrl);
  const lbMapBefore = loadSourceLocalBundlesMap();
  if (Array.isArray(lbMapBefore[sourceId])) {
    lbMapBefore[sourceId].forEach(item => { if (item?.bundleUrl) candidateUrls.push(item.bundleUrl); });
  }

  STATE.sources.splice(idx, 1);
  delete STATE.sourceManifestCache[sourceId];
  delete STATE.sourceManifestCacheKey[sourceId];
  delete STATE.sourceManifestLoadToken[sourceId];
  delete STATE.sourceManifestStatus[sourceId];
  delete STATE.sourceReleases[sourceId];
  if (STATE.sources.length === 0) {
    STATE.sources = JSON.parse(JSON.stringify(DEFAULT_SOURCES));
  }
  savePersistedSources(STATE.sources);

  if (STATE.currentSource === sourceId) {
    STATE.currentSource = null;
    STATE.patchTag = '';
    RVX_STORAGE.local.removeItem('rvx_active_source');
  }
  const lbMap = loadSourceLocalBundlesMap();
  if (Object.prototype.hasOwnProperty.call(lbMap, sourceId)) {
    delete lbMap[sourceId];
    saveSourceLocalBundlesMap(lbMap);
  }
  candidateUrls.forEach(url => {
    if (!isLocalBundleUrlReferenced(url)) pendingOrphanedLocalBundleUrls.push(url);
  });
  STATE.availableApps = getAllSupportedApps();
  return true;
}

function resetSourcesToDefault() {
  const candidateUrls = [];
  (STATE.sources || []).forEach(src => {
    if (src?.isLocalBundle && src.bundleUrl) candidateUrls.push(src.bundleUrl);
  });
  Object.values(loadSourceLocalBundlesMap()).forEach(list => {
    if (Array.isArray(list)) list.forEach(item => { if (item?.bundleUrl) candidateUrls.push(item.bundleUrl); });
  });
  const installed = STATE.sources.filter(source => source.isPreinstalled || source.isDefault);
  const restored = installed.length ? installed : JSON.parse(JSON.stringify(DEFAULT_SOURCES));
  const restoredIds = new Set(restored.map(source => source.id));
  [STATE.sourceManifestCache, STATE.sourceManifestCacheKey, STATE.sourceManifestLoadToken,
    STATE.sourceManifestStatus, STATE.sourceReleases].forEach(cache => {
    Object.keys(cache || {}).forEach(id => {
      if (!restoredIds.has(id)) delete cache[id];
    });
  });
  saveSourceLocalBundlesMap({});
  STATE.sources = restored;
  savePersistedSources(STATE.sources);
  candidateUrls.forEach(url => {
    if (!isLocalBundleUrlReferenced(url)) pendingOrphanedLocalBundleUrls.push(url);
  });
  STATE.channelLoadToken += 1;
  STATE.channelLoading = false;
  STATE.currentSource = null;
  STATE.patchTag = '';
  STATE.selectedRelease = null;
  STATE.patchReleases = [];
  STATE.allManifestPatches = [];
  STATE.patches = [];
  STATE.availableVersions = [];
  STATE.sourceVersions = [];
  STATE.recommendedVersion = '';
  STATE.currentVersion = '';
  STATE.preReleasePatches = false;
  STATE.targetMode = null;
  STATE.showAllVersions = false;
  STATE.selectedPatches.clear();
  STATE.selectedOptions = {};
  STATE.selectedOptionsByPatch = {};
  STATE.activePreset = '';
  if (typeof resetOtherVersionCatalog === 'function') resetOtherVersionCatalog();
  STATE.availableApps = getAllSupportedApps();
  RVX_STORAGE.local.removeItem('rvx_active_source');
}

function loadAppConfigs() {
  try {
    const raw = RVX_STORAGE.local.getItem('rvx_app_configs');
    if (raw) return JSON.parse(raw);
  } catch (_) {}
  return {};
}

function saveAppConfig(pkgId, config) {
  if (!pkgId) return;
  STATE.appConfigs[pkgId] = {
    ...config,
    configuredAt: new Date().toISOString()
  };
  try {
    RVX_STORAGE.local.setItem('rvx_app_configs', JSON.stringify(STATE.appConfigs));
  } catch (_) {}
}

function getAppConfig(pkgId) {
  if (!pkgId) return null;
  return STATE.appConfigs[pkgId] || null;
}

function isAppConfigured(pkgId) {
  if (!pkgId) return false;
  return !!(STATE.appConfigs && STATE.appConfigs[pkgId]);
}

function resetAllAppConfigs() {
  STATE.appConfigs = {};
  RVX_STORAGE.local.removeItem('rvx_app_configs');
  RVX_STORAGE.local.removeItem('rvx_setup_completed');
  STATE.setupCompleted = false;
}

function resetBrowserPatchState() {
  STATE.selectedApkFile = null;
  STATE.browserDownloadPlan = null;
  STATE.pendingDownloadPlan = null;
  STATE.browserPatchAbortController?.abort();
  STATE.browserPatchAbortController = null;
  const input = document.getElementById('inputBrowserApk');
  if (input) input.value = '';
  const panel = document.getElementById('browserApkInputPanel');
  panel?.classList.remove('is-ready');
  const status = document.getElementById('browserApkInputStatus');
  if (status) status.textContent = 'Select an APK whose version matches the configuration.';
}

// Initialize loaded app configs
STATE.appConfigs = loadAppConfigs();


