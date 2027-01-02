import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { webcrypto } from 'node:crypto';
import { TextDecoder, TextEncoder } from 'node:util';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const context = vm.createContext({});
vm.runInContext(`${read('web/js/ui-model.js')}\nglobalThis.model = RVX_UI;`, context);
const model = context.model;
const patches = [
  { name: 'Hide ads', use: true },
  { name: 'Remove background playback restrictions', use: true },
  { name: 'SponsorBlock', use: true },
  { name: 'Settings for YouTube', use: true },
  { name: 'GmsCore support', use: true },
  { name: 'Spoof signature', use: true },
  { name: 'Enable debug logging', use: false },
  { name: 'Override certificate pinning', use: false }
];
const names = set => [...set].sort();

function engineState(saved = {}) {
  const sandbox = vm.createContext({ window: {}, RVX_STORAGE: { local: { getItem: key => key === 'rvx_morphe_engine_config' ? JSON.stringify(saved) : null } } });
  vm.runInContext(`${read('web/js/state.js')}\nglobalThis.engine = STATE.morpheEngineOptions;`, sandbox);
  return sandbox.engine;
}

test('fresh and legacy configurations stop on patch failure and enforce version compatibility', () => {
  for (const saved of [{}, { continueOnError: true, force: true }]) {
    const engine = engineState(saved);
    assert.equal(engine.continueOnError, false);
    assert.equal(engine.force, false);
  }
});

test('an explicit opt-in under the new execution policy is preserved', () => {
  const engine = engineState({ executionPolicyVersion: 2, continueOnError: true, force: false });
  assert.equal(engine.continueOnError, true);
  assert.equal(engine.force, false);
});

test('recommendation reads use metadata and excludes root-incompatible patches', () => {
  const result = model.preset(patches, 'balanced', 'root');
  assert.deepEqual(names(result), ['Hide ads', 'Remove background playback restrictions', 'Settings for YouTube', 'SponsorBlock'].sort());
});
test('recommendation has an intentional fallback when defaults are absent', () => {
  const result = model.preset(patches.map(({ name }) => ({ name })), 'balanced', 'root');
  assert.ok(result.has('Hide ads'));
  assert.ok(result.has('SponsorBlock'));
  assert.ok(result.has('Settings for YouTube'));
  assert.ok(!result.has('Enable debug logging'));
});
test('minimal preset retains integration requirements and non-root GmsCore', () => {
  const result = model.preset(patches, 'minimal', 'non-root');
  assert.ok(result.has('Settings for YouTube'));
  assert.ok(result.has('GmsCore support'));
  assert.ok(!result.has('SponsorBlock'));
});
test('unrecognized applications do not receive an arbitrary recommendation', () => {
  assert.equal(model.preset([{ name: 'Unrelated feature' }], 'balanced', 'root').size, 0);
});
test('choosing Root cannot verify device root access', () => {
  const report = model.diagnostics(null, { mode: 'root' });
  assert.equal(report.rows.root.state, 'unknown');
  assert.equal(report.state, 'unknown');
});
test('an incomplete response cannot declare the system ready', () => {
  const report = model.diagnostics({ cli_ready: true }, { mode: 'root' });
  assert.equal(report.state, 'unknown');
  assert.equal(report.rows.storage.state, 'unknown');
});
test('missing CLI and insufficient storage remain actionable', () => {
  const report = model.diagnostics({ jre_ready: true, cli_ready: false, root_available: true, storage_available_bytes: 800 }, { mode: 'root' });
  assert.equal(report.state, 'attention');
  assert.equal(report.rows.engine.state, 'attention');
  assert.equal(report.rows.storage.state, 'attention');
});
test('readiness requires verified dependencies for the selected mode', () => {
  const data = { jre_ready: true, cli_ready: true, root_available: false, storage_available_bytes: 3 * 1024 ** 3, microg_installed: true };
  assert.equal(model.diagnostics(data, { mode: 'non-root', packageName: 'com.google.android.youtube' }).state, 'ready');
  assert.equal(model.diagnostics(data, { mode: 'root' }).state, 'attention');
  assert.equal(model.diagnostics(data, { mode: 'non-root', packageName: 'com.spotify.music' }).rows.microg.text, 'Not required');
});

const state = () => ({ currentApp: { packageName: 'com.google.android.youtube' }, currentSource: 'anddea', patchTag: 'v1', currentVersion: '21.1', targetMode: 'root', selectedPatches: new Set(['Hide ads', 'SponsorBlock']), selectedOptions: { theme: 'dark' }, morpheEngineOptions: { bytecodeMode: 'STRIP_FAST' } });
test('configuration identity is stable across key and patch ordering', () => {
  const a = state();
  const b = state();
  b.selectedPatches = new Set([...a.selectedPatches].reverse());
  assert.equal(model.buildKey(a), model.buildKey(b));
});
test('results are unavailable before success, without a file, or after an edit', () => {
  const current = state();
  const key = model.buildKey(current);
  assert.equal(model.ownsResult({ status: 'running', key, path: '/result.apk' }, key), false);
  assert.equal(model.ownsResult({ status: 'succeeded', key }, key), false);
  const session = { status: 'succeeded', key, path: '/result.apk' };
  assert.equal(model.ownsResult(session, key), true);
  current.patchTag = 'v2';
  assert.equal(model.ownsResult(session, model.buildKey(current)), false);
  current.patchTag = 'v1';
  current.selectedOptions.theme = 'light';
  assert.equal(model.ownsResult(session, model.buildKey(current)), false);
});
test('browser results can be saved only for the input APK that produced them', () => {
  const current = state();
  current.selectedApkFile = { name: 'input.apk', size: 100, lastModified: 1 };
  const session = { status: 'succeeded', key: model.buildKey(current), blob: { size: 200 } };
  assert.equal(model.ownsResult(session, model.buildKey(current)), true);
  current.selectedApkFile.lastModified = 2;
  assert.equal(model.ownsResult(session, model.buildKey(current)), false);
});
test('build lifecycle rejects duplicate starts and completion without an output', () => {
  const current = { ...state(), logHistory: [], buildSession: { status: 'idle' } };
  const runtime = vm.createContext({ STATE: current, document: { getElementById: () => null }, window: {}, setText() {} });
  vm.runInContext(`${read('web/js/ui-model.js')}\n${read('web/js/ui-workflow.js')}`, runtime);
  assert.equal(vm.runInContext('beginBuildSession()', runtime), true);
  assert.equal(vm.runInContext('beginBuildSession()', runtime), false);
  vm.runInContext('finishBuildSession()', runtime);
  assert.equal(current.buildSession.status, 'failed');
  assert.equal(vm.runInContext('hasCurrentBuildResult()', runtime), false);
  vm.runInContext("beginBuildSession(); finishBuildSession({path:'/verified.apk'})", runtime);
  assert.equal(current.buildSession.status, 'succeeded');
  assert.equal(vm.runInContext('hasCurrentBuildResult()', runtime), true);
  current.currentVersion = '22.0';
  assert.equal(vm.runInContext('hasCurrentBuildResult()', runtime), false);
});
test('a failed browser manifest blocks build while leaving configuration work available', () => {
  const current = { ...state(), sources: [], daemonOnline: false, portableEngineManifest: null, buildSession: { status: 'idle' } };
  const runtime = vm.createContext({ STATE: current });
  vm.runInContext(read('web/js/ui-workflow.js'), runtime);
  assert.equal(vm.runInContext('getBuildAvailability().ready', runtime), false);
  current.engineMode = 'local';
  current.daemonOnline = true;
  assert.equal(vm.runInContext('getBuildAvailability().ready', runtime), true);
  current.daemonStatus = { is_patching: true };
  assert.equal(vm.runInContext('getBuildAvailability().ready', runtime), false);
});
test('single HTML inlines formatted HTML script and stylesheet tags', () => {
  const single = read('web/rvx-local.html');
  assert.doesNotMatch(single, /<script\b[^>]*\bsrc=/i);
  assert.doesNotMatch(single, /<link\b[^>]*\brel=["']stylesheet/i);
  assert.match(single, /data:image\/png;base64,/);
  assert.doesNotMatch(single, /assets\/branding\/rvext-patcher-icon-192\.png/);
  assert.match(single, /const RVX_UI =/);
  assert.match(single, /function initWorkflowUI\(/);
});
test('patch source picker stages selection and exposes release filters plus the add-source flow', () => {
  const html = read('web/index.html');
  const sources = read('web/js/ui-wizard-sources.js');
  const styles = read('web/css/material3.css');
  const wizard = read('web/js/ui-wizard.js');
  assert.match(html, /data-release-filter="stable"/);
  assert.match(html, /data-release-filter="dev"/);
  assert.match(html, /id="btnConfirmWizardSource"/);
  assert.match(html, /id="wizardSourceSort"[\s\S]*?<option value="latest">Latest<\/option>/);
  assert.match(html, /id="wizAddSourceDrawer"[\s\S]*?id="wizardAddSourceStatus"/);
  assert.match(html, /wizard-full-page-overlay[\s\S]*?id="modalWizardSourcePicker"/);
  assert.match(html, /wizard-release-page-overlay[\s\S]*?id="modalPatchTagPicker"/);
  assert.match(html, /wizard-patch-selection-pane[\s\S]*?id="wizardStep2"/);
  assert.match(html, /id="btnConfirmPatchTag"/);
  assert.match(wizard, /case 2:[\s\S]*?btnOpenWizardSourcePicker[\s\S]*?\.click\(\)/);
  assert.match(wizard, /function mountWizardPatchSelectionPages\([\s\S]*?host\.appendChild\(page\)/);
  assert.match(wizard, /page\.classList\.remove\('modal-overlay',[\s\S]*?'wizard-release-page-overlay'\)/);
  assert.match(html, /id="btnBackTagPicker"/);
  assert.match(html, /id="btnBackWizardSourceFooter"/);
  assert.match(html, /wizardSourceConfirmRow[\s\S]*?btnBackWizardSourceFooter[\s\S]*?btnConfirmWizardSource/);
  assert.match(html, /wizard-source-header-actions[\s\S]*?id="btnWizToggleAddSource"[\s\S]*?id="btnWizResetSources"/);
  assert.match(html, /wizard-picker-body[\s\S]*?id="wizardSourceSearchAnchor"[\s\S]*?id="wizardSourcesGrid"/);
  assert.match(html, /id="btnWizardSourcesBackToTop"/);
  assert.match(html, /id="btnWizardReleasesBackToTop"/);
  assert.doesNotMatch(html, /wizardSourceConfirmRow[\s\S]*?btnWizToggleAddSource/);
  assert.match(html, /class="wizard-pane-title sr-only"[^>]*>Select app/);
  assert.doesNotMatch(html, /Search for the app you want to patch/);
  assert.match(html, /Source · YouTube/);
  assert.doesNotMatch(html, /id="btnBackWizardSource"/);
  assert.doesNotMatch(html, /id="btnCloseWizardSourcePicker"|id="btnCloseTagPicker"/);
  assert.match(html, /Continue to releases/);
  assert.doesNotMatch(html, /Next: release channel|Select the source you want to use\./);
  assert.match(sources, /wizardSourcePendingSelection = sourceId/);
  assert.match(sources, /const returnToSource = \(\) =>/);
  assert.match(sources, /Source selected/);
  assert.match(sources, /confirmSelection\.onclick = async/);
  assert.match(sources, /requestAnimationFrame\(\(\) => openPatchTagPickerModal\(\)\)/);
  assert.match(sources, /tagPickerPendingTag = tagName/);
  assert.match(sources, /btnConfirmTag\.onclick = async/);
  assert.match(sources, /goToWizardStep\(3\)/);
  assert.match(sources, /wizardSourcePickerPreserveNextOpen = true/);
  assert.match(sources, /step: 'sources'/);
  assert.match(sources, /step: 'releases'/);
  assert.doesNotMatch(sources, /choose\.addEventListener\('click',[\s\S]{0,220}modalWizardSourcePicker/);
  assert.match(styles, /\.wizard-picker-card\.is-adding-source/);
  assert.match(styles, /overflow-y: auto !important/);
  assert.match(styles, /wizard-source-confirm-row \{ display: grid; grid-template-columns: auto minmax\(0, 1fr\);/);
  assert.match(styles, /wizard-source-confirm-row \.wizard-source-confirm-button \{ width: 100%/);
  assert.match(styles, /\.wizard-source-header-actions/);
  assert.match(styles, /\.wizard-nav-dock:not\(\.wizard-nav-dock-review\) \{ display: flex; min-height: 0; align-items: center/);
  assert.match(styles, /\.wizard-next-destination::before \{ content: "·"/);
  assert.match(styles, /\.wizard-nav-dock:not\(\.wizard-nav-dock-review\) \.wizard-nav-actions \.btn-next:only-child \{ min-width: 0; min-height: 48px/);
});
test('wizard stage tabs use compact indicators and accessible full labels', () => {
  const html = read('web/index.html');
  const styles = read('web/css/material3.css');
  assert.equal((html.match(/class="wizard-step-indicator"/g) || []).length, 4);
  assert.match(html, /aria-label="Step 3: Storage"[^>]*>[\s\S]*?class="wizard-step-label">Storage/);
  assert.match(html, /class="wizard-step-check" viewBox="0 0 24 24"/);
  assert.match(styles, /button\.completed \.wizard-step-check \{ display: block; \}/);
  assert.doesNotMatch(html, /wizard-step-completed-icon/);
  assert.doesNotMatch(read('web/css/editorial-workbench.css'), /wizard-step-node\.completed::before/);
});
test('PWA precache contains every script and imported stylesheet used by the shell', () => {
  const cached = new Set([...read('web/sw.js').matchAll(/'\.\/([^']+)'/g)].map(match => match[1]));
  const referenced = new Set();
  const visit = file => {
    if (referenced.has(file)) return;
    referenced.add(file);
    if (file.endsWith('.css')) {
      for (const match of read(`web/${file}`).matchAll(/@import\s+["']([^"'?]+)/g)) {
        visit(path.posix.normalize(path.posix.join(path.posix.dirname(file), match[1])));
      }
    }
  };
  for (const match of read('web/index.html').matchAll(/<(?:script|link)\b[^>]*?(?:src|href)="([^"?]+)(?:\?[^\"]*)?"/g)) {
    if (!match[1].startsWith('data:')) visit(match[1]);
  }
  for (const file of referenced) assert.ok(cached.has(file), `${file} is missing from the offline shell`);
});

test('download consent cannot bypass storage, runtime, APK or unknown-size requirements', () => {
  const plan = { items: [{ state: 'download' }], ready: true, enoughStorage: true, unknownSizeCount: 1 };
  assert.equal(model.canStartDownload(plan), false);
  assert.equal(model.canStartDownload(plan, { acceptedUnknown: true }), true);
  for (const blocked of [{ ready: false }, { enoughStorage: false }]) {
    assert.equal(model.canStartDownload({ ...plan, ...blocked }, { acceptedUnknown: true }), false);
  }
  assert.equal(model.canStartDownload(plan, { acceptedUnknown: true, editingStorage: true }), false);
  assert.equal(model.canStartDownload(plan, { acceptedUnknown: true, browser: true }), false);
  assert.equal(model.canStartDownload(plan, { acceptedUnknown: true, browser: true, hasApk: true }), true);
  assert.equal(model.canStartDownload(null, { acceptedUnknown: true }), false);
  assert.equal(model.canStartDownload({}, { acceptedUnknown: true }), false);
});

function storageContext() {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, { disabled: false, textContent: '', innerHTML: '', setAttribute() {}, addEventListener() {}, focus() {}, classList: { add() {}, remove() {}, contains() { return false; } } });
    return elements.get(id);
  };
  const pending = [];
  const sandbox = vm.createContext({
    STATE: { storageBrowseKind: 'storage', daemonUrl: 'http://fixture', storageBrowseParent: '/sdcard' },
    document: { getElementById: element },
    AbortController, URLSearchParams, requestAnimationFrame: fn => fn(),
    daemonAuthHeaders: () => ({}), escapeHtml: s => String(s),
    fetch: () => new Promise(resolve => pending.push(resolve)), rendered: []
  });
  vm.runInContext(read('web/js/ui-storage-consent.js') + '\nrenderStorageBrowser = data => rendered.push(data.current);', sandbox);
  return { sandbox, pending, element };
}

test('a slower folder request cannot overwrite the latest navigation', async () => {
  const { sandbox, pending } = storageContext();
  const first = sandbox.fetchStorageDirectory('/sdcard/old');
  const second = sandbox.fetchStorageDirectory('/sdcard/new');
  pending[1]({ ok: true, json: async () => ({ current: '/sdcard/new' }) });
  await second;
  pending[0]({ ok: true, json: async () => ({ current: '/sdcard/old' }) });
  await first;
  assert.deepEqual([...sandbox.rendered], ['/sdcard/new']);
});

test('closing the folder picker discards pending responses', async () => {
  const { sandbox, pending } = storageContext();
  const request = sandbox.fetchStorageDirectory('/sdcard/old');
  sandbox.closeStorageBrowser();
  pending[0]({ ok: true, json: async () => ({ current: '/sdcard/old' }) });
  await request;
  assert.equal(sandbox.rendered.length, 0);
});

test('a denied folder remains an explicit error instead of silently navigating elsewhere', async () => {
  const { sandbox, pending, element } = storageContext();
  const request = sandbox.fetchStorageDirectory('/sdcard/denied');
  pending[0]({ ok: false, status: 403, json: async () => ({ error: 'Access denied' }) });
  await request;
  assert.match(element('storageBrowserList').innerHTML, /Access denied/);
  assert.equal(element('storageBrowserCurrent').textContent, '/sdcard/denied');
  assert.equal(element('btnUseStorageFolder').disabled, true);
  assert.equal(pending.length, 1);
});

test('storage changes invalidate the configuration identity and its old result', () => {
  const current = state();
  current.wizardStorageDraft = { workspace: { type: 'path', path: '/storage/emulated/0/Rvext/Workspace' }, output: { type: 'path', path: '/storage/emulated/0/Rvext/Output' } };
  const key = model.buildKey(current);
  const result = { status: 'succeeded', key, path: '/result.apk' };
  current.wizardStorageDraft.output.path = '/storage/emulated/0/My Output';
  assert.equal(model.ownsResult(result, model.buildKey(current)), false);
});

function reviewContext() {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, { textContent: '', innerHTML: '', checked: false, disabled: false, value: '', classList: { add() {}, remove() {}, toggle() {} } });
    return elements.get(id);
  };
  const requests = [];
  const current = { ...state(), wizardStep: 8, engineMode: 'local', wizardStorageValidated: true, sources: [{ id: 'anddea' }], wizardStorageDraft: { workspace: { type: 'path', path: '/Workspace' }, output: { type: 'path', path: '/Output' } }, pendingDownloadPlan: null };
  const context = vm.createContext({
    STATE: current, RVX_UI: model, window: {}, document: { getElementById: element, querySelectorAll: () => [] },
    RVX_STORAGE: { local: { setItem() {} } },
    setText: (id, text) => { element(id).textContent = text; }, escapeHtml: value => String(value),
    getBuildAvailability: () => ({ ready: true }), getMorpheEngineSummaryText: () => 'Persistent',
    updateWizardBuildValidation: () => true, updateWizardNavigationState: () => {}, daemonAuthHeaders: () => ({}),
    createLocalPatchPayload: () => ({ download_plan_id: current.pendingDownloadPlan?.planId || null }),
    savedConfigurations: 0, persistWizardConfiguration: () => { context.savedConfigurations++; return true; },
    fetch: url => new Promise(resolve => requests.push({ url, resolve })),
    started: [], triggerLocalPatch: payload => context.started.push(payload),
    renderDownloadPlanItem: () => '', formatDownloadBytes: value => String(value), console
  });
  vm.runInContext(read('web/js/ui-wizard-flow.js'), context);
  return { context, requests, element };
}

test('review checks metadata only and binds the accepted plan to the final build', async () => {
  const { context, requests, element } = reviewContext();
  const pending = context.prepareWizardReview();
  assert.equal(requests.length, 1);
  assert.match(requests[0].url, /\/downloads\/plan$/);
  assert.equal(context.started.length, 0);
  requests[0].resolve({ ok: true, json: async () => ({ planId: 'review-1', expiresAt: Math.floor(Date.now() / 1000) + 600, items: [{ label: 'APK', state: 'required' }], unknownSizeCount: 1 }) });
  await pending;
  assert.equal(context.isWizardReviewReady(), false);
  context.startReviewedBuild();
  assert.equal(context.started.length, 0);
  element('checkUnknownSizeConsent').checked = true;
  assert.equal(context.isWizardReviewReady(), true);
  context.startReviewedBuild();
  assert.equal(context.started.length, 1);
  assert.equal(context.started[0].download_plan_id, 'review-1');
  assert.equal(context.savedConfigurations, 1);
});

test('changing folders while review is in flight discards the obsolete plan', async () => {
  const { context, requests } = reviewContext();
  const pending = context.prepareWizardReview();
  context.setWizardStorageFolder('output', { type: 'path', path: '/New Output' });
  requests[0].resolve({ ok: true, json: async () => ({ planId: 'old', items: [{ label: 'APK' }] }) });
  await pending;
  assert.equal(context.STATE.pendingDownloadPlan, null);
  assert.equal(context.STATE.wizardStorageValidated, false);
  assert.equal(context.isWizardReviewReady(), false);
});

test('an expired review cannot start a build', async () => {
  const { context, requests } = reviewContext();
  const pending = context.prepareWizardReview();
  requests[0].resolve({ ok: true, json: async () => ({ planId: 'expired', expiresAt: 1, items: [{ label: 'APK' }] }) });
  await pending;
  context.startReviewedBuild();
  assert.equal(context.started.length, 0);
});

test('configuration-only review lists requirements without downloading resources', async () => {
  const { context, requests, element } = reviewContext();
  context.getBuildAvailability = () => ({ ready: false });
  context.getSourceDisplayName = () => 'Anddea';
  await context.prepareWizardReview();
  assert.equal(requests.length, 0);
  assert.equal(context.STATE.pendingDownloadPlan, null);
  assert.equal(context.isWizardReviewReady(), false);
  assert.match(element('downloadPlanTotal').textContent, /no downloads started yet/);
  context.startReviewedBuild();
  assert.equal(context.started.length, 0);
});

test('a missing stock APK is diagnosed as an input dependency, never as a dev release failure', () => {
  const diagnosis = model.failureDiagnosis('Patching failed with error: Stock APK untuk com.google.android.youtube (v21.13.164) tidak ditemukan.');
  assert.equal(diagnosis.category, 'dependency');
  assert.equal(diagnosis.dependency, 'apk');
  assert.equal(diagnosis.title, 'Stock APK not ready');
  assert.doesNotMatch(diagnosis.explanation, /beta|dev|smali/);
});

test('structured dependency failures preserve their precise code and message', () => {
  const event = { dependency: 'java', code: 'java_unavailable', message: 'Java 17 terdeteksi; diperlukan Java 21' };
  const diagnosis = model.failureDiagnosis('DEPENDENCY_ERROR|' + JSON.stringify(event));
  assert.equal(diagnosis.code, event.code);
  assert.equal(diagnosis.message, event.message);
  assert.equal(diagnosis.dependency, 'java');
});

test('unknown failures do not invent a patch compatibility explanation', () => {
  assert.equal(model.failureDiagnosis('Process exited with code 1').category, 'unknown');
  assert.equal(model.failureDiagnosis('Patch fingerprint not found').category, 'compatibility');
});

test('a present runtime is not marked ready before an execution check', () => {
  const report = model.diagnostics({ jre_ready: false, jre_present: true, cli_ready: false, cli_present: true }, { mode: 'root' });
  assert.equal(report.rows.jre.state, 'attention');
  assert.equal(report.rows.jre.text, 'Needs check');
  assert.equal(report.rows.engine.state, 'attention');
});

test('root module packaging installs the real WebUI into the manager webroot', () => {
  const moduleBuilder = read('tools/build-module.sh');
  const daemonWorkflow = read('.github/workflows/build-daemon.yml');
  assert.match(moduleBuilder, /cp -r "\$WORKDIR\/web\/." "\$MODULE_DIR\/webroot\/"/);
  assert.match(daemonWorkflow, /cp -r web\/. webroot\//);
  assert.doesNotMatch(moduleBuilder, /cp -r "\$WORKDIR\/webroot\//);
});

test('registry JSON is accepted only when its local SHA-256 sidecar matches', async () => {
  const payload = new TextEncoder().encode('{"schemaVersion":2}');
  const digest = new Uint8Array(await webcrypto.subtle.digest('SHA-256', payload));
  const expected = [...digest].map(value => value.toString(16).padStart(2, '0')).join('');
  let tamper = false;
  const sandbox = vm.createContext({
    window: { crypto: webcrypto },
    TextDecoder,
    fetch: async url => url.endsWith('.sha256')
      ? { ok: true, text: async () => `${expected}  index.json` }
      : { ok: true, arrayBuffer: async () => (tamper ? new TextEncoder().encode('{"schemaVersion":3}') : payload).buffer }
  });
  vm.runInContext(`${read('web/js/api-registry.js')}\nglobalThis.verifyRegistryDoc = fetchRegistryJsonVerified;`, sandbox);
  const result = await sandbox.verifyRegistryDoc('registry/v2/index.json?refresh=1');
  assert.equal(result.schemaVersion, 2);
  tamper = true;
  await assert.rejects(sandbox.verifyRegistryDoc('registry/v2/index.json'), /checksum does not match/i);
  await assert.rejects(sandbox.verifyRegistryDoc('https://example.invalid/registry/v2/index.json'), /bundled registry origin/i);
});

test('dual-engine Reseam manifest normalization, release matching, and diagnostics without Java', async () => {
  const sandbox = vm.createContext({
    STATE: {
      sources: [],
      sourceReleases: {},
      patchTag: 'v5.0.0-dev.1',
      selectedRelease: null
    }
  });
  vm.runInContext(`
    function fetchJsonSafe() { return null; }
    ${read('web/js/ui-model.js')}
    ${read('web/js/api-registry.js')}
    globalThis.RVX_UI = RVX_UI;
    globalThis.getManifestPatchList = getManifestPatchList;
    globalThis.sourceReleaseBundleAsset = sourceReleaseBundleAsset;
    globalThis.getReleaseEngineFormat = getReleaseEngineFormat;
    globalThis.sourceReleaseManifestUrl = sourceReleaseManifestUrl;
    globalThis.fetchManifestWithFallback = fetchManifestWithFallback;
  `, sandbox);

  const sampleReseamManifest = {
    bundle: { name: 'rvx-patches', public_key: 'b'.repeat(64) },
    releases: [{
      version: '5.0.0-dev.1',
      download_url: 'https://example.invalid/rvx-patches.reseam',
      patches: [
        {
          id: 'app.morphe.patches.youtube.ads',
          name: 'Hide Ads',
          hidden: false,
          enabled_by_default: true,
          compatibility: {
            kind: 'packages',
            packages: [{ package: 'com.google.android.youtube', versions: ['21.13.164'] }]
          },
          options: [{
            key: 'customColor',
            title: 'Color',
            option_type: 'string',
            default_value: { type: 'string', value: '#ffffff' }
          }]
        },
        {
          id: 'app.morphe.patches.youtube.internal',
          name: 'Internal Hook',
          hidden: true,
          enabled_by_default: false,
          compatibility: { kind: 'universal' },
          options: []
        }
      ]
    }]
  };

  const patches = sandbox.getManifestPatchList(sampleReseamManifest, 'v5.0.0-dev.1');
  assert.equal(patches.length, 1);
  assert.equal(patches[0].id, 'app.morphe.patches.youtube.ads');
  assert.equal(patches[0].compatiblePackages[0].packageName, 'com.google.android.youtube');
  assert.equal(patches[0].options[0].default, '#ffffff');
  assert.equal(patches._reseamBundle.publicKey, 'b'.repeat(64));

  const src = { id: 'anddea', bundleAssetPattern: '*.reseam,*.mpp' };
  const v5 = { tag_name: 'v5.0.0-dev.1', assets: [{ name: 'rvx-patches.reseam', browser_download_url: 'https://example.invalid/rvx-patches.reseam' }] };
  const v4 = { tag_name: 'v4.4.0-dev.9', assets: [{ name: 'patches-4.4.0-dev.9.mpp', browser_download_url: 'https://example.invalid/patches.mpp' }] };
  assert.equal(sandbox.sourceReleaseBundleAsset(src, v5).name, 'rvx-patches.reseam');
  assert.equal(sandbox.getReleaseEngineFormat(src, v5), 'reseam');
  assert.equal(sandbox.sourceReleaseBundleAsset(src, v4).name, 'patches-4.4.0-dev.9.mpp');
  assert.equal(sandbox.getReleaseEngineFormat(src, v4), 'morphe');

  const reseamDiag = sandbox.RVX_UI.diagnostics(
    { jre_ready: false, cli_ready: false, reseam_ready: true, storage_available_bytes: 4 * 1024 ** 3, root_available: false },
    { mode: 'non-root', packageName: 'com.google.android.apps.youtube.music', engine: 'reseam' }
  );
  assert.equal(reseamDiag.state, 'ready');
  assert.match(reseamDiag.rows.jre.text, /Not required/i);
  assert.equal(reseamDiag.rows.engine.state, 'ready');

  const releaseUrl = 'https://github.com/anddea/revanced-patches/releases/download/v5.0.0-dev.1/patches.json';
  const manifestUrl = sandbox.sourceReleaseManifestUrl(
    { id: 'anddea', repository: 'anddea/revanced-patches', bundleAssetPattern: '*.reseam,*.mpp' },
    'v5.0.0-dev.1'
  );
  // sourceReleaseManifestUrl uses STATE.sourceReleases when loaded; test fetchManifestWithFallback proxy priority
  sandbox.STATE.daemonOnline = true;
  sandbox.STATE.daemonUrl = '';
  const fetchedUrls = [];
  sandbox.fetch = async (url) => {
    fetchedUrls.push(String(url));
    if (String(url).startsWith('/api/v1/sources/manifest?url=')) {
      return { ok: true, json: async () => sampleReseamManifest };
    }
    return { ok: false };
  };
  const proxied = await sandbox.fetchManifestWithFallback(releaseUrl);
  assert.equal(proxied.bundle.public_key, 'b'.repeat(64));
  assert.match(fetchedUrls[0], /^\/api\/v1\/sources\/manifest\?url=/);
  assert.equal(typeof manifestUrl, 'string');
});

test('step 1 search toggle lives in the top header bar and eliminates compact scroll gaps', () => {
  const html = read('web/index.html');
  const styles = read('web/css/material3.css');
  const appsJs = read('web/js/ui-wizard-apps.js');
  const wizardJs = read('web/js/ui-wizard.js');

  assert.match(html, /class="wizard-top-actions"[\s\S]*?id="wizardAppSearchToggle"[\s\S]*?id="btnWizardStepRefresh"/);
  assert.doesNotMatch(html, /id="wizardStep1"[\s\S]{0,240}id="wizardAppSearchToggle"/);
  assert.match(html, /class="wizard-apps-stage"[\s\S]*?id="wizardAppsScroll"[\s\S]*?id="btnWizardAppsBackToTop"/);
  assert.match(html, /class="wizard-apps-stage"[\s\S]*?id="wizardPatchesScroll"[\s\S]*?id="btnWizardPatchesBackToTop"/);
  assert.doesNotMatch(styles, /has-compact-search/);
  assert.match(styles, /#wizardStep1 \.wizard-pane-header \{ max-width: none; margin: 0; \}/);
  assert.match(styles, /\.wizard-top-actions \.wizard-app-search-toggle/);
  assert.match(styles, /\.wizard-back-to-top-fab\.is-visible/);
  assert.match(styles, /#wizardStep5 \.patch-curation-tools[\s\S]*?flex-direction: column !important/);
  assert.match(styles, /#wizardStep5 \.patch-curation-tools[\s\S]*?position: static !important/);
  assert.match(styles, /#wizardStep5 \.patch-curation-tools::before\s*\{\s*display:\s*none\s*!important;\s*\}/);
  assert.match(html, /class="sr-only"[^>]*id="patchCurationHeading"|id="patchCurationHeading"[^>]*class="sr-only"/);
  assert.match(appsJs, /typeof isActive === 'function'/);
  assert.match(appsJs, /scheduleWizardBackToTopIdleHide/);
  assert.match(appsJs, /clearWizardBackToTopTimer/);
  assert.match(appsJs, /syncHeaderSearchToggleForStep/);
  assert.match(wizardJs, /getElementById\('wizardAppSearchToggle'\)[\s\S]*?!\[1,\s*2,\s*3,\s*5\]\.includes\(step\)[\s\S]*?\.hidden = true/);
  assert.match(appsJs, /getElementById\('btnWizardAppsBackToTop'\)/);
  assert.match(wizardJs, /getElementById\(`btnWizardStep\$\{step\}BackToTop`\)/);
  assert.match(wizardJs, /getElementById\('btnWizardPatchesBackToTop'\)/);
  [3, 4, 6, 7, 8].forEach(n => assert.match(html, new RegExp(`id="btnWizardStep${n}BackToTop"`)));
});

test('release refresh avoids unauthenticated GitHub REST rate limits, handles 429 cooldowns, and stays non-disruptive', async () => {
  const store = new Map();
  const calls = [];
  let renderedSteps = [];
  const sandbox = {
    STATE: {
      daemonOnline: true,
      daemonUrl: '',
      authToken: '',
      wizardStep: 2,
      activeScreen: 'wizard',
      channelLoading: false,
      currentSource: 'morphe',
      patchTag: 'v2.5.0',
      sources: [
        { id: 'morphe', repository: 'MorpheApp/morphe-patches', bundleAssetPattern: '*.mpp', releaseStatus: 'catalog', registryPackages: ['com.google.android.youtube'], catalogRelease: { tag_name: 'v2.5.0', published_at: '2026-12-04T00:00:00Z', assets: [{ name: 'patches.mpp', browser_download_url: 'https://example/v2.5.0.mpp' }] } }
      ],
      sourceReleases: { morphe: [{ tag_name: 'v2.4.0', published_at: '2026-12-01T00:00:00Z', assets: [{ name: 'patches.mpp', browser_download_url: 'https://example/v2.4.0.mpp' }] }] },
      sourceManifestStatus: {}
    },
    RVX_STORAGE: { local: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) } },
    rvxTimeoutSignal: () => undefined,
    fetch: async url => {
      calls.push(String(url));
      if (String(url).startsWith('/api/v1/sources/releases')) {
        return {
          ok: true,
          status: 200,
          headers: new Map([['x-rvx-release-status', 'fresh']]),
          json: async () => [{ tag_name: 'v2.6.0-dev.2', prerelease: true, published_at: '2026-12-06T00:00:00Z', assets: [{ name: 'patches.mpp', browser_download_url: 'https://example/v2.6.0-dev.2.mpp' }] }]
        };
      }
      if (String(url).startsWith('https://api.github.com/')) {
        return { ok: false, status: 429, headers: new Map([['retry-after', '90']]) };
      }
      return { ok: false, status: 404, headers: new Map() };
    },
    loadSourceManifest: async () => [],
    renderWizardAppStep: () => renderedSteps.push(1),
    renderWizardSourceStep: () => renderedSteps.push(2),
    renderWizardVersionStep: () => renderedSteps.push(3),
    getAllSupportedApps: () => [],
    extractSupportedApps: () => [],
    refreshRegistryAppMetadata: async () => false,
    CSS: { escape: s => s }
  };
  vm.createContext(sandbox);
  vm.runInContext(`
    ${read('web/js/api-registry.js')}
    ${read('web/js/api-releases.js')}
  `, sandbox);

  // Catalog seed merges newer tag without discarding older release history
  sandbox.STATE.sources[0].releaseStatus = 'ready';
  sandbox.mergeCatalogReleaseIntoHistory(sandbox.STATE.sources[0]);
  assert.equal(sandbox.STATE.sourceReleases.morphe.length, 2);
  assert.equal(sandbox.STATE.sourceReleases.morphe[0].tag_name, 'v2.5.0');

  // Unauthenticated refresh uses daemon Atom/ETag proxy first instead of api.github.com
  const releases = await sandbox.loadSourceReleaseList(sandbox.STATE.sources[0], true);
  assert.equal(releases[0].tag_name, 'v2.6.0-dev.2');
  assert.match(calls[0], /^\/api\/v1\/sources\/releases\?repo=MorpheApp%2Fmorphe-patches&fresh=true$/);
  assert.equal(calls.filter(u => u.includes('api.github.com')).length, 0);

  // Hitting 429 on GitHub REST enters cooldown cleanly and skips repeated api.github.com calls
  sandbox.STATE.daemonOnline = false;
  const src2 = { id: 'piko', repository: 'crimera/piko', releaseStatus: 'catalog' };
  const firstFail = await sandbox.loadSourceReleaseList(src2, true);
  assert.equal(src2.releaseMeta.status, 'rate-limited');
  assert.equal(firstFail.length, 0);
  const restCallsBeforeSecond = calls.filter(u => u.includes('api.github.com')).length;
  await sandbox.loadSourceReleaseList(src2, true);
  assert.equal(calls.filter(u => u.includes('api.github.com')).length, restCallsBeforeSecond);

  // Active patching / Step > 2 never gets re-rendered or disrupted by catalog updates
  renderedSteps = [];
  sandbox.STATE.wizardStep = 5;
  sandbox.applyRegistryCatalogUpdate({ sources: [], apps: [] }, { render: true, refreshAppMetadata: false });
  assert.equal(renderedSteps.length, 0);

  const sourcesJs = read('web/js/ui-wizard-sources.js');
  const releasesJs = read('web/js/api-releases.js');
  const wizardJs = read('web/js/ui-wizard.js');
  const styles = read('web/css/material3.css');
  assert.match(sourcesJs, /scheduleWizardSourcePickerAutoRefresh/);
  assert.match(releasesJs, /getSourceSearchScore/);
  assert.ok(sandbox.getSourceSearchScore({ name: 'Morphe Official', repository: 'MorpheApp/morphe-patches' }, 'morphe')
    > sandbox.getSourceSearchScore({ name: 'Sabopura Patches', repository: 'sabopura/sabopura-morphe-patches' }, 'morphe'));
  assert.match(wizardJs, /refreshWizardStep2/);
  assert.match(styles, /\.tag-search-input:focus-visible/);
});

test('header search toggle pins search bar continuously until clear button is clicked', () => {
  const html = read('web/index.html');
  const styles = read('web/css/material3.css');
  const appsJs = read('web/js/ui-wizard-apps.js');

  assert.match(html, /id="btnClearWizardAppSearch"/);
  assert.match(html, /id="btnClearWizardSourceSearch"/);
  assert.match(html, /id="btnClearWizPatchSearch"/);
  assert.match(styles, /\.wizard-search-clear-btn/);
  assert.match(styles, /#wizardSourceSearchAnchor\.is-search-pinned/);

  const classes = () => {
    const set = new Set();
    return {
      add: c => set.add(c),
      remove: (...cs) => cs.forEach(c => set.delete(c)),
      toggle: (c, force) => (force === undefined ? (set.has(c) ? set.delete(c) : set.add(c)) : (force ? set.add(c) : set.delete(c))),
      contains: c => set.has(c)
    };
  };
  const toggleEl = { hidden: true, classList: classes(), attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } };
  const clearEl = { hidden: true, onclick: null };
  const anchorEl = { offsetTop: 10, offsetHeight: 52, dataset: {}, classList: classes(), querySelector: sel => (sel === '.wizard-search-clear-btn' ? clearEl : null) };
  const inputEl = { value: '', dataset: {}, listeners: {}, focused: false, addEventListener(t, fn) { this.listeners[t] = fn; }, dispatchEvent(e) { this.listeners[e.type]?.(e); }, focus() { this.focused = true; } };
  const scrollable = { scrollTop: 0 };

  const sandbox = {
    STATE: { wizardStep: 2 },
    requestAnimationFrame: fn => fn(),
    Event: class { constructor(type) { this.type = type; } },
    document: { getElementById: id => (id === 'wizardAppSearchToggle' ? toggleEl : null) }
  };
  vm.createContext(sandbox);
  vm.runInContext(appsJs, sandbox);

  const opts = { step: 2, scrollable, anchor: anchorEl, searchInput: inputEl, clearButton: clearEl };
  sandbox.syncHeaderSearchToggleForStep(opts);
  assert.equal(toggleEl.hidden, true);

  // Scrolling down reveals header search icon
  scrollable.scrollTop = 180;
  sandbox.syncHeaderSearchToggleForStep(opts);
  assert.equal(toggleEl.hidden, false);

  // Pressing header search icon pins BOTH toggle and search bar continuously even if scrollTop resets
  toggleEl.onclick();
  assert.equal(toggleEl.hidden, false);
  assert.equal(toggleEl.classList.contains('is-pinned'), true);
  assert.equal(anchorEl.classList.contains('is-search-pinned'), true);
  assert.equal(clearEl.hidden, false);

  scrollable.scrollTop = 0;
  sandbox.syncHeaderSearchToggleForStep(opts);
  assert.equal(toggleEl.hidden, false);
  assert.equal(anchorEl.classList.contains('is-search-pinned'), true);

  // Clicking clear (x) clears query, unpins, and hides toggle when back at top
  inputEl.value = 'morphe';
  clearEl.onclick({ preventDefault() {}, stopPropagation() {} });
  assert.equal(inputEl.value, '');
  assert.equal(anchorEl.classList.contains('is-search-pinned'), false);
  assert.equal(clearEl.hidden, true);
  assert.equal(toggleEl.hidden, true);

  // Release picker markup aligns with Step 2 (scrollable anchor + explicit clear button inside modalTagsScrollBody)
  assert.match(html, /id="modalTagsScrollBody"[\s\S]*id="wizardReleaseSearchAnchor"[\s\S]*id="inputSearchPatchTag"[\s\S]*id="btnClearPatchTagSearch"[\s\S]*id="modalTagsList"/);
  assert.doesNotMatch(html, /id="modalOtherVersions"/);
  assert.match(html, /id="wizardStep3"[\s\S]*id="btnVersionTabRecommended"[\s\S]*id="btnVersionTabAll"[\s\S]*id="versionChannelFilterBar"[\s\S]*id="wizardVersionSearchAnchor"[\s\S]*id="btnClearWizardVersionSearch"[\s\S]*id="wizardManualVersionAccordion"/);
});

test('source details dialog separates Stable/Dev release notes and exposes patch options transparently', () => {
  const html = read('web/index.html');
  const detailsJs = read('web/js/ui-source-details.js');

  assert.match(html, /id="btnSourceDetailsTabSummary"[\s\S]*?id="btnSourceDetailsTabPatches"/);
  assert.match(html, /id="wizardSourceDetailsStableTag"[\s\S]*?id="wizardSourceDetailsDevTag"/);
  assert.match(html, /id="wizardSourceDetailsNotesBadge"[\s\S]*?id="btnDetailsNotesStable"[\s\S]*?id="btnDetailsNotesDev"/);
  assert.match(html, /id="inputSearchSourceDetailsPatch"[\s\S]*?id="btnDetailsScopeApp"[\s\S]*?id="btnDetailsScopeAll"/);

  const makeEl = () => {
    const cls = new Set();
    return {
      textContent: '',
      innerHTML: '',
      children: [],
      className: '',
      hidden: false,
      disabled: false,
      attributes: {},
      classList: {
        add: c => cls.add(c),
        remove: (...cs) => cs.forEach(c => cls.delete(c)),
        toggle: (c, f) => (f === undefined ? (cls.has(c) ? cls.delete(c) : cls.add(c)) : (f ? cls.add(c) : cls.delete(c))),
        contains: c => cls.has(c)
      },
      setAttribute(k, v) { this.attributes[k] = v; },
      appendChild(c) { this.children.push(c); return c; },
      append(...cs) { cs.forEach(c => this.children.push(c)); },
      replaceChildren() { this.children = []; },
      get childElementCount() { return this.children.length; }
    };
  };
  const nodes = new Map();
  const getEl = id => { if (!nodes.has(id)) nodes.set(id, makeEl()); return nodes.get(id); };
  const flattenText = el => [el.textContent || '', ...(el.children || []).map(flattenText)].join(' ');

  const sandbox = {
    STATE: { sourceReleases: {} },
    KNOWN_APP_METADATA: { 'com.google.android.youtube': { name: 'YouTube' } },
    formatCompactReleaseDate: iso => (iso ? iso.slice(0, 10) : ''),
    escapeHtml: s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;'),
    window: { addEventListener() {} },
    document: {
      getElementById: id => getEl(id),
      createElement: () => makeEl(),
      createDocumentFragment: () => makeEl()
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(read('web/js/ui-morphe.js'), sandbox);
  vm.runInContext(detailsJs, sandbox);

  assert.equal(sandbox.patchMatchesPackage({ compatiblePackages: [{ name: 'YouTube' }] }, 'com.google.android.youtube'), true);
  assert.match(sandbox.normalizeReleaseBodyToMarkdown('<h2><a href="https://example.com">2.6.0-dev.2</a></h2><ul><li>Item 1</li></ul>'), /Item 1/);
  assert.doesNotMatch(sandbox.renderReleaseNotesMarkdown('<p><strong>Voice-over</strong> Fix</p>'), /&lt;p&gt;|&lt;strong&gt;/);
  const atomLinkHtml = sandbox.renderReleaseNotesMarkdown('<p><a href=&quot;https://reseam.app/add/?url=https%3A%2F%2Fgithub.com%2Fanddea%2Frevanced-patches&amp;channel=dev&quot;>Add to Reseam Manager</a></p>');
  assert.match(atomLinkHtml, /<a href="https:\/\/reseam\.app\/add\/\?url=https%3A%2F%2Fgithub\.com%2Fanddea%2Frevanced-patches&amp;channel=dev" target="_blank" rel="noopener noreferrer">Add to Reseam Manager<\/a>/);
  assert.doesNotMatch(atomLinkHtml, /&amp;amp;/);
  const bareUrlHtml = sandbox.renderReleaseNotesMarkdown('Changelog: https://github.com/anddea/revanced-patches/compare/v1...v2. Ignore `https://code.example.com`.');
  assert.match(bareUrlHtml, /<a href="https:\/\/github\.com\/anddea\/revanced-patches\/compare\/v1\.\.\.v2" target="_blank" rel="noopener noreferrer">https:\/\/github\.com\/anddea\/revanced-patches\/compare\/v1\.\.\.v2<\/a>\./);
  assert.match(bareUrlHtml, /<code>https:\/\/code\.example\.com<\/code>/);

  const split = sandbox.splitLatestSourceChannelReleases({}, [
    { tag_name: 'v1.47.0', prerelease: false, published_at: '2026-10-12T00:00:00Z', body: 'Stable notes' },
    { tag_name: 'v2.6.0-dev.2', prerelease: true, published_at: '2026-12-06T00:00:00Z', body: 'Dev notes' }
  ]);
  assert.equal(split.stable.tag_name, 'v1.47.0');
  assert.equal(split.dev.tag_name, 'v2.6.0-dev.2');

  sandbox.renderSourceDetailsChannelNotes('stable', split.stable, split.dev);
  assert.equal(getEl('wizardSourceDetailsNotesBadge').textContent, 'v1.47.0 · Stable');
  sandbox.renderSourceDetailsChannelNotes('dev', split.stable, split.dev);
  assert.equal(getEl('wizardSourceDetailsNotesBadge').textContent, 'v2.6.0-dev.2 · Dev');

  const count = sandbox.renderWizardSourcePatchDetails([
    {
      name: 'Custom branding',
      description: 'Change app name',
      compatiblePackages: [{ name: 'com.google.android.youtube' }],
      options: [{ key: 'appName', title: 'App Name', default: 'YouTube RVX', values: ['YouTube RVX', 'RVX'], description: 'Launcher name' }]
    },
    {
      name: 'Music only patch',
      description: 'Only YT Music',
      compatiblePackages: [{ name: 'com.google.android.apps.youtube.music' }],
      options: []
    }
  ], 'com.google.android.youtube', 'YouTube', 'app', 'App Name');
  assert.equal(count, 1);
  const renderedText = flattenText(getEl('wizardSourcePatchList'));
  assert.match(renderedText, /Options \(1\)/);
  assert.match(renderedText, /App Name/);
  assert.match(renderedText, /Default: YouTube RVX/);
  assert.match(renderedText, /Launcher name/);
});

test('older source releases paginate seamlessly without losing prior pages or active selection', async () => {
  const store = new Map();
  const page1 = Array.from({ length: 10 }, (_, idx) => ({
    tag_name: `v4.4.0-dev.${10 - idx}`,
    prerelease: true,
    published_at: `2026-11-${String(20 - idx).padStart(2, '0')}T00:00:00Z`,
    assets: [{ name: 'patches.mpp', browser_download_url: `https://example/dev-${10 - idx}.mpp` }]
  }));
  const page2 = [
    {
      tag_name: 'v4.3.0',
      prerelease: false,
      published_at: '2026-09-28T12:26:39Z',
      body: 'Stable release',
      assets: [{ name: 'patches-4.3.0.mpp', browser_download_url: 'https://example/4.3.0.mpp' }]
    }
  ];
  const calls = [];
  const src = { id: 'anddea', repository: 'anddea/revanced-patches', releaseStatus: 'catalog', registryPackages: ['com.google.android.youtube'] };
  const makeEl = () => ({
    className: '',
    textContent: '',
    innerHTML: '',
    id: '',
    type: '',
    disabled: false,
    children: [],
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    appendChild(c) { this.children.push(c); return c; },
    addEventListener(evt, fn) { if (evt === 'click') this.onclick = fn; }
  });
  const sandbox = {
    STATE: {
      daemonOnline: true,
      daemonUrl: '',
      authToken: '',
      wizardStep: 2,
      activeScreen: 'wizard',
      channelLoading: false,
      currentSource: 'anddea',
      patchTag: 'v4.4.0-dev.10',
      patchReleases: [],
      sources: [src],
      sourceReleases: {},
      sourceManifestStatus: {}
    },
    RVX_STORAGE: { local: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) } },
    rvxTimeoutSignal: () => undefined,
    escapeHtml: s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
    formatCompactReleaseDate: iso => (iso ? iso.slice(0, 10) : ''),
    document: { createElement: () => makeEl() },
    CSS: { escape: s => s },
    fetch: async url => {
      const target = String(url);
      calls.push(target);
      if (target.includes('page=2')) {
        return { ok: true, status: 200, headers: new Map([['x-rvx-release-status', 'fresh'], ['x-rvx-has-more', 'true']]), json: async () => page2 };
      }
      return { ok: true, status: 200, headers: new Map([['x-rvx-release-status', 'fresh'], ['x-rvx-has-more', 'true']]), json: async () => page1 };
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(`${read('web/js/api-registry.js')}\n${read('web/js/api-releases.js')}\n${read('web/js/ui-source-details.js')}`, sandbox);

  const initial = await sandbox.loadSourceReleaseList(src, true);
  assert.equal(initial.length, 10);
  sandbox.STATE.patchReleases = initial;
  assert.equal(sandbox.getSourceReleasePaginationState(src).hasMore, true);

  // When filtering Stable returns 0 hits in first 10 dev items, load-more button still renders.
  const container = makeEl();
  sandbox.renderEmptyReleasePickerState(container, src, initial.length);
  const footer = container.children.find(c => c.className === 'tag-load-more-wrap');
  assert.ok(footer);
  assert.equal(footer.children.find(c => c.id === 'btnLoadOlderReleases')?.textContent, 'Load older releases');

  const older = await sandbox.loadOlderSourceReleases(src);
  assert.equal(older.ok, true);
  assert.equal(older.added, 1);
  assert.equal(sandbox.STATE.sourceReleases.anddea.length, 11);
  assert.equal(sandbox.STATE.sourceReleases.anddea[10].tag_name, 'v4.3.0');
  assert.equal(sandbox.getSourceReleasePaginationState(src).nextPage, 3);

  // Forced page-1 refresh preserves previously loaded older history.
  const refreshed = await sandbox.loadSourceReleaseList(src, true);
  assert.equal(refreshed.length, 11);
  assert.ok(calls.some(u => u.includes('page=2')));
});

test('version catalog search queries full catalog beyond page 1 and normalizes leading v', async () => {
  const catalogVersions = Array.from({ length: 65 }, (_, i) => `${20 - Math.floor(i / 10)}.${10 + (i % 10)}.1`);
  const apiQueries = [];
  const sandbox = {
    STATE: {
      daemonOnline: true,
      daemonUrl: '',
      currentApp: { packageName: 'com.google.android.youtube', name: 'YouTube' },
      sourceVersions: [{ version: '21.39.525', supportedPatchCount: 99 }],
      registryApps: [{ packageName: 'com.google.android.youtube', versions: catalogVersions }],
      otherVersions: [],
      otherVersionsTotal: 0,
      otherVersionsNextOffset: 0,
      otherVersionsQuery: '',
      otherVersionsChannel: 'all',
      otherVersionsLoading: false,
      otherVersionsRefreshedAt: 0,
      selectedExternalVersion: null,
      wizardStep: 3
    },
    URLSearchParams,
    RVX_STORAGE: { local: { getItem: () => null, setItem() {} } },
    fetch: async url => {
      const target = String(url);
      apiQueries.push(target);
      const q = new URL(target, 'http://localhost').searchParams.get('q') || '';
      const matched = catalogVersions
        .filter(v => !q || v.includes(q))
        .map(version => ({ version, isBeta: false, origin: 'patch-registry' }));
      return {
        ok: true,
        status: 200,
        json: async () => ({ items: matched.slice(0, 30), total: matched.length, nextOffset: null, refreshedAt: Date.now() })
      };
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(read('web/js/api-registry.js'), sandbox);

  // Page 1 loads first 30 only; searching "v15.14" still finds version 15.14.1 without loading page 2 first.
  await sandbox.fetchKnownAppVersions({ offset: 0, q: '' });
  assert.equal(sandbox.STATE.otherVersions.length, 30);

  // Rapid searches: even while in-flight, latest search is not dropped and leading "v" works.
  const first = sandbox.fetchKnownAppVersions({ offset: 0, q: 'v19' });
  const latest = sandbox.fetchKnownAppVersions({ offset: 0, q: 'v15.14' });
  const [r1, r2] = await Promise.all([first, latest]);
  assert.equal(r1.stale, true);
  assert.equal(r2.ok, true);
  assert.ok(sandbox.STATE.otherVersions.some(item => item.version === '15.14.1'));
  assert.ok(apiQueries.some(u => u.includes('q=15.14')));
});

test('persisted release cache hydrates across restarts and syncs conditionally with ETag 304', async () => {
  const store = new Map();
  const requests = [];
  const makeSource = () => ({
    id: 'anddea',
    name: 'Anddea Patches',
    repository: 'anddea/revanced-patches',
    catalogRelease: {
      tag_name: 'v4.9.0',
      published_at: '2026-12-01T00:00:00Z',
      prerelease: false,
      assets: [{ name: 'patches-4.9.0.mpp', browser_download_url: 'https://github.com/anddea/revanced-patches/releases/download/v4.9.0/patches-4.9.0.mpp' }]
    },
    releaseStatus: 'catalog'
  });

  const makeSandbox = (fetchImpl) => {
    const sb = {
      STATE: {
        daemonOnline: false,
        daemonUrl: '',
        authToken: '',
        wizardStep: 2,
        activeScreen: 'wizard',
        channelLoading: false,
        currentSource: 'anddea',
        patchTag: 'v5.0.0-dev.2',
        patchReleases: [],
        sources: [makeSource()],
        sourceReleases: {},
        sourceManifestCache: {},
        sourceManifestCacheKey: {},
        sourceManifestStatus: {}
      },
      RVX_STORAGE: { local: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) } },
      rvxTimeoutSignal: () => undefined,
      extractSupportedApps: () => [{ packageName: 'com.google.android.youtube' }],
      fetch: fetchImpl
    };
    vm.createContext(sb);
    vm.runInContext(`${read('web/js/api-registry.js')}\n${read('web/js/api-releases.js')}`, sb);
    return sb;
  };

  // Session 1: forced refresh via GitHub REST saves releases + ETag.
  const sb1 = makeSandbox(async (url, opts) => {
    requests.push({ url: String(url), headers: opts?.headers || {} });
    return {
      ok: true,
      status: 200,
      headers: new Map([['etag', '"etag-rel-1"'], ['last-modified', 'Mon, 07 Dec 2026 04:00:00 GMT']]),
      json: async () => [
        { tag_name: 'v5.0.0-dev.2', published_at: '2026-12-07T04:00:00Z', prerelease: true, draft: false, assets: [{ name: 'patches-5.0.0-dev.2.mpp', browser_download_url: 'https://example.com/dev2.mpp' }] },
        { tag_name: 'v5.0.0-dev.1', published_at: '2026-12-05T04:00:00Z', prerelease: true, draft: false, assets: [{ name: 'patches-5.0.0-dev.1.mpp', browser_download_url: 'https://example.com/dev1.mpp' }] }
      ]
    };
  });
  sb1.STATE.sourceReleases.anddea = [sb1.STATE.sources[0].catalogRelease];
  await sb1.loadSourceReleaseList(sb1.STATE.sources[0], true);
  assert.equal(sb1.STATE.sourceReleases.anddea.length, 3);
  assert.ok(store.has('rvx_source_releases_v1'));

  // Session 2 (simulated restart): hydrate restores refreshed releases immediately without hitting network.
  const sb2 = makeSandbox(async (url, opts) => {
    requests.push({ url: String(url), headers: opts?.headers || {} });
    return {
      ok: false,
      status: 304,
      headers: new Map([['etag', '"etag-rel-1"']]),
      json: async () => ({})
    };
  });
  sb2.STATE.sourceReleases.anddea = [sb2.STATE.sources[0].catalogRelease];
  sb2.hydratePersistedSourceReleases();
  assert.equal(sb2.STATE.sourceReleases.anddea.length, 3);
  assert.equal(sb2.STATE.sourceReleases.anddea[0].tag_name, 'v5.0.0-dev.2');
  assert.equal(sb2.STATE.sources[0].releaseStatus, 'cached');

  // Conditional refresh sends If-None-Match and keeps all cached releases on 304 Not Modified.
  const synced = await sb2.loadSourceReleaseList(sb2.STATE.sources[0], true);
  assert.equal(synced.length, 3);
  assert.equal(requests[1].headers['If-None-Match'], '"etag-rel-1"');
  assert.equal(sb2.STATE.sources[0].releaseMeta.syncState, 'not-modified');
});

test('patch manifests persist locally, rehydrate offline, and revalidate cleanly with ETag on force refresh', async () => {
  const store = new Map();
  const networkCalls = [];
  const sampleManifest = [
    {
      name: 'Hide ads',
      use: true,
      compatiblePackages: [{ name: 'com.google.android.youtube', versions: ['21.39.525'] }]
    }
  ];
  const makeSandbox = (daemonOnline, fetchImpl) => {
    const sb = {
      STATE: {
        daemonOnline,
        daemonUrl: '',
        currentSource: 'anddea',
        patchTag: 'v5.0.0-dev.2',
        sourceReleases: {
          anddea: [{
            tag_name: 'v5.0.0-dev.2',
            prerelease: true,
            assets: [
              { name: 'patches-5.0.0-dev.2.mpp', browser_download_url: 'https://github.com/anddea/revanced-patches/releases/download/v5.0.0-dev.2/patches.mpp' },
              { name: 'patches-list.json', browser_download_url: 'https://github.com/anddea/revanced-patches/releases/download/v5.0.0-dev.2/patches-list.json' }
            ]
          }]
        },
        sourceManifestCache: {},
        sourceManifestCacheKey: {},
        sourceManifestLoadToken: {},
        sourceManifestStatus: {}
      },
      RVX_STORAGE: { local: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) } },
      extractSupportedApps: list => (list?.length ? [{ packageName: 'com.google.android.youtube' }] : []),
      fetch: fetchImpl
    };
    vm.createContext(sb);
    vm.runInContext(`${read('web/js/api-registry.js')}\n${read('web/js/api-releases.js')}`, sb);
    return sb;
  };

  // Session 1: daemon fetch saves manifest + ETag in rvx_manifest_cache_v2.
  const src1 = { id: 'anddea', repository: 'anddea/revanced-patches' };
  const sb1 = makeSandbox(true, async (url) => {
    networkCalls.push(String(url));
    return {
      ok: true,
      status: 200,
      headers: new Map([['x-rvx-manifest-status', 'fresh'], ['etag', '"man-1"']]),
      json: async () => sampleManifest
    };
  });
  const loaded1 = await sb1.loadSourceManifest(src1, false, 'v5.0.0-dev.2');
  assert.equal(loaded1.length, 1);
  assert.ok(store.has('rvx_manifest_cache_v2'));

  // Session 2 (restart offline): loads manifest directly from persisted storage with 0 network calls.
  const sb2 = makeSandbox(false, async () => {
    throw new Error('Unexpected network call while reading persisted manifest');
  });
  sb2.hydratePersistedManifests();
  assert.equal(sb2.STATE.sourceManifestCache.anddea.length, 1);
  const offlineLoaded = await sb2.loadSourceManifest({ id: 'anddea', repository: 'anddea/revanced-patches' }, false, 'v5.0.0-dev.2');
  assert.equal(offlineLoaded.length, 1);

  // Session 3 (daemon forced refresh): passes &fresh=true to backend conditional proxy.
  const freshUrls = [];
  const sb3 = makeSandbox(true, async (url) => {
    freshUrls.push(String(url));
    return {
      ok: true,
      status: 200,
      headers: new Map([['x-rvx-manifest-status', 'not-modified']]),
      json: async () => sampleManifest
    };
  });
  const reloaded = await sb3.loadSourceManifest({ id: 'anddea', repository: 'anddea/revanced-patches' }, true, 'v5.0.0-dev.2');
  assert.equal(reloaded.length, 1);
  assert.ok(freshUrls.some(u => u.includes('/api/v1/sources/manifest') && u.includes('&fresh=true')));
  assert.equal(sb3.STATE.sourceManifestStatus.anddea.syncState, 'not-modified');
});

test('wizard source list preserves natural order without jumping selected items to top and transitions instantaneously', async () => {
  const makeItem = () => ({
    className: '',
    dataset: {},
    style: {},
    innerHTML: '',
    textContent: '',
    disabled: false,
    children: [],
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    setAttribute() {},
    appendChild(child) { this.children.push(child); return child; },
    addEventListener() {},
    querySelector() { return null; }
  });
  const grid = {
    _html: '',
    children: [],
    get innerHTML() { return this._html; },
    set innerHTML(val) { this._html = val; if (!val) this.children = []; },
    appendChild(c) { this.children.push(c); return c; }
  };
  const pickerBody = { scrollTop: 340 };
  const newerSrc = {
    id: 'newer',
    name: 'Newer Source',
    repository: 'owner/newer',
    bundleStatus: 'ready',
    releaseStatus: 'summary',
    catalogRelease: { tag_name: 'v2.0', published_at: '2026-12-06T00:00:00Z', assets: [{ name: 'p.mpp', browser_download_url: 'https://example.com/a.mpp' }] }
  };
  const olderSrc = {
    id: 'older',
    name: 'Older Source',
    repository: 'owner/older',
    bundleStatus: 'ready',
    releaseStatus: 'summary',
    catalogRelease: { tag_name: 'v1.0', published_at: '2026-12-01T00:00:00Z', assets: [{ name: 'p.mpp', browser_download_url: 'https://example.com/b.mpp' }] }
  };
  let fetchCount = 0;
  const sandbox = {
    STATE: {
      daemonOnline: false,
      daemonUrl: '',
      wizardStep: 2,
      channelLoading: false,
      channelLoadToken: 0,
      currentApp: { packageName: 'com.google.android.youtube', name: 'YouTube' },
      currentSource: 'older',
      patchTag: '',
      patchReleases: [],
      sources: [olderSrc, newerSrc],
      sourceReleases: {
        newer: [newerSrc.catalogRelease],
        older: [olderSrc.catalogRelease]
      },
      sourceManifestCache: {},
      sourceManifestCacheKey: {},
      sourceManifestLoadToken: {},
      sourceManifestStatus: {
        newer: { status: 'ready', packageNames: new Set(['com.google.android.youtube']) },
        older: { status: 'ready', packageNames: new Set(['com.google.android.youtube']) }
      },
      selectedPatches: new Set(),
      selectedOptions: {},
      availableApps: []
    },
    RVX_STORAGE: { local: { getItem: () => null, setItem() {} } },
    document: {
      getElementById: id => (id === 'wizardSourcesGrid' ? grid : null),
      querySelector: sel => (sel === '#modalWizardSourcePicker .wizard-picker-body' ? pickerBody : null),
      querySelectorAll: () => [],
      createElement: () => makeItem()
    },
    isSourceCompatibleWithApp: () => true,
    renderSourceLatestRelease: () => '<span></span>',
    escapeHtml: s => String(s ?? ''),
    getSourceSearchScore: () => 1,
    filterPatchesForApp: () => [],
    refreshSourceBundleAvailability: () => {},
    getAllSupportedApps: () => [],
    resetBrowserPatchState: () => {},
    resetOtherVersionCatalog: () => {},
    updateWizardNavigationState: () => {},
    compareAppsByPriority: () => 0,
    renderSourceCards: () => {},
    syncAllSummaries: () => {},
    fetch: async () => {
      fetchCount += 1;
      await new Promise(resolve => setTimeout(resolve, 15));
      return {
        ok: true,
        status: 200,
        headers: new Map(),
        json: async () => [{ name: 'Hide ads', use: true, compatiblePackages: [] }]
      };
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(`${read('web/js/api-registry.js')}\n${read('web/js/api-releases.js')}\n${read('web/js/api.js')}\n${read('web/js/ui-source-details.js')}\n${read('web/js/ui-wizard-sources.js')}`, sandbox);

  sandbox.wizardSourcePendingSelection = 'older';
  sandbox.renderWizardSourcePickerList();
  assert.deepEqual(grid.children.map(c => c.dataset.sourceId), ['newer', 'older']);
  assert.equal(pickerBody.scrollTop, 340);

  // Instant source confirmation with known bundle releases avoids blocking on network fetch.
  const okInstant = await sandbox.selectPatchSource('older', { awaitFullReleases: false, skipSourceListRender: true });
  assert.equal(okInstant, true);
  assert.equal(fetchCount, 0);
  assert.equal(sandbox.STATE.patchReleases.length, 1);

  // Concurrent prefetch + loadSourceManifest deduplicates in-flight request into 1 HTTP call.
  const tag = 'v1.0';
  sandbox.STATE.patchReleases = [olderSrc.catalogRelease];
  sandbox.STATE.sourceReleases.older = [{ ...olderSrc.catalogRelease, assets: [{ name: 'p.mpp' }, { name: 'patches-list.json', browser_download_url: 'https://cdn.jsdelivr.net/gh/owner/older@v1.0/patches-list.json' }] }];
  sandbox.prefetchSourceManifest(olderSrc, tag);
  const loaded = await sandbox.loadSourceManifest(olderSrc, false, tag);
  assert.equal(loaded.length, 1);
  assert.equal(fetchCount, 1);
});

test('version picker validates manual input, syncs tab/search state, and preserves load-more visibility', async () => {
  const makeEl = (id = '') => {
    const classes = new Set();
    return {
      id,
      value: '',
      textContent: '',
      innerHTML: '',
      disabled: false,
      hidden: false,
      children: [],
      dataset: {},
      classList: {
        add: (...names) => names.forEach(n => classes.add(n)),
        remove: (...names) => names.forEach(n => classes.delete(n)),
        toggle: (n, force) => (force === undefined ? (classes.has(n) ? classes.delete(n) : classes.add(n)) : (force ? classes.add(n) : classes.delete(n))),
        contains: n => classes.has(n)
      },
      setAttribute() {},
      focus() {},
      appendChild(c) { this.children.push(c); return c; },
      querySelector() { return null; },
      addEventListener() {}
    };
  };
  const elements = new Map([
    ['manualVersionError', makeEl('manualVersionError')],
    ['inputManualVersion', makeEl('inputManualVersion')],
    ['externalVersionWarning', makeEl('externalVersionWarning')],
    ['externalVersionWarningTitle', makeEl('externalVersionWarningTitle')],
    ['btnConfirmExternalVersion', makeEl('btnConfirmExternalVersion')],
    ['otherVersionsList', makeEl('otherVersionsList')],
    ['otherVersionsStatus', makeEl('otherVersionsStatus')],
    ['btnLoadMoreVersions', makeEl('btnLoadMoreVersions')],
    ['inputOtherVersionSearch', makeEl('inputOtherVersionSearch')],
    ['wizardVersionList', makeEl('wizardVersionList')],
    ['wizardVersionInlineMeta', makeEl('wizardVersionInlineMeta')],
    ['wizardStep3Scroll', makeEl('wizardStep3Scroll')],
    ['wizardExternalVersionCard', makeEl('wizardExternalVersionCard')],
    ['wizardVersionVisibleCount', makeEl('wizardVersionVisibleCount')]
  ]);
  elements.get('manualVersionError').classList.add('hidden');
  const sandbox = {
    STATE: {
      wizardStep: 3,
      currentApp: { packageName: 'com.google.android.youtube', name: 'YouTube' },
      currentSource: 'anddea',
      sources: [{ id: 'anddea', name: 'Anddea', repository: 'anddea/revanced-patches' }],
      patchTag: 'v5.0',
      patches: [],
      selectedPatches: new Set(),
      sourceVersions: [],
      availableVersions: [],
      otherVersions: [],
      otherVersionsTotal: 40,
      otherVersionsNextOffset: 30,
      otherVersionsQuery: '20.14',
      otherVersionsChannel: 'all',
      otherVersionsLoading: false,
      otherVersionsRefreshedAt: 1,
      selectedExternalVersion: null,
      sourceManifestStatus: { anddea: { status: 'ready' } },
      patchReleases: []
    },
    SVG_CHECK: '✓',
    RVX_STORAGE: { local: { getItem: () => null, setItem() {} } },
    escapeHtml: s => String(s ?? ''),
    getSourceDisplayName: () => 'Anddea',
    isSourceCompatibleWithApp: () => true,
    getSelectedBundleAsset: () => null,
    updateWizardNavigationState: () => {},
    syncWizardVersionSearchToggle: () => {},
    syncAllSummaries: () => {},
    requestAnimationFrame: fn => fn(),
    document: {
      getElementById: id => elements.get(id) || null,
      querySelectorAll: () => [],
      createElement: () => makeEl()
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(`${read('web/js/api-registry.js')}\n${read('web/js/ui-wizard-apps.js')}\n${read('web/js/ui-wizard.js')}`, sandbox);

  // Invalid manual version reveals error message instead of silently failing.
  sandbox.showExternalVersionWarning('..invalid');
  assert.equal(elements.get('manualVersionError').classList.contains('hidden'), false);
  assert.match(elements.get('manualVersionError').textContent, /valid/i);

  // Valid manual version clears error and opens warning banner.
  sandbox.showExternalVersionWarning('v20.14.43');
  assert.equal(elements.get('manualVersionError').classList.contains('hidden'), true);
  assert.equal(elements.get('externalVersionWarning').classList.contains('hidden'), false);

  // Empty sourceVersions offers quick jump to Katalog APK, while Catalog tab syncs search input and keeps Load More when nextOffset exists.
  sandbox.renderWizardVersionStep();
  assert.match(elements.get('wizardVersionList').innerHTML, /btnJumpToCatalogTab/);
  assert.equal(elements.get('inputOtherVersionSearch').value, '20.14');

  sandbox.renderOtherVersionsList({ recommendedMatchesCount: 1 });
  assert.equal(elements.get('btnLoadMoreVersions').classList.contains('hidden'), false);
  assert.match(elements.get('otherVersionsStatus').textContent, /recommended/i);
});

test('install mode page aligns radio in-flow, stacks nav dock, and detects GmsCore before Step 5', async () => {
  const html = read('web/index.html');
  const m3 = read('web/css/material3.css');
  assert.match(html, /id="wizardStep4"[\s\S]*?class="wizard-nav-dock wizard-nav-dock-stacked"/);
  assert.match(m3, /#wizardStep4 \.install-mode-radio \{[^}]*position:\s*static;/);

  let focusedId = '';
  let renderedPatchList = 0;
  const makeEl = (id = '') => {
    const classes = new Set();
    return {
      id,
      textContent: '',
      classList: {
        add: (...names) => names.forEach(n => classes.add(n)),
        remove: (...names) => names.forEach(n => classes.delete(n)),
        toggle: (n, force) => (force === undefined ? (classes.has(n) ? classes.delete(n) : classes.add(n)) : (force ? classes.add(n) : classes.delete(n))),
        contains: n => classes.has(n)
      },
      setAttribute() {},
      querySelector() { return null; },
      focus() { focusedId = id; }
    };
  };
  const elements = new Map([
    ['modeCardRoot', makeEl('modeCardRoot')],
    ['modeCardNonRoot', makeEl('modeCardNonRoot')],
    ['wizardModeStatus', makeEl('wizardModeStatus')],
    ['wizardModeHelp', makeEl('wizardModeHelp')],
    ['wizardModeHelpText', makeEl('wizardModeHelpText')],
    ['btnCheckModeMicrog', makeEl('btnCheckModeMicrog')]
  ]);
  const sandbox = {
    STATE: {
      wizardStep: 4,
      currentApp: { packageName: 'com.google.android.youtube', name: 'YouTube' },
      currentSource: 'anddea',
      sources: [{ id: 'anddea', name: 'Anddea' }],
      patches: [{ name: 'GmsCore support', use: true }],
      selectedPatches: new Set(),
      targetMode: null,
      activePreset: '',
      daemonStatus: { is_android: true, root_available: false }
    },
    RVX_UI: { isGms: name => /gmscore/i.test(name) },
    RVX_STORAGE: { local: { getItem: () => null, setItem() {} } },
    setText: (id, text) => { const el = elements.get(id); if (el) el.textContent = text; },
    isSourceCompatibleWithApp: () => true,
    getSelectedBundleAsset: () => null,
    adjustMicrogForMode: () => {},
    renderMorphePatchList: () => { renderedPatchList += 1; },
    updateWizardPatchStats: () => {},
    syncAllSummaries: () => {},
    updateWizardNavigationState: () => {},
    document: { getElementById: id => elements.get(id) || null }
  };
  vm.createContext(sandbox);
  vm.runInContext(read('web/js/ui-wizard.js'), sandbox);

  sandbox.setTargetMode('non-root');
  assert.equal(elements.get('btnCheckModeMicrog').classList.contains('hidden'), false);
  assert.match(elements.get('wizardModeHelpText').textContent, /GmsCore is required/);
  assert.equal(renderedPatchList, 0);
  assert.equal(focusedId, 'modeCardNonRoot');
});

test('GmsCore manager includes Morphe MicroG RE and Reseam and resolves GitHub release assets dynamically', () => {
  const html = read('web/index.html');
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.match(html, /data-variant="morphe"/);
  assert.match(html, /data-variant="reseam"/);
  assert.match(html, /data-microg-info="morphe"/);
  assert.match(html, /id="microgDetailsModal"/);
  assert.match(manifest, /app\.morphe\.android\.gms/);
  assert.match(manifest, /app\.reseam\.android\.gms/);

  const sandbox = {
    STATE: { patchEngine: 'morphe', selectedSource: { id: 'morphe', name: 'Morphe' } },
    window: {},
    document: {},
    globalThis: {}
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(read('web/js/ui-microg.js'), sandbox);

  const { selectMicrogAssetUrl, getPreferredMicrogVariant } = sandbox.RVX_MICROG;
  assert.equal(getPreferredMicrogVariant({ patchEngine: 'reseam' }), 'reseam');
  assert.equal(getPreferredMicrogVariant({ patchEngine: 'morphe' }), 'morphe');

  const morpheRes = selectMicrogAssetUrl('morphe', {
    tag_name: '7.6.1',
    assets: [
      { name: 'microg-7.6.1-icon-arm64-v8a.apk', browser_download_url: 'https://example.invalid/arm64.apk' },
      { name: 'microg-7.6.1-noicon.apk', browser_download_url: 'https://example.invalid/noicon.apk' },
      { name: 'microg-7.6.1.apk', browser_download_url: 'https://example.invalid/microg-7.6.1.apk' }
    ]
  });
  assert.equal(morpheRes.directApk, true);
  assert.equal(morpheRes.url, 'https://example.invalid/microg-7.6.1.apk');

  const revancedRes = selectMicrogAssetUrl('revanced', {
    tag_name: 'v0.3.13.2.250932',
    assets: [
      { name: 'app.revanced.android.gms-250932004-hw-signed.apk', browser_download_url: 'https://example.invalid/hw.apk' },
      { name: 'app.revanced.android.gms-250932004-signed.apk', browser_download_url: 'https://example.invalid/std.apk' }
    ]
  });
  assert.equal(revancedRes.url, 'https://example.invalid/std.apk');
  assert.equal(selectMicrogAssetUrl('huawei', {
    tag_name: 'v0.3.13.2.250932',
    assets: [
      { name: 'app.revanced.android.gms-250932004-hw-signed.apk', browser_download_url: 'https://example.invalid/hw.apk' }
    ]
  }).url, 'https://example.invalid/hw.apk');

  const reseamRes = selectMicrogAssetUrl('reseam', {
    tag_name: 'v0.3.18.252432-r2',
    assets: [
      { name: 'reseam-gmscore-0.3.18.252432-r2-huawei.apk', browser_download_url: 'https://example.invalid/reseam-hw.apk' },
      { name: 'reseam-gmscore-0.3.18.252432-r2.apk', browser_download_url: 'https://example.invalid/reseam.apk' }
    ]
  });
  assert.equal(reseamRes.url, 'https://example.invalid/reseam.apk');

  const fallbackRes = selectMicrogAssetUrl('morphe', null);
  assert.equal(fallbackRes.directApk, false);
  assert.equal(fallbackRes.url, 'https://github.com/MorpheApp/MicroG-RE/releases/latest');

  assert.equal(sandbox.RVX_MICROG.formatMicrogBytes(46258163), '44.1 MB');
  assert.equal(sandbox.RVX_MICROG.formatMicrogBytes(0), 'Unknown size');
});

test('Step 5 patch curation pins filter bar on scroll, stacks nav dock, and clears back-to-top FAB', () => {
  const html = read('web/index.html');
  const css = read('web/css/material3.css');
  assert.match(html, /class="patch-filter-row patch-sticky-bar"/);
  assert.match(html, /id="wizardStep5"[\s\S]*?class="wizard-nav-dock wizard-nav-dock-stacked"/);
  assert.match(css, /#wizardStep5 \.patch-filter-row\s*\{[^}]*position:\s*sticky\s*!important/);
  assert.match(css, /#wizardStep5 \.wizard-patch-row:not\(\.selected\) \.wizard-patch-options\s*\{\s*opacity:\s*0\.65;\s*\}/);
  assert.match(css, /\.wizard-apps-stage \.wizard-pane-scrollable[\s\S]*?padding-bottom:\s*84px/);
});

test('Patch Options modal hugs content height, formats inline bullet lists, and aligns upload controls', () => {
  const curationCss = read('web/css/editorial-curation.css');
  const workbenchCss = read('web/css/editorial-workbench.css');
  const optionsJs = read('web/js/ui-patch-options.js');
  assert.match(workbenchCss, /#patchOptionsModal \.patch-options-card\s*\{[^}]*height:\s*auto;/);
  assert.match(workbenchCss, /\.option-upload-control\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+auto;/);
  assert.match(curationCss, /\.patch-options-eyebrow\s*\{[^}]*--font-sans/);
  assert.match(curationCss, /\.patch-options-card \.morphe-muted-hint\s*\{[^}]*white-space:\s*pre-line;/);
  assert.match(curationCss, /\.patch-options-card \.modal-body\s*\{[^}]*padding:\s*4px 6px;/);
  assert.match(curationCss, /\.patch-options-card \.morphe-select:focus-visible[\s\S]*?outline:\s*none\s*!important;/);
  assert.match(optionsJs, /function formatPatchOptionDescription\(/);
  assert.match(optionsJs, /option-combo-control/);
  assert.match(optionsJs, /isKnownChoice/);

  const styleCss = read('web/style.css');
  const editorialCss = read('web/css/editorial.css');
  const styleVer = styleCss.match(/Version:\s*([0-9.]+)/)?.[1];
  assert.ok(styleVer);
  assert.match(editorialCss, new RegExp(`editorial-curation\\.css\\?v=${styleVer.replace(/\./g, '\\.')}`));
});

test('GitHub patch_log preset JSON loads all patches and options via applyPatchPresetData', () => {
  const presetJson = JSON.parse(read('presets/anddea-youtube-v21.39.525-patchlog.json'));
  assert.equal(Array.isArray(presetJson), true);
  assert.equal(presetJson[0].pkgName, 'com.google.android.youtube');
  assert.equal(presetJson[0].patches.length, 95);
  assert.equal(presetJson[0].options.length, 31);

  let toastMsg = '';
  const sandbox = {
    STATE: {
      activeScreen: 'wizard',
      currentApp: { packageName: 'com.google.android.youtube', name: 'YouTube' },
      patches: presetJson[0].patches.map(name => ({ name })),
      selectedPatches: new Set(),
      selectedOptions: {}
    },
    renderMorphePatchList: () => {},
    updateWizardPatchStats: () => {},
    syncAllSummaries: () => {},
    updateWizardNavigationState: () => {},
    setText: () => {},
    appendTerminalLog: () => {},
    document: { addEventListener: () => {}, getElementById: () => null },
    showToast: msg => { toastMsg = msg; },
    alert: msg => { throw new Error(`Unexpected alert: ${msg}`); }
  };
  vm.createContext(sandbox);
  vm.runInContext(read('web/js/ui-preset.js'), sandbox);

  sandbox.applyPatchPresetData(presetJson);
  assert.equal(sandbox.STATE.selectedPatches.size, 95);
  assert.equal(sandbox.STATE.selectedOptions.darkThemeColor, '#FF000000');
  assert.equal(sandbox.STATE.selectedOptions.packageNameYouTube, 'anddea.youtube');
  assert.match(toastMsg, /95 active patches applied/);

  const presetSrc = read('web/js/ui-preset.js');
  assert.doesNotMatch(presetSrc, /\balert\(/);
  assert.match(read('web/js/ui-navigation.js'), /function showToast\(/);
  assert.match(read('web/js/api-registry.js'), /Array\.isArray\(option\.presets\)/);
  assert.match(read('web/js/ui-patch-options.js'), /option-combo-select/);
});

test('Step 6 advanced settings uses clean grouped layout, progressive disclosure, aligned dock, and Reseam-aware sections', () => {
  const engineJs = read('web/js/ui-morphe-engine.js');
  const selCss = read('web/css/wizard-selection.css');
  const m3Css = read('web/css/material3.css');
  assert.doesNotMatch(engineJs, /Auto-Sync Xisr/);
  assert.doesNotMatch(engineJs, /\balert\(|\bconfirm\(/);
  assert.match(selCss, /\.engine-subtext \{[^}]*color:\s*var\(--rvx-ink-2\)/);
  assert.match(selCss, /\.engine-section-head h4 \{[^}]*color:\s*var\(--rvx-ink\)/);
  assert.match(selCss, /\.engine-action-btn \{[^}]*min-height:\s*44px/);
  assert.match(selCss, /\.engine-switch \{[^}]*appearance:\s*none/);
  assert.match(m3Css, /\.wizard-nav-dock-no-hint \.wizard-nav-actions \{[^}]*grid-template-columns:\s*auto minmax\(0, 1fr\)/);

  let renderedHtml = '';
  const container = {
    set innerHTML(v) { renderedHtml = v; },
    get innerHTML() { return renderedHtml; },
    querySelectorAll() { return []; }
  };
  const sandbox = {
    STATE: {
      targetMode: 'non-root',
      morpheEngineOptions: {
        keystoreMode: 'persistent',
        stripLibs: false,
        selectedArchs: ['arm64-v8a'],
        bytecodeMode: 'STRIP_FAST',
        signerName: 'Morphe'
      }
    },
    getActivePatchEngine: () => 'reseam',
    escapeHtml: s => String(s || ''),
    document: { getElementById: () => null }
  };
  vm.createContext(sandbox);
  vm.runInContext(engineJs, sandbox);
  sandbox.renderMorpheEnginePanel(container);

  assert.doesNotMatch(renderedHtml, /Mode Kompilasi Bytecode/);
  assert.doesNotMatch(renderedHtml, /Secondary Patch Bundle/);
  assert.match(renderedHtml, /engine-summary-bar/);
  assert.match(renderedHtml, /Default settings active/);
  assert.match(renderedHtml, /engine-arch-panel hidden/);
  assert.match(renderedHtml, /Manage keystore &amp; signer name/);
  assert.match(renderedHtml, /Developer &amp; debug options/);
  assert.match(renderedHtml, /Auto sync/);
  assert.match(renderedHtml, />✓</);
});

test('Step 7 storage step uses padded 18px cards, semantic status pills, active default shortcut, and error banner', () => {
  const html = read('web/index.html');
  const flowCss = read('web/css/wizard-flow.css');
  const flowJs = read('web/js/ui-wizard-flow.js');
  assert.match(html, /id="wizardDefaultFoldersBadge"/);
  assert.match(html, /id="wizardStorageBanner"/);
  assert.match(flowCss, /\.wizard-storage-card \{[^}]*padding:\s*16px;[^}]*border-radius:\s*18px;/);
  assert.match(flowCss, /\.storage-card-btn \{[^}]*min-height:\s*44px/);
  assert.match(flowCss, /\.storage-choice-state\[data-state="verified"\]/);
  assert.match(flowJs, /setAttribute\?\.\('data-state'/);
  assert.match(flowJs, /wizardDefaultFoldersBadge/);
  assert.match(flowJs, /window\.rvxStoragePermissionUpdated\s*=/);
  assert.match(read('android/app/src/main/java/com/rvext/patcher/DaemonManager.kt'), /restartDaemon\(/);
  assert.match(read('android/app/src/main/java/com/rvext/patcher/MainActivity.kt'), /handleStoragePermissionBecameGranted\(/);
});

test('GmsCore guard requires 2-step confirmation in Root mode and locks GmsCore enabled in Non-root mode', () => {
  const microgJs = read('web/js/ui-microg.js');
  const morpheJs = read('web/js/ui-morphe.js');
  const html = read('web/index.html');
  assert.match(html, /id="rootGmsConfirmModal"/);
  assert.match(morpheJs, /Required Non-root/);
  assert.match(morpheJs, /requestRootGmsCoreConfirmation\(/);

  const makeEl = () => {
    const classes = new Set(['hidden']);
    return {
      textContent: '',
      onclick: null,
      classList: {
        add: c => classes.add(c),
        remove: c => classes.delete(c),
        contains: c => classes.has(c)
      }
    };
  };
  const els = new Map([
    ['rootGmsConfirmModal', makeEl()],
    ['rootGmsConfirmStep', makeEl()],
    ['rootGmsConfirmTitle', makeEl()],
    ['rootGmsConfirmMsg', makeEl()],
    ['btnRootGmsCancel', makeEl()],
    ['btnRootGmsProceed', makeEl()],
    ['btnCloseRootGmsConfirm', makeEl()]
  ]);
  const sandbox = {
    STATE: {
      targetMode: 'non-root',
      patches: [{ name: 'GmsCore support' }, { name: 'Hide ads' }],
      selectedPatches: new Set(['Hide ads'])
    },
    window: {},
    document: { getElementById: id => els.get(id) || null, addEventListener: () => {} }
  };
  vm.createContext(sandbox);
  vm.runInContext(microgJs, sandbox);

  // Non-root enforces GmsCore checked
  assert.equal(sandbox.enforceNonRootGmsCore(), true);
  assert.equal(sandbox.STATE.selectedPatches.has('GmsCore support'), true);

  // Root requires 2 clicks to confirm
  sandbox.STATE.targetMode = 'root';
  let confirmed = 0;
  sandbox.requestRootGmsCoreConfirmation('GmsCore support', () => { confirmed++; });
  assert.equal(els.get('rootGmsConfirmModal').classList.contains('hidden'), false);
  assert.match(els.get('rootGmsConfirmStep').textContent, /1 of 2/);

  // Click 1 -> moves to step 2, not yet confirmed
  els.get('btnRootGmsProceed').onclick();
  assert.equal(confirmed, 0);
  assert.match(els.get('rootGmsConfirmStep').textContent, /2 of 2/);

  // Click 2 -> confirms and closes modal
  els.get('btnRootGmsProceed').onclick();
  assert.equal(confirmed, 1);
  assert.equal(els.get('rootGmsConfirmModal').classList.contains('hidden'), true);
});

test('Patch list sorts alphabetically A-Z by default and supports Z-A, selected, and options sorting', () => {
  const morpheJs = read('web/js/ui-morphe.js');
  const stateJs = read('web/js/state.js');
  assert.match(stateJs, /patchSortOrder:\s*'az'/);
  assert.match(read('web/index.html'), /data-patch-sort="az"/);
  const sandbox = {
    STATE: {
      patchSortOrder: 'az',
      selectedPatches: new Set(['Theme'])
    },
    window: { addEventListener: () => {} },
    document: { addEventListener: () => {} }
  };
  vm.createContext(sandbox);
  vm.runInContext(morpheJs, sandbox);
  const sample = [
    { name: 'Theme', options: [] },
    { name: 'Custom branding', options: [{ key: 'icon' }] },
    { name: 'Alternative thumbnails', options: [] }
  ];
  assert.deepEqual(Array.from(sandbox.sortPatchList(sample), p => p.name), ['Alternative thumbnails', 'Custom branding', 'Theme']);
  sandbox.STATE.patchSortOrder = 'za';
  assert.deepEqual(Array.from(sandbox.sortPatchList(sample), p => p.name), ['Theme', 'Custom branding', 'Alternative thumbnails']);
  sandbox.STATE.patchSortOrder = 'selected';
  assert.equal(sandbox.sortPatchList(sample)[0].name, 'Theme');
  sandbox.STATE.patchSortOrder = 'options';
  assert.equal(sandbox.sortPatchList(sample)[0].name, 'Custom branding');
});

test('Smart outside-tap dismiss closes open floating menus and swallows click so underlying elements are untouched', () => {
  const navJs = read('web/js/ui-navigation.js');
  const makeNode = (id, initialClasses = []) => {
    const classes = new Set(initialClasses);
    const attrs = new Map();
    return {
      id,
      classList: {
        add: c => classes.add(c),
        remove: c => classes.delete(c),
        contains: c => classes.has(c)
      },
      setAttribute: (k, v) => attrs.set(k, v),
      getAttribute: k => attrs.get(k),
      contains: el => el === nodeRef,
      closest: () => null
    };
  };
  let nodeRef = null;
  const headerMenu = makeNode('wizardHeaderMenu', []);
  const headerTrigger = makeNode('btnWizardHeaderMenu', []);
  const outsideCard = makeNode('patchCard', []);
  headerMenu.contains = el => el === headerMenu;
  headerTrigger.contains = el => el === headerTrigger;

  const els = new Map([
    ['wizardHeaderMenu', headerMenu],
    ['btnWizardHeaderMenu', headerTrigger]
  ]);
  const sandbox = {
    STATE: { activeScreen: 'wizard', wizardStep: 5 },
    window: { addEventListener: () => {} },
    document: {
      readyState: 'loading',
      addEventListener: () => {},
      getElementById: id => els.get(id) || null,
      querySelectorAll: () => []
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(navJs, sandbox);

  let prevented = false;
  let stopped = false;
  const handled = sandbox.handleSmartOutsideDismiss({
    target: outsideCard,
    preventDefault: () => { prevented = true; },
    stopPropagation: () => { stopped = true; }
  });
  assert.equal(handled, true);
  assert.equal(headerMenu.classList.contains('hidden'), true);
  assert.equal(headerTrigger.getAttribute('aria-expanded'), 'false');
  assert.equal(prevented, true);
  assert.equal(stopped, true);

  // Programmatic file input click (isTrusted: false) must NEVER be blocked
  headerMenu.classList.remove('hidden');
  const syntheticHandled = sandbox.handleSmartOutsideDismiss({
    target: { tagName: 'INPUT', type: 'file', closest: () => null },
    isTrusted: false,
    preventDefault: () => { throw new Error('Should not prevent programmatic file input click'); },
    stopPropagation: () => {}
  });
  assert.equal(syntheticHandled, false);
});

test('Patch selection draft auto-saves and restores selected patches and options per app and source', () => {
  const store = new Map();
  const sandbox = {
    STATE: {
      currentApp: { packageName: 'com.google.android.youtube' },
      currentSource: 'anddea',
      targetMode: 'non-root',
      patches: [{ name: 'Hide ads' }, { name: 'SponsorBlock' }, { name: 'GmsCore support' }],
      selectedPatches: new Set(['Hide ads', 'SponsorBlock']),
      selectedOptions: { darkThemeColor: '#FF000000' },
      activePreset: ''
    },
    RVX_STORAGE: {
      local: {
        getItem: k => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v))
      }
    },
    enforceNonRootGmsCore: () => { sandbox.STATE.selectedPatches.add('GmsCore support'); return true; },
    setText: () => {},
    appendTerminalLog: () => {},
    document: { addEventListener: () => {}, getElementById: () => null }
  };
  vm.createContext(sandbox);
  vm.runInContext(read('web/js/ui-preset.js'), sandbox);

  sandbox.savePatchSelectionDraft();
  sandbox.STATE.selectedPatches.clear();
  sandbox.STATE.selectedOptions = {};

  assert.equal(sandbox.restorePatchSelectionDraft('com.google.android.youtube', 'anddea'), true);
  assert.equal(sandbox.STATE.selectedPatches.has('Hide ads'), true);
  assert.equal(sandbox.STATE.selectedPatches.has('SponsorBlock'), true);
  assert.equal(sandbox.STATE.selectedPatches.has('GmsCore support'), true);
  assert.equal(sandbox.STATE.selectedOptions.darkThemeColor, '#FF000000');
  assert.match(read('android/app/src/main/java/com/rvext/patcher/DaemonManager.kt'), /restartInProgress/);
});

test('Step 8 review removes duplicate build listener, detects Root-GmsCore conflict, and filters not-needed resources', () => {
  assert.doesNotMatch(read('web/app.js'), /getElementById\('btnWizardStartBuild'\)/);
  assert.match(read('web/index.html'), /id="reviewCompatAlert"/);

  const alertEl = { className: '', innerHTML: '', querySelector: () => null };
  const planList = { innerHTML: '' };
  const planWarn = { textContent: '', classList: { toggle() {} } };
  const unknownConsent = { classList: { toggle() {} } };
  let totalText = '';
  const els = new Map([
    ['reviewCompatAlert', alertEl],
    ['downloadPlanList', planList],
    ['downloadPlanWarning', planWarn],
    ['unknownSizeConsent', unknownConsent]
  ]);
  const sandbox = {
    STATE: {
      targetMode: 'root',
      currentApp: { packageName: 'com.google.android.youtube' },
      patches: [{ name: 'GmsCore support' }, { name: 'Hide ads' }],
      selectedPatches: new Set(['GmsCore support', 'Hide ads']),
      morpheEngineOptions: { keystoreMode: 'persistent' },
      daemonStatus: { root_available: false }
    },
    RVX_UI: { isGms: name => /gmscore|microg/i.test(name) },
    escapeHtml: s => String(s || ''),
    setText: (id, val) => { if (id === 'downloadPlanTotal') totalText = val; },
    formatDownloadBytes: b => `${b} B`,
    renderDownloadPlanItem: (_icon, label, detail, state) => `<div data-label="${label}">${detail}|${state}</div>`,
    window: {},
    document: { getElementById: id => els.get(id) || null }
  };
  vm.createContext(sandbox);
  vm.runInContext(read('web/js/ui-wizard-flow.js'), sandbox);

  sandbox.renderWizardReviewCompatAlert();
  assert.match(alertEl.className, /is-danger/);
  assert.match(alertEl.innerHTML, /Root Mode Conflict/);
  assert.match(alertEl.innerHTML, /Disable GmsCore automatically/);

  sandbox.renderWizardResourcePlan({
    knownDownloadBytes: 0,
    unknownSizeCount: 2,
    items: [
      { label: 'Bundle patch', state: 'download' },
      { label: 'Java Runtime', state: 'not-needed' }
    ]
  });
  assert.doesNotMatch(planList.innerHTML, /Java Runtime/);
  assert.match(totalText, /2 files to download/);
  assert.match(read('web/index.html'), /class="summary-item-copy"/);
  assert.match(read('web/index.html'), /wizard-nav-dock-review[\s\S]*review-bottom-consent/);
  assert.match(read('web/css/wizard-flow.css'), /#wizardStep8 \.wizard-pane-scrollable/);
  assert.match(read('web/js/ui-wizard.js'), /onlyNeedsUnknownConsent/);
});

test('Auto-save persists imported preset options, survives Step 4 mode switch, and restores on app reopen', () => {
  const store = new Map();
  const sandbox = {
    STATE: {
      currentApp: { packageName: 'com.google.android.youtube', name: 'YouTube' },
      currentSource: 'anddea',
      targetMode: 'non-root',
      patches: [
        { name: 'Hide ads' },
        { name: 'SponsorBlock' },
        { name: 'GmsCore support' },
        { name: 'Theme' }
      ],
      selectedPatches: new Set(),
      selectedOptions: {},
      activePreset: 'balanced'
    },
    RVX_STORAGE: {
      local: {
        getItem: k => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v))
      }
    },
    enforceNonRootGmsCore: () => { sandbox.STATE.selectedPatches.add('GmsCore support'); return true; },
    setText: () => {},
    appendTerminalLog: () => {},
    document: { addEventListener: () => {}, getElementById: () => null },
    window: { addEventListener: () => {} }
  };
  vm.createContext(sandbox);
  vm.runInContext(read('web/js/ui-preset.js'), sandbox);

  // Import preset JSON with custom options -> both patches AND options must be saved in draft.
  sandbox.applyPatchPresetData([
    {
      pkgName: 'com.google.android.youtube',
      patches: ['Hide ads', 'Theme'],
      options: [{ key: 'darkThemeBackgroundColor', value: '#FF000000' }]
    }
  ]);

  // Simulate closing and reopening the app (even with a different source fork for the same app).
  sandbox.STATE.selectedPatches.clear();
  sandbox.STATE.selectedOptions = {};
  sandbox.STATE.activePreset = '';
  const restored = sandbox.restorePatchSelectionDraft('com.google.android.youtube', 'anddea-fork');
  assert.equal(restored, true);
  assert.equal(sandbox.STATE.selectedPatches.has('Hide ads'), true);
  assert.equal(sandbox.STATE.selectedPatches.has('Theme'), true);
  assert.equal(sandbox.STATE.selectedOptions.darkThemeBackgroundColor, '#FF000000');
  assert.equal(sandbox.STATE.activePreset, '');

  // Verify Step 5 exit auto-saves and Step 4 setTargetMode does not overwrite non-empty selection.
  const wizardSrc = read('web/js/ui-wizard.js');
  assert.match(wizardSrc, /previousStep === 5[\s\S]*savePatchSelectionDraft\(\)/);
  assert.match(wizardSrc, /if \(!STATE\.selectedPatches\.size && STATE\.activePreset\)/);
  assert.match(wizardSrc, /const restored = typeof restorePatchSelectionDraft === 'function' && restorePatchSelectionDraft\(\)/);
});

test('Step 8 resource plan displays real storedBytes for ready/cached items and downloadBytes for downloads', () => {
  const planList = { innerHTML: '' };
  const planWarn = { textContent: '', classList: { toggle() {} } };
  const unknownConsent = { classList: { toggle() {} } };
  const els = new Map([
    ['downloadPlanList', planList],
    ['downloadPlanWarning', planWarn],
    ['unknownSizeConsent', unknownConsent]
  ]);
  const sandbox = {
    STATE: { targetMode: 'non-root', currentApp: { packageName: 'com.google.android.youtube' }, patches: [], selectedPatches: new Set() },
    RVX_UI: { isGms: () => false },
    escapeHtml: s => String(s || ''),
    setText: () => {},
    appendTerminalLog: () => {},
    formatDownloadBytes: b => `${Math.round(b / 1024)} KB`,
    renderDownloadPlanItem: (_icon, label, detail, state) => `<div data-label="${label}">${detail}|${state}</div>`,
    window: {},
    document: { getElementById: id => els.get(id) || null }
  };
  vm.createContext(sandbox);
  vm.runInContext(read('web/js/ui-wizard-flow.js'), sandbox);

  sandbox.renderWizardResourcePlan({
    knownDownloadBytes: 140 * 1024 * 1024,
    unknownSizeCount: 0,
    items: [
      { id: 'metadata', label: 'Metadata kompatibilitas', state: 'ready', storedBytes: 256 * 1024, downloadBytes: 0 },
      { id: 'cli', label: 'Mesin Reseam Native', state: 'ready', storedBytes: 15 * 1024 * 1024, downloadBytes: 0 },
      { id: 'bundle', label: 'Bundle patch', state: 'cached', storedBytes: 8 * 1024 * 1024, downloadBytes: 0 },
      { id: 'apk', label: 'APK com.google.android.youtube', state: 'required', storedBytes: null, downloadBytes: 140 * 1024 * 1024 }
    ]
  });
  assert.match(planList.innerHTML, /256 KB · Available in memory & cache\./);
  assert.match(planList.innerHTML, /15360 KB · Available on device\./);
  assert.match(planList.innerHTML, /8192 KB · Available on device\./);
  assert.match(planList.innerHTML, /143360 KB to download\./);
  assert.match(read('web/index.html'), /id="downloadPlanList"[\s\S]*review-total-footer[\s\S]*id="downloadPlanTotal"/);
  assert.match(read('web/index.html'), /class="[^"]*hidden[^"]*"[^>]*id="btnWizardFinish"/);
  assert.match(read('web/index.html'), /id="btnImportLocalStockApk"/);
  assert.doesNotMatch(read('web/js/ui-dependencies.js'), /openSmartRecoveryModal/);
  assert.doesNotMatch(read('web/css/smart-recovery.css'), /backdrop-filter:\s*blur/);
});

test('Reseam Android bridge force flag, ANSI stripping, and redesigned #screenProgress telemetry work cleanly', () => {
  const html = read('web/index.html');
  assert.match(html, /id="progressPhaseStepper"/);
  assert.match(html, /id="progressTelemetryRow"/);
  assert.match(html, /id="logLineCountPill"/);

  const flowCss = read('web/css/wizard-flow.css');
  assert.match(flowCss, /#screenProgress\.active\s*\{/);
  assert.doesNotMatch(flowCss, /^#screenProgress\s*\{/m);

  const morpheSrc = read('web/js/ui-morphe.js');
  assert.match(morpheSrc, /force:\s*STATE\.morpheEngineOptions\?\.force === true \|\| selectedNeedsVersionBypass/);
  assert.match(morpheSrc, /knownSupportedVersions/);
  assert.match(morpheSrc, /getPatchVersionCompatibility\(patch,\s*packageName\)/);
  assert.match(morpheSrc, /stripAnsiAndControl/);
  assert.match(morpheSrc, /PATCH_PROGRESS\|/);

  // Verify ANSI sequences are stripped completely from terminal log lines
  const els = new Map([
    ['terminalLogs', { textContent: '' }],
    ['logLineCountPill', { textContent: '' }],
    ['morpheStructuredLogs', { children: [], appendChild(el) { this.children.push(el); } }],
    ['terminalBody', { scrollTop: 0, scrollHeight: 100, clientHeight: 100 }],
    ['progressTelemetryRow', { classList: { remove() {}, add() {} } }],
    ['telemetryCurrentPatch', { textContent: '' }],
    ['telemetryAppliedCount', { textContent: '' }],
    ['telemetrySkippedCount', { textContent: '' }],
    ['telemetryFailedCount', { textContent: '' }],
    ['progressPatchRatio', { textContent: '' }],
    ['progressStatusSub', { textContent: '' }],
    ['progressPercentPill', { textContent: '' }],
    ['progressBarFill', { style: {} }],
    ['buildProgressTrack', { setAttribute() {} }]
  ]);
  const sandbox = {
    STATE: { logHistory: [], buildSession: {} },
    escapeHtml: s => String(s || ''),
    setText: (id, txt) => { const el = els.get(id); if (el) el.textContent = txt; },
    setLocalBuildProgress: (pct, txt) => {
      const p = els.get('progressPercentPill'); if (p) p.textContent = `${pct}%`;
      const s = els.get('progressStatusSub'); if (s) s.textContent = txt;
    },
    document: {
      getElementById: id => els.get(id) || null,
      createElement: () => ({ className: '', innerHTML: '' }),
      querySelectorAll: () => []
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(morpheSrc.slice(morpheSrc.indexOf('function stripAnsiAndControl'), morpheSrc.indexOf('function showPatchNotesModal')), sandbox);

  const rawAnsi = '\u001b[2m2026-12-13\u001b[0m \u001b[32mINFO\u001b[0m opened APK';
  assert.equal(sandbox.stripAnsiAndControl(rawAnsi), '2026-12-13 INFO opened APK');
  assert.equal(sandbox.processPatchTelemetryEvent('PATCH_PROGRESS|patch_done|ads.hideAds|applied|1|10|58'), true);
  assert.equal(els.get('telemetryAppliedCount').textContent, '1');
  assert.equal(els.get('progressPatchRatio').textContent, '1/10 patches');
  assert.equal(sandbox.processPatchTelemetryEvent('PATCH_PROGRESS|patch_done|dep.extra|applied|11|5|72'), true);
  assert.equal(els.get('progressPatchRatio').textContent, '11/11 patches');
  sandbox.appendTerminalLog(rawAnsi, 'I');
  assert.equal(sandbox.STATE.logHistory.length, 1);
  assert.equal(sandbox.STATE.logHistory[0].text, '2026-12-13 INFO opened APK');

  // Verify DEBUG flood suppression and resource card auto-hide transition on DEPENDENCIES_READY
  sandbox.appendTerminalLog('[DEBUG] noisy fingerprint in 3 us', 'I');
  assert.equal(sandbox.STATE.logHistory.length, 1);
  assert.match(html, /id="progressTerminalCard"/);
  const depSrc = read('web/js/ui-dependencies.js');
  assert.match(depSrc, /showProgressTerminalAfterResourcesReady/);
  assert.match(depSrc, /setProgressFocusStage/);
  assert.match(morpheSrc, /reconcileBuildFromDaemonStatus/);
  assert.match(html, /id="installBootModal"/);
  assert.match(html, /id="btnInstallBootYes"/);
  assert.match(html, /id="btnInstallBootSessionOnly"/);
  assert.match(html, /id="btnResultToggleLogs"/);
  assert.match(html, /id="btnResultOpenApp"/);
  assert.match(read('web/app.js'), /install_on_boot/);

  // Verify ui-dependencies.js parses cleanly and exercises single-stage transitions
  new vm.Script(depSrc, { filename: 'web/js/ui-dependencies.js' });
  new vm.Script(morpheSrc, { filename: 'web/js/ui-morphe.js' });
  new vm.Script(read('web/js/ui-workflow.js'), { filename: 'web/js/ui-workflow.js' });
  new vm.Script(read('web/app.js'), { filename: 'web/app.js' });
});

test('smart Non-root and Root result flow adapts to Shizuku, Root, and installed state without leaking module ZIP to Non-root', () => {
  const workflowSrc = read('web/js/ui-workflow.js');
  const html = read('web/index.html');
  assert.match(html, /id="btnResultShizukuSetup"/);
  assert.match(html, /id="btnResultSystemInstaller"/);

  const mkEl = () => {
    const classes = new Set();
    return {
      textContent: '',
      disabled: false,
      dataset: {},
      classList: {
        add: (...c) => c.forEach(x => classes.add(x)),
        remove: (...c) => c.forEach(x => classes.delete(x)),
        toggle: (c, force) => {
          if (force === undefined) classes.has(c) ? classes.delete(c) : classes.add(c);
          else if (force) classes.add(c);
          else classes.delete(c);
        },
        contains: c => classes.has(c),
      },
      querySelector: () => ({ textContent: '' }),
    };
  };

  const ids = [
    'postPatchHeroCard', 'buildResultDetail', 'buildFailureDetail', 'resultStatsBadge',
    'btnResultMount', 'btnWizardRootInstall', 'btnResultZip', 'btnWizardSaveFile',
    'btnResultSaveApk', 'btnResultInstallApk', 'btnResultShizukuSetup', 'btnResultOpenApp',
    'btnResultSystemInstaller', 'resultPackageNote', 'btnProgressBackHome', 'screenProgress',
    'progressStateBadgeText'
  ];
  const els = new Map(ids.map(id => [id, mkEl()]));

  let caps = {
    isAndroid: true,
    rootAvailable: false,
    rootManager: '',
    shizukuInstalled: false,
    shizukuRunning: false,
    shizukuPermissionGranted: false,
    gmsCoreInstalled: true,
    targetPackage: 'anddea.youtube',
    targetInstalled: false,
    targetVersion: ''
  };

  const sandbox = {
    STATE: {
      targetMode: 'non-root',
      engineMode: 'local',
      currentApp: { packageName: 'com.google.android.youtube' },
      daemonStatus: { is_android: true, root_available: false, root_installer_available: false, microg_installed: true },
      buildSession: {
        status: 'succeeded',
        path: '/sdcard/Rvext/Output/YouTube-NonRoot.apk',
        outputPackage: 'anddea.youtube',
        patchStats: { applied: 222, skipped: 0, failed: 0 },
        rootMounted: false
      }
    },
    window: {
      RVXNativeBridge: {
        installApk() {},
        installApkSmart() {},
        launchApp() { return true; },
        getInstallCapabilities: () => JSON.stringify(caps),
      }
    },
    document: { getElementById: id => els.get(id) || null },
    hasCurrentBuildResult: () => sandbox.STATE.buildSession.status === 'succeeded' && Boolean(sandbox.STATE.buildSession.path),
    setText: (id, txt) => { const el = els.get(id); if (el) el.textContent = txt; },
    setProgressFocusStage: () => {},
  };

  vm.createContext(sandbox);
  const start = workflowSrc.indexOf('function readInstallCapabilities');
  const end = workflowSrc.indexOf('function getBuildAvailability');
  vm.runInContext(workflowSrc.slice(start, end), sandbox);

  // 1. Non-root standard (no Shizuku, no Root, not installed) -> NO ZIP button, Pasang APK primary, Buka hidden
  sandbox.renderBuildResult();
  assert.equal(els.get('btnResultZip').classList.contains('hidden'), true);
  assert.equal(els.get('btnResultMount').classList.contains('hidden'), true);
  assert.equal(els.get('btnResultInstallApk').classList.contains('hidden'), false);
  assert.equal(els.get('btnResultInstallApk').classList.contains('morphe-pill-sky'), true);
  assert.equal(els.get('btnResultInstallApk').textContent, 'Install APK');
  assert.equal(els.get('btnResultOpenApp').classList.contains('hidden'), true);
  assert.equal(els.get('btnResultShizukuSetup').classList.contains('hidden'), true);

  // 2. Non-root with Shizuku running but unpermitted -> shows Authorize Shizuku prompt
  caps = { ...caps, shizukuInstalled: true, shizukuRunning: true, shizukuPermissionGranted: false };
  sandbox.renderBuildResult();
  assert.equal(els.get('btnResultShizukuSetup').classList.contains('hidden'), false);
  assert.equal(els.get('btnResultShizukuSetup').textContent, 'Authorize Shizuku (Instant Install)');

  // 3. Non-root with Shizuku granted -> Instant Install (Shizuku) primary + system fallback link, still NO ZIP
  caps = { ...caps, shizukuPermissionGranted: true };
  sandbox.renderBuildResult();
  assert.equal(els.get('btnResultInstallApk').textContent, 'Instant Install (Shizuku)');
  assert.equal(els.get('btnResultInstallApk').classList.contains('morphe-pill-sky'), true);
  assert.equal(els.get('btnResultSystemInstaller').classList.contains('hidden'), false);
  assert.equal(els.get('btnResultZip').classList.contains('hidden'), true);

  // 4. Non-root after package becomes installed -> Open App promoted to primary, Install demoted
  caps = { ...caps, targetInstalled: true, targetVersion: '21.13.164' };
  sandbox.renderBuildResult();
  assert.equal(els.get('btnResultOpenApp').classList.contains('hidden'), false);
  assert.equal(els.get('btnResultOpenApp').classList.contains('morphe-pill-sky'), true);
  assert.equal(els.get('btnResultInstallApk').classList.contains('morphe-pill-outline'), true);
  assert.equal(els.get('btnResultInstallApk').textContent, 'Reinstall (Shizuku)');

  // 5. Root mode when Root is unavailable -> Mount APK (Root) hidden, Save ZIP module promoted to primary
  sandbox.STATE.targetMode = 'root';
  sandbox.STATE.buildSession.outputPackage = 'com.google.android.youtube';
  caps = { ...caps, rootAvailable: false, targetInstalled: true };
  sandbox.renderBuildResult();
  assert.equal(els.get('btnResultMount').classList.contains('hidden'), true);
  assert.equal(els.get('btnResultZip').classList.contains('hidden'), false);
  assert.equal(els.get('btnResultZip').classList.contains('morphe-pill-sky'), true);

  // 6. Root mode when Root is available and mounted -> Open App primary, Reinstall (Root) + ZIP secondary
  sandbox.STATE.daemonStatus.root_available = true;
  sandbox.STATE.daemonStatus.root_installer_available = true;
  sandbox.STATE.buildSession.rootMounted = true;
  caps = { ...caps, rootAvailable: true, rootManager: 'Magisk' };
  sandbox.renderBuildResult();
  assert.equal(els.get('btnResultOpenApp').classList.contains('morphe-pill-sky'), true);
  assert.equal(els.get('btnResultMount').classList.contains('hidden'), false);
  assert.equal(els.get('btnResultMount').classList.contains('morphe-pill-outline'), true);
  assert.equal(els.get('btnResultMount').textContent, 'Reinstall (Root)');
  assert.equal(els.get('btnResultZip').classList.contains('hidden'), false);
});

test('Step 8 auto-recovers daemon connection after startup restart and highlights unknown-size consent clearly', async () => {
  const apiSrc = read('web/js/api.js');
  const flowSrc = read('web/js/ui-wizard-flow.js');
  const wizardSrc = read('web/js/ui-wizard.js');
  const daemonMgrSrc = read('android/app/src/main/java/com/rvext/patcher/DaemonManager.kt');

  assert.match(daemonMgrSrc, /waitForDaemonExit\(/);
  assert.match(daemonMgrSrc, /killStaleDaemonProcesses\(/);
  assert.match(apiSrc, /const timeouts = \[2200, 3000, 3500\]/);
  assert.match(flowSrc, /window\.rvxStoragePermissionUpdated = async function/);
  assert.match(flowSrc, /if \(\(!STATE\.daemonOnline \|\| STATE\.engineMode !== 'local'\) && window\.RVX_RUNTIME\?\.allowsNativeBridge && typeof checkDaemonStatus === 'function'\)/);
  assert.match(wizardSrc, /Agree to download notice above first/);
  assert.match(wizardSrc, /is-needs-consent/);

  const consentSmall = { textContent: '' };
  const consentClasses = new Set(['hidden']);
  const consentBox = {
    classList: {
      toggle: (cls, force) => { if (force === undefined) consentClasses.has(cls) ? consentClasses.delete(cls) : consentClasses.add(cls); else if (force) consentClasses.add(cls); else consentClasses.delete(cls); },
      add: cls => consentClasses.add(cls),
      remove: cls => consentClasses.delete(cls),
      contains: cls => consentClasses.has(cls)
    },
    querySelector: sel => (sel === '.unknown-size-consent-copy small' ? consentSmall : null)
  };
  const checkbox = { checked: false };
  const destEl = { textContent: '' };
  const buildBtn = {
    disabled: false,
    title: '',
    classList: { toggle() {} },
    setAttribute() {},
    querySelector: sel => (sel === '.wizard-next-destination' ? destEl : null)
  };
  const noticeClasses = new Set(['hidden']);
  const notice = { textContent: '', classList: { toggle: (cls, f) => f ? noticeClasses.add(cls) : noticeClasses.delete(cls) } };
  const planList = { innerHTML: '' };
  const planWarn = { textContent: '', classList: { toggle() {} } };
  const refreshBtn = { classList: { toggle() {} } };
  const browserPanel = { classList: { toggle() {} } };
  const patchDetails = { innerHTML: '' };
  const compatAlert = { className: '', innerHTML: '', querySelector: () => null };
  const els = new Map([
    ['unknownSizeConsent', consentBox],
    ['checkUnknownSizeConsent', checkbox],
    ['btnWizardStartBuild', buildBtn],
    ['wizardValidationNotice', notice],
    ['downloadPlanList', planList],
    ['downloadPlanWarning', planWarn],
    ['btnRefreshReviewResources', refreshBtn],
    ['browserApkInputPanel', browserPanel],
    ['reviewPatchDetails', patchDetails],
    ['reviewCompatAlert', compatAlert]
  ]);
  const calls = [];
  const sandbox = {
    STATE: {
      wizardStep: 8,
      daemonOnline: false,
      daemonUrl: '',
      engineMode: 'browser',
      wizardStorageValidated: false,
      wizardStorageDraft: {
        workspace: { type: 'path', path: '/storage/emulated/0/Rvext/Workspace' },
        output: { type: 'path', path: '/storage/emulated/0/Rvext/Output' }
      },
      currentApp: { packageName: 'com.google.android.youtube', name: 'YouTube' },
      currentSource: 'morphe',
      sources: [{ id: 'morphe', bundleStatus: 'ready', repository: 'MorpheApp/morphe-patches' }],
      patchTag: 'v2.6.0-dev.13',
      currentVersion: '21.49.127',
      targetMode: 'non-root',
      patches: [{ name: 'GmsCore support' }],
      selectedPatches: new Set(['GmsCore support']),
      buildSession: { status: 'idle' }
    },
    window: { RVX_RUNTIME: { allowsNativeBridge: true } },
    document: { getElementById: id => els.get(id) || null, querySelectorAll: () => [] },
    RVX_UI: {
      buildKey: () => 'yt|morphe|v2.6.0-dev.13|21.49.127|non-root|GmsCore support|/storage/emulated/0/Rvext/Workspace|/storage/emulated/0/Rvext/Output',
      isGms: name => name === 'GmsCore support',
      canStartDownload: (plan, opts) => Boolean(plan && (!(Number(plan.unknownSizeCount) > 0) || opts?.acceptedUnknown))
    },
    RVX_STORAGE: { local: { setItem() {}, getItem: () => null } },
    checkDaemonStatus: async () => {
      calls.push('checkDaemonStatus');
      sandbox.STATE.daemonOnline = true;
      sandbox.STATE.engineMode = 'local';
      return true;
    },
    getBuildAvailability: () => ({
      ready: sandbox.STATE.daemonOnline && sandbox.STATE.engineMode === 'local',
      message: sandbox.STATE.daemonOnline ? '' : 'Build belum tersedia di browser ini.'
    }),
    createLocalPatchPayload: () => ({ package_name: 'com.google.android.youtube' }),
    daemonAuthHeaders: (extra = {}) => extra,
    getSelectedSourceRelease: () => ({ tag_name: 'v2.6.0-dev.13' }),
    fetch: async url => {
      calls.push(url);
      if (url.endsWith('/api/v1/storage/selection')) {
        return { ok: true, json: async () => ({ selection: { workspaceId: 'custom-workspace' } }) };
      }
      return {
        ok: true,
        json: async () => ({
          planId: 'plan-fresh',
          expiresAt: Math.floor(Date.now() / 1000) + 600,
          unknownSizeCount: 1,
          knownDownloadBytes: 24 * 1024 * 1024,
          items: [
            { id: 'bundle', label: 'Bundle patch', state: 'download', downloadBytes: 24 * 1024 * 1024 },
            { id: 'apk', label: 'APK com.google.android.youtube', state: 'required', downloadBytes: null }
          ]
        })
      };
    },
    escapeHtml: s => String(s || ''),
    setText: () => {},
    appendTerminalLog: () => {},
    formatDownloadBytes: b => `${Math.round(b / (1024 * 1024))} MB`,
    renderDownloadPlanItem: (_i, l, d, s) => `<div>${l}:${d}:${s}</div>`,
    savePatchSelectionDraft: () => {}
  };
  vm.createContext(sandbox);
  vm.runInContext(read('web/js/ui-wizard-flow.js'), sandbox);
  const startIdx = wizardSrc.indexOf('function updateWizardBuildValidation');
  const endIdx = wizardSrc.indexOf('function persistWizardConfiguration');
  vm.runInContext(wizardSrc.slice(startIdx, endIdx), sandbox);

  await sandbox.prepareWizardReview();
  assert.equal(calls[0], 'checkDaemonStatus');
  assert.equal(calls[1], '/api/v1/storage/selection');
  assert.equal(calls[2], '/api/v1/downloads/plan');
  assert.equal(sandbox.STATE.wizardStorageValidated, true);
  assert.equal(buildBtn.disabled, true);
  assert.equal(destEl.textContent, 'Agree to download notice above first');
  assert.equal(consentClasses.has('is-needs-consent'), true);
  assert.match(consentSmall.textContent, /APK com\.google\.android\.youtube/);

  checkbox.checked = true;
  assert.equal(sandbox.updateWizardBuildValidation(), true);
  assert.equal(buildBtn.disabled, false);
  assert.equal(destEl.textContent, 'Download & build APK');
});

test('Dependency panel displays per-item progress bar, percentage, and byte counters during APK and dependency downloads', () => {
  const depsSrc = read('web/js/ui-dependencies.js');
  const apkMirrorSrc = read('daemon/src/apkmirror.rs');
  assert.match(apkMirrorSrc, /DOWNLOAD_PROGRESS\|apk\|/);
  assert.match(depsSrc, /function updateDependencyDownloadProgress/);

  const depList = { innerHTML: '' };
  const depBadge = { textContent: '', classList: { remove() {}, add() {} } };
  const els = new Map([
    ['buildDependencyList', depList],
    ['buildDependencyBadge', depBadge]
  ]);
  const sandbox = {
    STATE: {
      buildSession: {
        phase: 'preparing',
        resourcesAllReady: false,
        resources: { apk: 'waiting', java: 'waiting', cli: 'waiting', bundle: 'waiting' },
        downloadProgress: {}
      }
    },
    getActivePatchEngine: () => 'morphe',
    formatDownloadBytes: b => `${(b / (1024 * 1024)).toFixed(1)} MB`,
    escapeHtml: s => String(s || ''),
    setText: () => {},
    appendTerminalLog: () => {},
    document: {
      getElementById: id => els.get(id) || null,
      querySelectorAll: () => []
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(depsSrc, sandbox);

  sandbox.updateDependencyDownloadProgress('apk', 50 * 1024 * 1024, 100 * 1024 * 1024);
  assert.match(depList.innerHTML, /data-dep="apk"/);
  assert.match(depList.innerHTML, /50% · 50\.0 MB \/ 100\.0 MB/);
  assert.match(depList.innerHTML, /style="width:50%"/);

  sandbox.updateDependencyDownloadProgress('jre', 20 * 1024 * 1024, 0);
  assert.match(depList.innerHTML, /data-dep="java"/);
  assert.match(depList.innerHTML, /Downloading · 20\.0 MB/);
  assert.match(depList.innerHTML, /is-indeterminate/);

  sandbox.processDependencyEvent('DEPENDENCY_STATUS|apk|ready|Stock APK ready');
  assert.match(depList.innerHTML, /Verified · 100\.0 MB/);
  assert.match(depList.innerHTML, /style="width:100%"/);
});

test('Optional GitHub Update Notifier defaults off, persists per-app, and prioritizes rate-limit-free GitHub channels', () => {
  const engineSrc = read('web/js/ui-morphe-engine.js');
  const presetSrc = read('web/js/ui-preset.js');
  const morpheSrc = read('web/js/ui-morphe.js');
  const updaterClientJava = read('updater-check-addon/src/app/morphe/extension/jhc/UpdateNetworkClient.java');

  assert.match(engineSrc, /toggleEngineUpdateNotifier/);
  assert.match(presetSrc, /includeUpdateNotifier/);
  assert.match(morpheSrc, /include_update_notifier:\s*STATE\.targetMode === 'non-root'\s*&& STATE\.morpheEngineOptions\?\.includeUpdateNotifier === true/);
  assert.match(morpheSrc, /update_notifier_tag:/);

  // Verify zero-rate-limit channels come strictly BEFORE api.github.com in UpdateNetworkClient.java
  const pCheckStart = updaterClientJava.indexOf('static void performCheck(');
  assert.ok(pCheckStart > 0);
  const pCheckBody = updaterClientJava.slice(pCheckStart, pCheckStart + 1800);
  const idxJson = pCheckBody.indexOf('tryCheckViaUpdateJson');
  const idxAtom = pCheckBody.indexOf('tryCheckViaReleasesAtom');
  const idxApi = pCheckBody.indexOf('tryCheckViaGitHubApi');
  assert.ok(idxJson > 0 && idxAtom > idxJson && idxApi > idxAtom, 'performCheck must prioritize update.json -> releases.atom -> REST API fallback');
  assert.match(updaterClientJava, /KEY_GITHUB_RATE_LIMIT_UNTIL/);

  const sandbox = {
    STATE: {
      currentApp: { name: 'YouTube', packageName: 'com.google.android.youtube' },
      targetMode: 'non-root',
      morpheEngineOptions: { keystoreMode: 'persistent', stripLibs: false, selectedArchs: ['arm64-v8a'], bytecodeMode: 'STRIP_FAST', includeUpdateNotifier: true }
    },
    getActivePatchEngine: () => 'morphe'
  };
  vm.createContext(sandbox);
  vm.runInContext(engineSrc, sandbox);
  assert.match(sandbox.getMorpheEngineSummaryText(), /GitHub Update Notifier/);

  sandbox.STATE.targetMode = 'root';
  assert.doesNotMatch(sandbox.getMorpheEngineSummaryText(), /GitHub Update Notifier/);
});

test('Non-root result flow detects APK signature conflicts and Reseam shares morphe.keystore', () => {
  const workflowSrc = read('web/js/ui-workflow.js');
  const hostSrc = read('android/app/src/main/java/com/rvext/patcher/ReseamHostServer.kt');
  const capsSrc = read('android/app/src/main/java/com/rvext/patcher/InstallCapabilities.kt');
  const reseamSrc = read('daemon/src/reseam_runner.rs');
  assert.match(hostSrc, /KeyStore\.getInstance\(storeType\)/);
  assert.match(hostSrc, /listOf\("BKS", "PKCS12", "JKS"\)/);
  assert.match(hostSrc, /ApkSigner\.Builder/);
  assert.match(reseamSrc, /resolve_existing_or_imported_morphe_keystore/);
  assert.match(capsSrc, /checkApkSignatureCompatibility/);

  const mkEl = () => ({
    textContent: '',
    className: '',
    disabled: false,
    _classes: new Set(['hidden']),
    classList: {
      add(c) { this._owner._classes.add(c); },
      remove(c) { this._owner._classes.delete(c); },
      toggle(c, f) {
        if (f === undefined) {
          if (this._owner._classes.has(c)) this._owner._classes.delete(c);
          else this._owner._classes.add(c);
        } else if (f) this._owner._classes.add(c);
        else this._owner._classes.delete(c);
      },
      contains(c) { return this._owner._classes.has(c); }
    },
    querySelector() { return { textContent: '' }; }
  });
  const els = new Map();
  for (const id of [
    'postPatchHeroCard', 'resultStatsBadge', 'resultPackageNote', 'btnResultSaveApk',
    'btnResultMount', 'btnResultInstallApk', 'btnResultReplaceConflict', 'btnResultShizukuSetup',
    'btnResultZip', 'btnResultOpenApp', 'btnResultSystemInstaller', 'btnWizardRootInstall',
    'btnWizardSaveFile', 'heroMountAlert', 'buildResultPanel', 'buildFailurePanel',
    'btnProgressBackHome', 'screenProgress', 'progressStateBadgeText'
  ]) {
    const el = mkEl();
    el.classList._owner = el;
    els.set(id, el);
  }
  els.get('screenProgress').dataset = {};

  const sandbox = {
    RVX_UI: {
      ownsResult: s => Boolean(s?.status === 'succeeded' && s?.path),
      buildKey: () => 'k'
    },
    STATE: {
      targetMode: 'non-root',
      currentApp: { packageName: 'com.google.android.youtube' },
      daemonStatus: { is_android: true },
      buildSession: {
        status: 'succeeded',
        path: '/sdcard/Rvext/Output/YouTube.RVX.v21.45.90-NonRoot.apk',
        outputPackage: 'anddea.youtube'
      }
    },
    window: {
      RVXNativeBridge: {
        getInstallCapabilities: () => JSON.stringify({
          isAndroid: true, rootAvailable: false, shizukuInstalled: false,
          shizukuRunning: false, shizukuPermissionGranted: false,
          targetInstalled: true, targetVersion: '21.39.525'
        }),
        checkApkSignatureConflict: () => JSON.stringify({
          compatible: false,
          targetInstalled: true,
          installedCertSha256: '40b7780a6d7d36ec',
          apkCertSha256: 'a177349d4e091be2'
        }),
        installApk: () => {},
        replaceConflictingApk: () => {},
        launchApp: () => true
      }
    },
    setText: () => {},
    document: {
      getElementById: id => els.get(id) || null,
      querySelectorAll: () => []
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(workflowSrc, sandbox);
  sandbox.renderBuildResult();

  assert.equal(els.get('btnResultInstallApk').classList.contains('hidden'), true);
  assert.equal(els.get('btnResultReplaceConflict').classList.contains('hidden'), false);
  assert.equal(els.get('btnResultReplaceConflict').textContent, 'Uninstall Old & Install');
  assert.match(els.get('heroMountAlert').textContent, /40b7780a6d/);
  assert.match(els.get('heroMountAlert').textContent, /a177349d4e/);
});

test('Storage containment keeps keystore in Workspace and Output grouped per app without Download copies', () => {
  const patcherSrc = read('daemon/src/patcher.rs');
  const storageSrc = read('daemon/src/api/storage.rs');
  const engineSrc = read('web/js/ui-morphe-engine.js');
  const hostSrc = read('android/app/src/main/java/com/rvext/patcher/ReseamHostServer.kt');

  assert.doesNotMatch(patcherSrc, /APK disalin ke folder Download/);
  assert.match(patcherSrc, /app_output_dir/);
  assert.match(patcherSrc, /write_patch_log_file/);
  assert.match(patcherSrc, /workspace_root\.join\("metadata"\)/);
  assert.match(patcherSrc, /workspace_root\.join\("keystore"\)\.join\("morphe\.keystore"\)/);
  assert.match(storageSrc, /PathBuf::from\("\/sdcard\/Rvext"\)/);
  assert.match(hostSrc, /cleanupEphemeralReseamKeys/);

  const sandbox = {
    STATE: { storageSelection: { workspacePath: '/sdcard/MyCustomDir/Workspace' } }
  };
  vm.createContext(sandbox);
  vm.runInContext(engineSrc, sandbox);
  assert.equal(sandbox.getPersistentKeystorePath(), '/sdcard/MyCustomDir/Workspace/keystore/morphe.keystore');
});

test('Module Maker standardizes *-RVext naming, dynamic module.prop, Play Store Guard, and updater compatibility', () => {
  const mmSrc = read('daemon/src/module_maker.rs');
  const rootSrc = read('daemon/src/root_install.rs');
  const packSrc = read('daemon/src/cli/pack.rs');
  const modApiSrc = read('daemon/src/api/mod.rs');
  const updateYmlSrc = read('.github/workflows/update.yml');
  const javaUpdaterSrc = read('updater-check-addon/src/app/morphe/extension/jhc/UpdateNetworkClient.java');
  const uiMmSrc = read('web/js/ui-module-maker.js');
  const indexHtml = read('web/index.html');
  const navSrc = read('web/js/ui-navigation.js');
  const workflowSrc = read('web/js/ui-workflow.js');

  // 1. Rust Module Maker & root_install alignment
  assert.match(mmSrc, /module_id = format!\("\{\}-RVext"/);
  assert.match(mmSrc, /"YouTube-RVX".to_string\(\)/);
  assert.match(mmSrc, /UPDATE \$TBL SET auto_update=2/);
  assert.match(mmSrc, /ZYGISK_OK/);
  assert.match(mmSrc, /ownership-\$APP\.sql/);
  assert.match(mmSrc, /am force-stop com\.android\.vending/);
  assert.match(mmSrc, /zygisk-detach/);
  assert.match(indexHtml, /Auto Tiered: Zygisk-Detach/);
  assert.match(mmSrc, /app_manifest\.tsv/);
  assert.match(packSrc, /"app_manifest\.tsv"/);
  assert.match(rootSrc, /crate::module_maker::build_module_scripts/);
  assert.match(rootSrc, /RVX_NO_LAUNCH=1/);
  assert.match(modApiSrc, /\/module\/config/);
  assert.match(modApiSrc, /\/module\/candidates/);

  // 2. Updater compatibility for legacy & *-RVext assets
  assert.match(updateYmlSrc, /YouTube\\\.RVX\\\.\.\+\|YouTube-RVext-/);
  const patcherSrc = read('daemon/src/patcher.rs');
  assert.match(patcherSrc, /-RVext-v\{\}-Root\.apk/);
  assert.match(patcherSrc, /-RVext-v\{\}-NonRoot\.apk/);
  assert.match(javaUpdaterSrc, /name\.contains\("rvext"\)/);
  assert.match(javaUpdaterSrc, /genericFallbackUrl/);
  assert.match(javaUpdaterSrc, /\(\?:\^\|\[._-\]\)v\?\(\[0-9\]\+\\\\\.\[0-9\]\+/);

  // 3. UI DOM, navigation & live preview behavior
  assert.match(indexHtml, /id="moduleMakerModal"/);
  assert.match(indexHtml, /id="btnOpenModuleMaker"/);
  assert.match(indexHtml, /id="btnResultCustomizeModule"/);
  assert.match(navSrc, /moduleMakerModal/);
  assert.match(workflowSrc, /btnResultCustomizeModule/);

  const previewEl = { textContent: '' };
  const mkMock = props => ({ ...props, addEventListener: () => {} });
  const elements = new Map([
    ['mmModuleId', mkMock({ value: 'YouTube-RVext' })],
    ['mmModuleName', mkMock({ value: 'YouTube RVext' })],
    ['mmVersion', mkMock({ value: 'v21.45.90' })],
    ['mmVersionSuffix', mkMock({ value: 'R1' })],
    ['mmVersionCode', mkMock({ value: '20261216' })],
    ['mmAuthor', mkMock({ value: 'RVext Patcher' })],
    ['mmDescription', mkMock({ value: '{app} v{version} via {engine}' })],
    ['mmUpdateJsonUrl', mkMock({ value: 'https://raw.githubusercontent.com/Zy0x/YouTube-Revanced/main/update.json' })],
    ['mmPlayStoreMode', mkMock({ value: 'auto' })],
    ['mmExtraExclude', mkMock({ value: 'com.reddit.frontpage' })],
    ['mmIncludeStock', mkMock({ checked: true })],
    ['mmNotifyBoot', mkMock({ checked: true })],
    ['mmAutoLaunch', mkMock({ checked: true })],
    ['mmGenUpdateJson', mkMock({ checked: false })],
    ['mmPropPreview', previewEl],
  ]);
  const sandbox = {
    STATE: {
      currentSource: 'anddea',
      currentTag: 'v5.0.0-dev.2',
      currentSourceFormat: 'reseam',
      buildSession: {
        path: '/sdcard/Rvext/Output/YouTube/YouTube.RVX.v21.45.90-Root.apk',
        package: 'com.google.android.youtube',
        version: '21.45.90'
      }
    },
    window: {},
    document: {
      readyState: 'complete',
      getElementById: id => elements.get(id) || null,
      querySelectorAll: () => [],
      addEventListener: () => {}
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(`${uiMmSrc}\nwindow.updateModulePropPreview();`, sandbox);
  assert.match(previewEl.textContent, /^id=YouTube-RVext$/m);
  assert.match(previewEl.textContent, /^version=v21\.45\.90-R1$/m);
  assert.match(previewEl.textContent, /^versionCode=20261216$/m);
  assert.match(previewEl.textContent, /^description=YouTube v21\.45\.90-R1 via Reseam$/m);
  assert.match(previewEl.textContent, /^updateJson=https:\/\/raw\.githubusercontent\.com/m);
});

test('Module Maker connects on same-origin Android WebView (daemonOnline=true with empty daemonUrl)', async () => {
  const uiMmSrc = read('web/js/ui-module-maker.js');
  const matCss = read('web/css/material3.css');
  assert.match(matCss, /\.mm-sheet-card\s*\{[^}]*display:\s*flex;\s*flex-direction:\s*column;/);
  assert.match(matCss, /\.mm-modal-body\s*\{[^}]*flex:\s*1 1 auto;\s*min-height:\s*0;\s*overflow-y:\s*auto;/);

  const calls = [];
  const listeners = new Map();
  const mkMock = (id, props) => ({
    ...props,
    appendChild: () => {},
    addEventListener: (ev, fn) => listeners.set(`${id}:${ev}`, fn),
    classList: { add: () => {}, remove: () => {}, toggle: () => {} }
  });
  const elements = new Map([
    ['moduleMakerModal', mkMock('moduleMakerModal', {})],
    ['mmCandidatesList', mkMock('mmCandidatesList', { innerHTML: '' })],
    ['mmModuleId', mkMock('mmModuleId', { value: '' })],
    ['mmModuleName', mkMock('mmModuleName', { value: '' })],
    ['mmVersion', mkMock('mmVersion', { value: '' })],
    ['mmVersionSuffix', mkMock('mmVersionSuffix', { value: '' })],
    ['mmVersionCode', mkMock('mmVersionCode', { value: '' })],
    ['mmAuthor', mkMock('mmAuthor', { value: '' })],
    ['mmDescription', mkMock('mmDescription', { value: '' })],
    ['mmUpdateJsonUrl', mkMock('mmUpdateJsonUrl', { value: '' })],
    ['mmPlayStoreMode', mkMock('mmPlayStoreMode', { value: 'auto' })],
    ['mmExtraExclude', mkMock('mmExtraExclude', { value: '' })],
    ['mmIncludeStock', mkMock('mmIncludeStock', { checked: true })],
    ['mmNotifyBoot', mkMock('mmNotifyBoot', { checked: true })],
    ['mmAutoLaunch', mkMock('mmAutoLaunch', { checked: true })],
    ['mmGenUpdateJson', mkMock('mmGenUpdateJson', { checked: false })],
    ['mmPropPreview', mkMock('mmPropPreview', { textContent: '' })],
    ['mmStatusAlert', mkMock('mmStatusAlert', { textContent: '', className: '' })],
    ['btnMmInstallRoot', mkMock('btnMmInstallRoot', { disabled: false })],
    ['btnMmSaveProfile', mkMock('btnMmSaveProfile', { disabled: false })],
  ]);

  let capArg = null;
  const sandbox = {
    STATE: { daemonOnline: true, daemonUrl: '' },
    daemonAuthHeaders: (h = {}) => h,
    fetch: async (url, init = {}) => {
      calls.push({ url, method: init.method || 'GET', body: init.body || null });
      if (url === '/api/v1/module/config' && (!init.method || init.method === 'GET')) {
        return { ok: true, json: async () => ({ config: {}, defaults: { versionCode: 20261216, date: '2026-12-16' } }) };
      }
      if (url === '/api/v1/module/candidates') {
        return { ok: true, json: async () => ({ candidates: [{ path: '/sdcard/Rvext/Output/YouTube/YouTube.RVX.v21.45.90-Root.apk', fileName: 'YouTube.RVX.v21.45.90-Root.apk', package: 'com.google.android.youtube', version: '21.45.90', label: 'YouTube', isRoot: true, hasStockCache: true, bytes: 115008353 }] }) };
      }
      if (url === '/api/v1/module/config' && init.method === 'PUT') {
        return { ok: true, json: async () => ({ success: true }) };
      }
      throw new Error(`Unexpected URL: ${url}`);
    },
    window: {
      RVXNativeBridge: {
        getInstallCapabilities: pkg => {
          capArg = pkg;
          return JSON.stringify({ rootAvailable: true });
        }
      }
    },
    document: {
      readyState: 'complete',
      createElement: () => ({ className: '', type: '', checked: false, textContent: '', addEventListener: () => {}, append: () => {}, appendChild: () => {} }),
      getElementById: id => elements.get(id) || null,
      querySelectorAll: () => [],
      addEventListener: () => {}
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(uiMmSrc, sandbox);
  await sandbox.window.openModuleMakerModal();
  assert.equal(calls.some(c => c.url === '/api/v1/module/candidates'), true);
  assert.equal(elements.get('mmModuleId').value, 'YouTube-RVext');
  assert.equal(capArg, 'com.google.android.youtube');
  assert.match(elements.get('mmPropPreview').textContent, /^id=YouTube-RVext$/m);

  await listeners.get('btnMmSaveProfile:click')();
  assert.equal(calls.some(c => c.url === '/api/v1/module/config' && c.method === 'PUT'), true);
  assert.match(elements.get('mmStatusAlert').textContent, /saved/i);
});

test('Multi-source stock APK downloader resolves Appteka, APKPure, F-Droid, Aptoide, and bounded-timeout APKMirror', () => {
  const apkMirrorSrc = read('daemon/src/apkmirror.rs');
  assert.match(apkMirrorSrc, /appteka\.store\/api\/1\/app\/info/);
  assert.match(apkMirrorSrc, /tapi\.pureapk\.com\/v3\/get_app_his_version/);
  assert.match(apkMirrorSrc, /f-droid\.org\/api\/v1\/packages/);
  assert.match(apkMirrorSrc, /listAppVersions/);
  assert.doesNotMatch(apkMirrorSrc, /USER_AGENT:\s*&str\s*=\s*"APKUpdater"/);
  assert.match(apkMirrorSrc, /METADATA_TIMEOUT/);
  assert.match(apkMirrorSrc, /find_apkmirror_release_url/);

  const wizardFlowCss = read('web/css/wizard-flow.css');
  assert.match(wizardFlowCss, /#screenProgress\.active\s*\{[\s\S]*overflow-y:\s*auto/);
  const depsSrc = read('web/js/ui-dependencies.js');
  assert.doesNotMatch(depsSrc, /'Terhenti'/);
  const apkSrc = read('daemon/src/apk.rs');
  assert.match(apkSrc, /prepare_reseam_split_inputs/);
  assert.match(apkSrc, /STOCK_ARCHIVE_EXTENSIONS/);
});

test('Universal CPU ABI preservation keeps all ABIs when trimming is off or all 4 ABIs are selected', () => {
  const stateSrc = read('web/js/state.js');
  assert.match(stateSrc, /stripLibs:\s*saved\.stripLibs\s*===\s*true/);
  assert.doesNotMatch(stateSrc, /stripLibs:\s*saved\.stripLibs\s*!==\s*false/);
  assert.match(stateSrc, /stripLibs:\s*false,/);

  const engineSrc = read('web/js/ui-morphe-engine.js');
  assert.match(engineSrc, /hasAllCpuArchs/);
  assert.match(engineSrc, /Trim unused CPU architectures/);

  const morpheSrc = read('web/js/ui-morphe.js');
  assert.match(morpheSrc, /allStandard\.every\(a => archs\.includes\(a\)\)\s*\?\s*\[\]\s*:\s*archs/);

  const reseamKt = read('android/app/src/main/java/com/rvext/patcher/ReseamHostServer.kt');
  assert.doesNotMatch(reseamKt, /else Build\.SUPPORTED_ABIS\.toList\(\)/);
  assert.match(reseamKt, /requestedAbis\.isEmpty\(\) \|\| requestedAbis\.containsAll\(allStandardAbis\)/);
  assert.match(reseamKt, /CPU ABI preservation:/);

  const reseamRs = read('daemon/src/reseam_runner.rs');
  assert.match(reseamRs, /pub\(crate\) fn normalize_target_abis/);
});

test('Strict stock vs patched APK isolation, direct custom picker, and automatic redownload controls', () => {
  const apkRs = read('daemon/src/apk.rs');
  assert.match(apkRs, /pub fn detect_patched_apk_marker/);
  assert.match(apkRs, /assets\/reseam\//);
  assert.match(apkRs, /assets\/morphe\//);
  assert.match(apkRs, /cache\.join\("stock"\)/);
  assert.match(apkRs, /cache\.join\("stock"\)\.join\("custom"\)/);
  assert.match(apkRs, /Removed invalid cached stock APK/);
  assert.match(apkRs, /Restoring clean original stock APK from module backup/);
  assert.doesNotMatch(apkRs, /\/sdcard\/Revancify-Xisr\/cache/);

  const downloadsRs = read('daemon/src/api/downloads.rs');
  assert.match(downloadsRs, /force_redownload/);
  assert.match(downloadsRs, /detect_patched_apk_marker/);
  assert.match(downloadsRs, /apkCanRedownload/);

  const morpheJs = read('web/js/ui-morphe.js');
  assert.doesNotMatch(morpheJs, /getInstalledApkInfo/);
  assert.match(morpheJs, /stock_mode:\s*stockMode/);
  assert.match(morpheJs, /force_redownload_stock:\s*forceRedownloadStock/);

  const indexHtml = read('web/index.html');
  assert.match(indexHtml, /id="btnStockModeAuto"/);
  assert.match(indexHtml, /id="btnStockModeCustom"/);
  assert.match(indexHtml, /id="btnRedownloadStockApk"/);
  assert.match(indexHtml, /id="btnCancelRedownloadStock"/);
  assert.match(indexHtml, /id="inputCustomStockApk"/);

  const modelSandbox = {};
  vm.createContext(modelSandbox);
  vm.runInContext(`${read('web/js/ui-model.js')}\nthis.RVX_UI = RVX_UI;`, modelSandbox);
  const { RVX_UI } = modelSandbox;
  assert.equal(RVX_UI.canStartDownload({ items: [{ id: 'apk' }], stockMode: 'custom', apkSource: 'custom-missing' }), false);
  assert.equal(RVX_UI.canStartDownload({ items: [{ id: 'apk' }], stockMode: 'custom', apkSource: 'custom' }), true);
  assert.equal(RVX_UI.canStartDownload({ items: [{ id: 'apk' }], stockMode: 'auto', apkSource: 'redownload' }), true);

  const baseState = {
    currentApp: { packageName: 'com.google.android.youtube' },
    currentSource: 'src',
    patchTag: 'v1.0',
    currentVersion: '21.45.90',
    targetMode: 'root',
    selectedPatches: new Set(['Patch A']),
    selectedOptions: {},
    morpheEngineOptions: {},
    stockApkMode: 'auto',
    customStockApk: null,
    forceRedownloadStock: false
  };
  assert.notEqual(
    RVX_UI.buildKey(baseState),
    RVX_UI.buildKey({ ...baseState, forceRedownloadStock: true })
  );
  assert.notEqual(
    RVX_UI.buildKey(baseState),
    RVX_UI.buildKey({ ...baseState, stockApkMode: 'custom' })
  );
});

test('Security hardening: private keys, TOFU pinning, curated source order, ABI badge, and English logs', () => {
  const reseamKt = read('android/app/src/main/java/com/rvext/patcher/ReseamHostServer.kt');
  assert.match(reseamKt, /fun resolveTofuTrustKeys/);
  assert.match(reseamKt, /reseam-trusted-keys\.json/);
  assert.match(reseamKt, /throw SecurityException\(/);

  const reseamRs = read('daemon/src/reseam_runner.rs');
  assert.match(reseamRs, /ensure_private_file_for_app/);
  assert.doesNotMatch(reseamRs, /ensure_world_readable_file\(pk8\)/);
  assert.doesNotMatch(reseamRs, /ensure_world_readable_file\(ks\)/);
  assert.doesNotMatch(reseamRs, /Menggunakan identitas/);

  const apkMirrorRs = read('daemon/src/apkmirror.rs');
  const apkMirrorIdx = apkMirrorRs.indexOf('scrape_and_download_apkmirror(state, package_name, version, target_file)');
  const apkpureIdx = apkMirrorRs.indexOf('resolve_apkpure_apk(&state.client, package_name, version)');
  const aptoideIdx = apkMirrorRs.indexOf('resolve_aptoide_apk(&state.client, package_name, version)');
  const apptekaIdx = apkMirrorRs.indexOf('resolve_appteka_apk(&state.client, package_name, version, true)');
  assert.ok(apkMirrorIdx > 0 && apkMirrorIdx < apkpureIdx && apkpureIdx < aptoideIdx && aptoideIdx < apptekaIdx);

  const depsJs = read('web/js/ui-dependencies.js');
  assert.match(depsJs, /FAILED_LOG_PATH\|/);
  assert.doesNotMatch(depsJs, /Rekam jejak build disimpan|'Berjalan'|Seluruh resource lolos pemeriksaan/);

  const wizardFlowJs = read('web/js/ui-wizard-flow.js');
  assert.match(wizardFlowJs, /Universal \(4 ABIs\)/);
  assert.match(wizardFlowJs, /plan\?\.apkAbis/);

  const storageRs = read('daemon/src/api/storage.rs');
  assert.match(storageRs, /if name == "stock" && !payload\.all\.unwrap_or\(false\)/);
});

test('Shared patch option keys (e.g. iconType) never leak across patches', () => {
  const optsSrc = read('web/js/ui-patch-options.js');
  const apiSrc = read('web/js/api.js');
  const morpheSrc = read('web/js/ui-morphe.js');
  const daemonMgrSrc = read('android/app/src/main/java/com/rvext/patcher/DaemonManager.kt');
  const hostSrc = read('android/app/src/main/java/com/rvext/patcher/ReseamHostServer.kt');
  assert.doesNotMatch(apiSrc, /STATE\.selectedOptions\[opt\.key\]\s*=\s*opt\.default/);
  assert.match(daemonMgrSrc, /killStaleDaemonProcesses\(workingSu,\s*context\.filesDir\.absolutePath\)/);
  assert.match(hostSrc, /parsePatchOptions\(json\.opt\("options"\),\s*specByName,\s*::emit\)/);

  const shortsPatch = {
    id: 'app.morphe.patches.youtube.shorts.icon',
    name: 'Shorts icon style',
    options: [
      { key: 'iconType', title: 'Shorts icon style', type: 'String', default: 'cairo', presets: [{ label: 'Cairo', value: 'cairo' }, { label: 'Outline', value: 'outline' }] }
    ]
  };
  const overlayPatch = {
    id: 'app.morphe.patches.youtube.player.overlaybuttons.overlayButtonsPatch',
    name: 'Overlay buttons',
    options: [
      { key: 'iconType', title: 'Icon type', type: 'String', default: 'rounded', presets: [{ label: 'Bold', value: 'bold' }, { label: 'Rounded', value: 'rounded' }, { label: 'Thin', value: 'thin' }] }
    ]
  };
  const sandbox = {
    STATE: {
      patches: [shortsPatch, overlayPatch],
      selectedPatches: new Set([shortsPatch.name, overlayPatch.name]),
      selectedOptions: { iconType: 'cairo' },
      selectedOptionsByPatch: {}
    },
    JSON, Object, Array, String, Set, Map, RegExp, console
  };
  vm.createContext(sandbox);
  vm.runInContext(optsSrc, sandbox);

  assert.equal(sandbox.getPatchOptionValue(overlayPatch, overlayPatch.options[0]), 'rounded');
  assert.equal(sandbox.hasPatchOptionOverride(overlayPatch, overlayPatch.options[0]), false);
  sandbox.setPatchOptionValue(overlayPatch, 'iconType', 'bold');
  assert.equal(sandbox.getPatchOptionValue(overlayPatch, overlayPatch.options[0]), 'bold');
  assert.equal(sandbox.getPatchOptionValue(shortsPatch, shortsPatch.options[0]), 'cairo');
  assert.equal(sandbox.hasPatchOptionOverride(overlayPatch, overlayPatch.options[0]), true);
  assert.match(morpheSrc, /hasPatchOptionOverride\(patch,\s*opt\)/);
  assert.match(morpheSrc, /isOptionKeySharedAcrossPatches\(k\)/);
});

test('Reseam SDK preserves Kotlin jvm-default=no-compatibility ABI and unconditional TOFU pinning', () => {
  const sdkGradle = read('android/reseam-sdk/build.gradle');
  assert.match(sdkGradle, /'-jvm-default=no-compatibility'/);
  assert.doesNotMatch(sdkGradle, /'-jvm-default=disable'/);

  const reseamKt = read('android/app/src/main/java/com/rvext/patcher/ReseamHostServer.kt');
  assert.match(reseamKt, /requestedKeys\s*=\s*trustKeys/);
  assert.match(reseamKt, /does not match the source's expected signing key/);

  const reseamRs = read('daemon/src/reseam_runner.rs');
  assert.match(reseamRs, /pub\(crate\)\s+fn\s+ensure_app_owned_path/);
  assert.match(reseamRs, /if !path\.exists\(\)\s*\|\|\s*!path\.starts_with\(owner_ref\)\s*\{\s*return;\s*\}/);

  const patcherRs = read('daemon/src/patcher.rs');
  assert.match(patcherRs, /ensure_app_owned_path\(&published_output/);
  assert.match(patcherRs, /Patch log saved:/);

  const cacheRs = read('daemon/src/api/release_cache.rs');
  assert.match(cacheRs, /ensure_app_owned_path\(&final_path/);

  const daemonMgrKt = read('android/app/src/main/java/com/rvext/patcher/DaemonManager.kt');
  assert.match(daemonMgrKt, /healAppDirOwnershipIfRoot/);
  assert.match(daemonMgrKt, /destroyForcibly\(\)/);

  const hostKt = read('android/app/src/main/java/com/rvext/patcher/ReseamHostServer.kt');
  assert.match(hostKt, /optionDecl\.key\.equals\("iconType",\s*ignoreCase\s*=\s*true\)/);

  const workflowJs = read('web/js/ui-workflow.js');
  assert.match(workflowJs, /Build completed/);
  assert.doesNotMatch(workflowJs, /Dibatalkan/);
});

test('v2.2.23 hardening: DPI resilience, safe-area, >=44px touch targets, PWA offline cache, security & state hygiene', () => {
  const indexHtml = read('web/index.html');
  assert.match(indexHtml, /viewport-fit=cover/);
  assert.doesNotMatch(indexHtml, /user-scalable=no|maximum-scale=1\.0/);
  assert.match(indexHtml, /id="btnWizardFinish"/);
  assert.match(indexHtml, /id="wizardRuntimeNotice"/);
  assert.match(indexHtml, /id="infoAppPackage"/);
  assert.match(indexHtml, /id="infoAppVersion">v2\.2\.\d+</);
  assert.doesNotMatch(indexHtml, /--text-main/);

  const swJs = read('web/sw.js');
  assert.match(swJs, /SHELL_CACHE\s*=\s*'rvx-shell-v2\.2\.\d+'/);
  assert.match(swJs, /ignoreSearch:\s*true/);

  const styleCss = read('web/style.css');
  const editorialCss = read('web/css/editorial.css');
  assert.match(styleCss, /css\/material3\.css\?v=2\.2\.\d+/);
  assert.match(editorialCss, /wizard-flow\.css\?v=2\.2\.\d+/);

  const manifest = JSON.parse(read('web/manifest.json'));
  assert.ok(manifest.icons.every(icon => !String(icon.purpose || '').includes(' ')));

  const m3Css = read('web/css/material3.css');
  assert.match(m3Css, /overflow-x:\s*clip/);
  assert.match(m3Css, /env\(safe-area-inset-bottom/);
  assert.match(m3Css, /min-height:\s*44px/);
  assert.match(m3Css, /prefers-reduced-motion:\s*reduce/);
  assert.match(m3Css, /#screenVersion\.morphe-screen\.active/);
  assert.match(m3Css, /\.patch-curation-tools\.is-search-pinned/);

  const manifestXml = read('android/app/src/main/AndroidManifest.xml');
  assert.match(manifestXml, /android:configChanges="[^"]*density[^"]*fontScale[^"]*"/);
  assert.match(manifestXml, /uiMode/);
  assert.match(manifestXml, /smallestScreenSize/);
  assert.match(manifestXml, /FOREGROUND_SERVICE_DATA_SYNC/);
  assert.match(manifestXml, /PatchForegroundService/);
  assert.match(manifestXml, /com\.rifsxd\.ksunext/);

  const modelA = state();
  modelA.selectedOptionsByPatch = { overlay: { iconType: 'rounded' } };
  const modelB = state();
  modelB.selectedOptionsByPatch = { overlay: { iconType: 'thin' } };
  assert.notEqual(model.buildKey(modelA), model.buildKey(modelB));

  const engineJs = read('web/js/ui-morphe-engine.js');
  assert.match(engineJs, /delete safeOpts\.keystorePassword/);
  assert.match(engineJs, /\/api\/v1\/storage\/upload-keystore/);

  const stateJs = read('web/js/state.js');
  assert.match(stateJs, /keystorePassword:\s*''/);

  const microgJs = read('web/js/ui-microg.js');
  assert.match(microgJs, /getActivePatchEngine/);

  const mmJs = read('web/js/ui-module-maker.js');
  assert.match(mmJs, /validateModuleId/);
  assert.match(mmJs, /savedMatchesCurrentApp/);
  assert.match(mmJs, /STATE\.patchTag/);

  const navJs = read('web/js/ui-navigation.js');
  assert.ok(navJs.indexOf('modalWizardSourceDetails') < navJs.indexOf('modalPatchTagPicker'));
  assert.match(navJs, /resetWizardSourcePickerView/);
});

test('v2.2.24 non-root stock resilience: manual browser handoff, clean installed reuse, and legacy ori backup', () => {
  const apkMirrorRs = read('daemon/src/apkmirror.rs');
  assert.match(apkMirrorRs, /pub fn apkmirror_release_url/);
  assert.match(apkMirrorRs, /fn is_cloudflare_challenge/);
  assert.match(apkMirrorRs, /requires browser verification \(Cloudflare challenge\)/);

  const apkRs = read('daemon/src/apk.rs');
  assert.match(apkRs, /InstalledStock/);
  assert.match(apkRs, /collect_module_ori_candidates/);
  assert.match(apkRs, /format!\("\{\}\.apk", version\)/);

  const downloadsRs = read('daemon/src/api/downloads.rs');
  assert.match(downloadsRs, /directDownloadAvailable/);
  assert.match(downloadsRs, /manualDownloadUrl/);

  const indexHtml = read('web/index.html');
  assert.match(indexHtml, /id="btnOpenManualStockUrl"/);
  assert.match(indexHtml, /id="btnReviewOpenManualStock"/);

  const depsJs = read('web/js/ui-dependencies.js');
  assert.match(depsJs, /btnOpenManualStockUrl/);

  const workflowJs = read('web/js/ui-workflow.js');
  assert.match(workflowJs, /btnOpenManualStockUrl/);

  const wizardFlowJs = read('web/js/ui-wizard-flow.js');
  assert.match(wizardFlowJs, /function getCleanInstalledStockPath/);
  assert.match(wizardFlowJs, /btnReviewOpenManualStock/);
  assert.match(wizardFlowJs, /plan\?\.apkSource === 'installed'/);

  const modelSandbox = {};
  vm.createContext(modelSandbox);
  vm.runInContext(`${read('web/js/ui-model.js')}\nthis.RVX_UI = RVX_UI;`, modelSandbox);
  const { RVX_UI } = modelSandbox;
  const diag = RVX_UI.failureDiagnosis(
    'DEPENDENCY_ERROR|{"dependency":"apk","code":"apk_unavailable","message":"Unavailable","manualDownloadUrl":"https://www.apkmirror.com/apk/google-inc/youtube/youtube-21-13-164-release/"}'
  );
  assert.equal(diag.dependency, 'apk');
  assert.equal(diag.manualDownloadUrl, 'https://www.apkmirror.com/apk/google-inc/youtube/youtube-21-13-164-release/');
  const unsafeDiag = RVX_UI.failureDiagnosis(
    'DEPENDENCY_ERROR|{"dependency":"apk","code":"apk_unavailable","message":"Bad","manualDownloadUrl":"javascript:alert(1)"}'
  );
  assert.equal(unsafeDiag.manualDownloadUrl, '');
});

test('v2.2.25 live non-root fixes: daemon root/non-root hot-switch, accurate labels, and stale draft reset', () => {
  const dmKt = read('android/app/src/main/java/com/rvext/patcher/DaemonManager.kt');
  assert.match(dmKt, /accessModeMismatch/);
  assert.match(dmKt, /hasVerifiedRootAccess = false/);

  const apiJs = read('web/js/api.js');
  assert.match(apiJs, /Local Non-root WebUI/);
  assert.match(apiJs, /Non-root\/native/);

  const morpheJs = read('web/js/ui-morphe.js');
  assert.match(morpheJs, /'nonroot-app':\s*'Non-root app sandbox'/);
  assert.match(morpheJs, /setText\('installedVerText',\s*'Not selected'\)/);

  const presetJs = read('web/js/ui-preset.js');
  assert.match(presetJs, /setText\('presetSelectionStatus',\s*''\)/);

  const baseCss = read('web/css/base.css');
  assert.match(baseCss, /bottom:\s*calc\(96px \+ env\(safe-area-inset-bottom/);
});

test('v2.2.26 in-app stock browser, auto-capture, Share/Open With intent, and Step 8 FAB clearance', () => {
  const browserKt = read('android/app/src/main/java/com/rvext/patcher/StockBrowserActivity.kt');
  assert.match(browserKt, /setDownloadListener/);
  assert.match(browserKt, /allowFileAccess = false/);
  assert.match(browserKt, /EXTRA_DOWNLOADED_FILE_PATH/);
  assert.match(browserKt, /handedOffToMain/);
  assert.doesNotMatch(browserKt, /addJavascriptInterface/);

  const manifestXml = read('android/app/src/main/AndroidManifest.xml');
  assert.match(manifestXml, /android:name="\.StockBrowserActivity"/);
  assert.match(manifestXml, /android:launchMode="singleTask"/);
  assert.match(manifestXml, /android\.intent\.action\.SEND/);
  assert.match(manifestXml, /application\/vnd\.android\.package-archive/);

  const mainKt = read('android/app/src/main/java/com/rvext/patcher/MainActivity.kt');
  assert.match(mainKt, /fun openStockBrowser/);
  assert.match(mainKt, /fun consumePendingSharedStockResult/);
  assert.match(mainKt, /handleIncomingStockIntent/);
  assert.match(mainKt, /importLocalTempStockFile/);
  assert.match(mainKt, /daemonManager\.startDaemon\(\)/);

  const wizardFlowJs = read('web/js/ui-wizard-flow.js');
  assert.match(wizardFlowJs, /openStockBrowser/);
  assert.match(wizardFlowJs, /window\.rvxOnNativeStockImported/);
  assert.match(wizardFlowJs, /window\.rvxOnNativeStockShared/);
  assert.match(wizardFlowJs, /consumePendingSharedStockResult/);

  const m3Css = read('web/css/material3.css');
  assert.match(m3Css, /#wizardStep8 \.wizard-pane-scrollable \{ padding-bottom: 108px; \}/);

  const apkRs = read('daemon/src/apk.rs');
  assert.match(apkRs, /StockSourceKind::ImportedCustom/);
  assert.match(apkRs, /Using verified imported stock APK from cache/);

  const wizardFlowJs2 = read('web/js/ui-wizard-flow.js');
  assert.match(wizardFlowJs2, /plan\?\.apkSource === 'imported'/);
});

test('v2.2.29 Morphe CLI per-patch -O ordering, update-check bundle isolation, and 360px polish', () => {
  const patcherRs = read('daemon/src/patcher.rs');
  assert.match(patcherRs, /pub\(crate\) fn build_morphe_patch_group_args/);
  assert.match(patcherRs, /pub morphe_options: Option<Vec<crate::reseam_runner::ReseamOptionEntry>>/);
  const addonIdx = patcherRs.indexOf('args.push("j-hc Update Check"');
  const primaryExcIdx = patcherRs.indexOf('for exc in &req.excluded_patches');
  assert.ok(primaryExcIdx > 0 && addonIdx > primaryExcIdx);

  const morpheJs = read('web/js/ui-morphe.js');
  assert.match(morpheJs, /morphe_options:\s*bundleFormat !== 'reseam' \? morpheOptions : null/);

  const indexHtml = read('web/index.html');
  assert.match(indexHtml, /btnWizardOpenDashboard[\s\S]*?▤[\s\S]*?Home/);

  const m3Css = read('web/css/material3.css');
  assert.match(m3Css, /#wizardStep5 \.preset-pill-btn \{ padding-left: 5px; padding-right: 5px; font-size: 11px; \}/);
});

test('v2.2.30 Morphe CLI emits -e before scoped -O options per patch', () => {
  const patcherRs = read('daemon/src/patcher.rs');
  const start = patcherRs.indexOf('if let Some(scoped_options) = req.morphe_options.as_deref()');
  const end = patcherRs.indexOf('} else {', start);
  assert.ok(start > 0 && end > start);
  const block = patcherRs.slice(start, end);
  const enableIdx = block.indexOf('args.push("-e".to_string())');
  const optIdx = block.indexOf('format_morphe_option_arg(&entry.key, &entry.value)');
  assert.ok(enableIdx > 0 && optIdx > enableIdx, 'Expected -e <patch> to precede its scoped -O flags');
});

test('v2.2.31 Morphe CLI v2.8.0 SHA-256 pin and cross-mode keystore ownership healing', () => {
  const depsRs = read('daemon/src/dependencies.rs');
  assert.match(depsRs, /CLI_SHA256:\s*&str\s*=\s*"75553a93e8fe8e12032a0e0ce1129191a8acd6e8198362e43dc2611214e5ead0"/);
  const patcherRs = read('daemon/src/patcher.rs');
  assert.match(patcherRs, /morphe-desktop-2\.8\.0-all\.jar/);
  assert.ok((patcherRs.match(/ensure_app_owned_path/g) || []).length >= 5);
  const daemonKt = read('android/app/src/main/java/com/rvext/patcher/DaemonManager.kt');
  assert.match(daemonKt, /\$modPath\/keystore/);
  assert.match(daemonKt, /\$modPath\/\.daemon_token/);
});

test('v2.2.32 universal cross-engine GitHub Update Notifier and DEX-safe tag patching', () => {
  const patcherRs = read('daemon/src/patcher.rs');
  assert.match(patcherRs, /pub update_notifier_tag: Option<String>/);
  assert.match(patcherRs, /fn should_include_update_notifier\(req: &PatchRequest, _is_reseam: bool\)/);
  assert.match(patcherRs, /fn build_update_check_mpp_bytes\(/);
  assert.match(patcherRs, /async fn apply_update_notifier_postpass\(/);
  assert.match(patcherRs, /UPDATE_CHECK_TAG_PLACEHOLDER:\s*&\[u8\]\s*=\s*b"__RVXTAG:~~~~~~~~~~~~~~~~~~~~~~~"/);

  const downloadsRs = read('daemon/src/api/downloads.rs');
  assert.match(downloadsRs, /needs_morphe_runtime\s*=\s*!is_reseam\s*\|\|\s*include_notifier/);
  assert.match(downloadsRs, /Morphe Update-Check Helper/);

  const engineJs = read('web/js/ui-morphe-engine.js');
  assert.match(engineJs, /inputEngineUpdateTag/);
  assert.match(engineJs, /All engines/);
  assert.doesNotMatch(engineJs, /Morphe sources \(\.mpp\) only/);

  const sandbox = {
    STATE: {
      currentApp: { name: 'YouTube', packageName: 'com.google.android.youtube' },
      targetMode: 'non-root',
      morpheEngineOptions: {
        keystoreMode: 'persistent',
        stripLibs: false,
        selectedArchs: ['arm64-v8a'],
        bytecodeMode: 'STRIP_FAST',
        includeUpdateNotifier: true,
        updateNotifierTag: 'R1'
      }
    },
    getActivePatchEngine: () => 'reseam'
  };
  vm.createContext(sandbox);
  vm.runInContext(engineJs, sandbox);
  assert.match(sandbox.getMorpheEngineSummaryText(), /GitHub Update Notifier \(R1\)/);
});

test('v2.2.33 local .mpp/.reseam bundle picker end-to-end wiring and path safety', () => {
  const html = read('web/index.html');
  assert.match(html, /id="inputImportLocalBundleSheet"/);
  assert.match(html, /id="inputWizImportLocalBundle"/);
  assert.match(html, /id="btnWizInspectLocalBundle"/);
  assert.match(html, /accept="\.mpp,\.reseam/);

  const css = read('web/css/wizard-sources.css');
  assert.match(css, /\.local-bundle-picker-btn\s*\{[^}]*min-height:\s*(4[4-9]|[5-9]\d)px/);

  const mainKt = read('android/app/src/main/java/com/rvext/patcher/MainActivity.kt');
  assert.match(mainKt, /it\.contains\("mpp",\s*ignoreCase\s*=\s*true\)/);
  assert.match(mainKt, /it\.contains\("reseam",\s*ignoreCase\s*=\s*true\)/);

  const apiMod = read('daemon/src/api/mod.rs');
  assert.match(apiMod, /\/sources\/import-bundle/);
  assert.match(apiMod, /\/sources\/local-bundle\/inspect/);

  const patcherIo = read('daemon/src/patcher_io.rs');
  assert.match(patcherIo, /LOCAL_BUNDLE_SCHEME:\s*&str\s*=\s*"rvx-local:\/\/"/);
  assert.match(patcherIo, /fn parse_local_bundle_id/);

  const patcherRs = read('daemon/src/patcher.rs');
  assert.match(patcherRs, /is_local_bundle/);

  const stateJs = read('web/js/state.js');
  const storage = new Map();
  const sandbox = {
    window: { RVX_RUNTIME: { isRootWebUI: true } },
    RVX_STORAGE: {
      local: {
        getItem: k => (storage.has(k) ? storage.get(k) : null),
        setItem: (k, v) => storage.set(k, String(v)),
        removeItem: k => storage.delete(k)
      }
    },
    DEFAULT_SOURCES: [],
    extractSupportedApps: patches => {
      const pkgs = new Set();
      patches.forEach(p => (p.compatiblePackages || []).forEach(c => pkgs.add(c.packageName)));
      return Array.from(pkgs).map(packageName => ({ packageName }));
    },
    getAllSupportedApps: () => [{ packageName: 'com.twitter.android' }],
    readPersistedManifestCache: () => ({}),
    writePersistedManifestCache: () => {},
    console
  };
  vm.createContext(sandbox);
  vm.runInContext(stateJs, sandbox);
  const src = sandbox.addLocalBundleSource({
    id: 'patches-3-14-0-255180998631',
    bundleUrl: 'rvx-local://patches-3-14-0-255180998631.mpp',
    format: 'morphe',
    name: 'Piko Fixed',
    fileName: 'patches-3.14.0-dev.2-fixed.mpp',
    size: 8061621,
    sha256: '255180998631520a765e02afedf61ea77b701a8f054a627fba36ca94ce138d8b',
    patches: [{ name: 'NewX: Remove ads', use: true, compatiblePackages: [{ packageName: 'com.twitter.android', versions: ['12.54.3-prod.01'] }] }]
  });
  assert.equal(src.isLocalBundle, true);
  assert.equal(src.bundleStatus, 'ready');
  assert.equal(src.badge, 'Local');
  const stateObj = vm.runInContext('STATE', sandbox);
  assert.equal(stateObj.sourceReleases[src.id][0].tag_name, 'local');
  assert.equal(stateObj.sourceReleases[src.id][0].assets[0].browser_download_url, src.bundleUrl);
  assert.equal(stateObj.sourceManifestStatus[src.id].status, 'ready');
  assert.equal(stateObj.sourceManifestStatus[src.id].packageNames.has('com.twitter.android'), true);
});

test('v2.2.33 per-source local bundle override and optional hideCompatDialog (default off)', () => {
  const html = read('web/index.html');
  assert.match(html, /id="tagLocalBundleBar"/);
  assert.match(html, /id="inputTagImportLocalBundle"/);
  assert.match(html, /id="btnTagInspectLocalBundle"/);
  assert.match(html, /id="wizardSourceDetailsLocalCard"/);
  assert.match(html, /id="inputDetailsImportLocalBundle"/);
  assert.match(html, /id="btnDetailsInspectLocalBundle"/);

  const css = read('web/css/wizard-sources.css');
  assert.match(css, /\.btn-tag-remove-local\s*\{[^}]*min-height:\s*(4[4-9]|[5-9]\d)px/);
  assert.match(css, /\.btn-tag-remove-local\s*\{[^}]*min-width:\s*(4[4-9]|[5-9]\d)px/);

  const apiMod = read('daemon/src/api/mod.rs');
  assert.match(apiMod, /\/sources\/local-bundle\/delete/);

  const localRs = read('daemon/src/api/local_bundle.rs');
  assert.match(localRs, /val\s*\.get\("patches"\)/);
  assert.match(localRs, /java_command\(&java_bin\)/);

  const axmlRs = read('daemon/src/axml_compat.rs');
  assert.match(axmlRs, /fn cap_android_manifest_sdk/);
  assert.match(axmlRs, /fn rewrite_apk_manifest_preserving_alignment/);
  assert.match(axmlRs, /16384/);

  const patcherRs = read('daemon/src/patcher.rs');
  assert.match(patcherRs, /pub hide_compat_dialog: bool/);
  assert.match(patcherRs, /fn should_hide_compat_dialog/);
  assert.match(patcherRs, /apply_hide_compat_dialog_postpass/);

  const daemonKt = read('android/app/src/main/java/com/rvext/patcher/DaemonManager.kt');
  assert.match(daemonKt, /RVX_DEVICE_SDK_INT/);

  const hostKt = read('android/app/src/main/java/com/rvext/patcher/ReseamHostServer.kt');
  assert.match(hostKt, /path == "\/apk\/resign"/);
  assert.match(hostKt, /localBundleFileNames/);

  const morpheJs = read('web/js/ui-morphe.js');
  assert.match(morpheJs, /hide_compat_dialog:\s*STATE\.morpheEngineOptions\?\.hideCompatDialog === true/);
  assert.match(morpheJs, /const isLocalRelease =/);

  const stateJs = read('web/js/state.js');
  const registryJs = read('web/js/api-registry.js');
  const storage = new Map();
  let persistedManifests = {};
  const sandbox = {
    window: { RVX_RUNTIME: { isRootWebUI: true } },
    RVX_STORAGE: {
      local: {
        getItem: k => (storage.has(k) ? storage.get(k) : null),
        setItem: (k, v) => storage.set(k, String(v)),
        removeItem: k => storage.delete(k)
      }
    },
    extractSupportedApps: patches => {
      const pkgs = new Set();
      patches.forEach(p => (p.compatiblePackages || []).forEach(c => pkgs.add(c.packageName)));
      return Array.from(pkgs).map(packageName => ({ packageName }));
    },
    getAllSupportedApps: () => [{ packageName: 'com.google.android.youtube' }],
    readPersistedManifestCache: () => persistedManifests,
    writePersistedManifestCache: v => { persistedManifests = v; },
    console
  };
  vm.createContext(sandbox);
  vm.runInContext(stateJs, sandbox);
  vm.runInContext(registryJs, sandbox);
  const stateObj = vm.runInContext('STATE', sandbox);
  assert.equal(stateObj.morpheEngineOptions.hideCompatDialog, false);

  stateObj.sources = [{
    id: 'anddea',
    name: 'Anddea Patches',
    repository: 'anddea/revanced-patches',
    bundleAssetPattern: '*.reseam,*.mpp',
    reseamPublicKey: 'a'.repeat(64),
    isPreinstalled: true,
    isDefault: true
  }];
  stateObj.sourceReleases.anddea = [{
    tag_name: 'v5.0.0-dev.1',
    prerelease: true,
    draft: false,
    assets: [{ name: 'rvx-patches.reseam', browser_download_url: 'https://example.invalid/rvx.reseam' }]
  }];
  const entry = sandbox.attachLocalBundleToSource('anddea', {
    id: 'anddea-2151-abcdef123456',
    bundleUrl: 'rvx-local://anddea-2151-abcdef123456.reseam',
    format: 'reseam',
    name: 'Anddea 21.51.370',
    fileName: 'anddea-21.51.370.reseam',
    size: 28000000,
    sha256: 'b'.repeat(64),
    publicKey: 'c'.repeat(64),
    inspected: true,
    patches: [{
      id: 'app.morphe.patches.youtube.ads.hideAds',
      name: 'Hide ads',
      hidden: false,
      enabled_by_default: true,
      compatibility: { kind: 'packages', packages: [{ package: 'com.google.android.youtube', versions: ['21.51.370'] }] }
    }]
  });
  assert.equal(entry.tag, 'local:anddea-2151-abcdef123456');
  assert.equal(stateObj.sourceReleases.anddea.length, 2);
  assert.equal(stateObj.sourceReleases.anddea[0].tag_name, entry.tag);
  assert.equal(stateObj.sourceReleases.anddea[0].isLocalBundle, true);
  assert.equal(stateObj.sourceReleases.anddea[0].reseamPublicKey, 'c'.repeat(64));
  assert.equal(stateObj.sourceReleases.anddea[1].tag_name, 'v5.0.0-dev.1');

  const desc = sandbox.resolveSourceManifestDescriptor(stateObj.sources[0], entry.tag);
  assert.equal(desc.localBundleUrl, entry.bundleUrl);
  assert.equal(desc.releaseManifestUrl, '');
  const asset = sandbox.sourceReleaseBundleAsset(stateObj.sources[0], stateObj.sourceReleases.anddea[0]);
  assert.equal(asset.browser_download_url, entry.bundleUrl);
  assert.equal(sandbox.getReleaseEngineFormat(stateObj.sources[0], stateObj.sourceReleases.anddea[0]), 'reseam');
  assert.equal(sandbox.refreshSourceBundleAvailability(stateObj.sources[0], entry.tag), entry.bundleUrl);
  assert.equal(sandbox.isLocalBundleUrlReferenced(entry.bundleUrl), true);

  // Removing reverts cleanly without deleting upstream releases.
  const removed = sandbox.removeLocalBundleFromSource('anddea', entry.id);
  assert.equal(removed.id, entry.id);
  assert.equal(sandbox.getLocalBundlesForSource('anddea').length, 0);
  assert.equal(sandbox.isLocalBundleUrlReferenced(entry.bundleUrl), false);
  assert.equal(stateObj.sourceReleases.anddea.length, 1);
  assert.equal(stateObj.sourceReleases.anddea[0].tag_name, 'v5.0.0-dev.1');

  // Verify Engine Options toggle summary (default off -> on).
  const engineJs = read('web/js/ui-morphe-engine.js');
  const engBox = {
    STATE: { targetMode: 'non-root', morpheEngineOptions: { keystoreMode: 'persistent', stripLibs: false, selectedArchs: ['arm64-v8a'], includeUpdateNotifier: false, hideCompatDialog: false } },
    getActivePatchEngine: () => 'reseam',
    escapeHtml: s => String(s ?? ''),
    RVX_STORAGE: { local: { setItem: () => {} } },
    syncAllSummaries: () => {},
    document: { getElementById: () => null },
    console
  };
  vm.createContext(engBox);
  vm.runInContext(engineJs, engBox);
  assert.doesNotMatch(engBox.getMorpheEngineSummaryText(), /Hide compat dialog/);
  engBox.STATE.morpheEngineOptions.hideCompatDialog = true;
  assert.match(engBox.getMorpheEngineSummaryText(), /Hide compat dialog/);
  assert.equal(engBox.hasCustomEngineOptions(engBox.STATE.morpheEngineOptions), true);
});

test('v2.2.33 review regressions: local override key isolation, prefetch cache guard, orphan cleanup, and resign safety', async () => {
  const stateJs = read('web/js/state.js');
  const registryJs = read('web/js/api-registry.js');
  const wizardSourcesJs = read('web/js/ui-wizard-sources.js');
  const sourceDetailsJs = read('web/js/ui-source-details.js');
  const reseamRs = read('daemon/src/reseam_runner.rs');
  const hostKt = read('android/app/src/main/java/com/rvext/patcher/ReseamHostServer.kt');

  assert.match(wizardSourcesJs, /if \(release\?\.isLocalBundle && !ready\)/);
  assert.match(wizardSourcesJs, /btn-tag-inspect-local/);
  assert.match(sourceDetailsJs, /renderStep2ChannelSection/);
  assert.match(reseamRs, /ensure_private_file_for_app\(&ks,/);
  assert.match(reseamRs, /"ephemeral":\s*ks_mode == "ephemeral"/);
  assert.match(reseamRs, /timeout\(Duration::from_secs\(10 \* 60\)\)/);
  assert.match(hostKt, /Compatibility dialog patch cannot re-sign with Ephemeral keystore mode/);

  const storage = new Map();
  let persistedManifests = {};
  const sandbox = {
    window: { RVX_RUNTIME: { isRootWebUI: true } },
    RVX_STORAGE: {
      local: {
        getItem: k => (storage.has(k) ? storage.get(k) : null),
        setItem: (k, v) => storage.set(k, String(v)),
        removeItem: k => storage.delete(k)
      }
    },
    DEFAULT_SOURCES: [],
    daemonAuthHeaders: () => ({}),
    extractSupportedApps: patches => {
      const pkgs = new Set();
      patches.forEach(p => (p.compatiblePackages || []).forEach(c => pkgs.add(c.packageName)));
      return Array.from(pkgs).map(packageName => ({ packageName }));
    },
    getAllSupportedApps: () => [{ packageName: 'com.google.android.youtube' }],
    readPersistedManifestCache: () => persistedManifests,
    writePersistedManifestCache: v => { persistedManifests = v; },
    fetch: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ inspected: false, patches: [], message: 'Java runtime not ready' })
    }),
    console
  };
  vm.createContext(sandbox);
  vm.runInContext(stateJs, sandbox);
  vm.runInContext(registryJs, sandbox);
  const stateObj = vm.runInContext('STATE', sandbox);
  stateObj.daemonOnline = true;
  stateObj.daemonUrl = '';
  stateObj.sources = [{
    id: 'anddea',
    name: 'Anddea Patches',
    repository: 'anddea/revanced-patches',
    bundleAssetPattern: '*.reseam,*.mpp',
    reseamPublicKey: 'a'.repeat(64),
    isPreinstalled: true,
    isDefault: true
  }];
  stateObj.patchTag = 'v5.0.0-dev.1';
  stateObj.sourceReleases.anddea = [{
    tag_name: 'v5.0.0-dev.1',
    prerelease: true,
    draft: false,
    assets: [{ name: 'rvx-patches.reseam', browser_download_url: 'https://example.invalid/rvx.reseam' }]
  }];
  const upstreamPatches = [{ name: 'Upstream patch', use: true }];
  stateObj.sourceManifestCache.anddea = upstreamPatches;
  stateObj.sourceManifestCacheKey.anddea = 'release:anddea/revanced-patches@v5.0.0-dev.1';
  stateObj.sourceManifestStatus.anddea = { status: 'ready', packageNames: new Set(['com.google.android.youtube']), loading: false };

  // 1) Local override reseamPublicKey must NOT overwrite upstream sourceConfig.reseamPublicKey.
  const localEntry = sandbox.attachLocalBundleToSource('anddea', {
    id: 'anddea-custom-1234567890ab',
    bundleUrl: 'rvx-local://anddea-custom-1234567890ab.reseam',
    format: 'reseam',
    name: 'Anddea Local',
    fileName: 'anddea-custom.reseam',
    size: 1000,
    sha256: 'b'.repeat(64),
    publicKey: 'c'.repeat(64),
    inspected: true,
    patches: [{ id: 'p1', name: 'Local patch', hidden: false, enabled_by_default: true }]
  });
  const localDesc = sandbox.resolveSourceManifestDescriptor(stateObj.sources[0], localEntry.tag);
  const localArr = [{ name: 'Local patch', use: true }];
  Object.defineProperty(localArr, '_reseamBundle', { value: { publicKey: 'c'.repeat(64) }, enumerable: false });
  sandbox.commitResolvedManifest(stateObj.sources[0], localDesc, localArr, localEntry.tag, localEntry.tag, 'local-bundle', 'ready');
  assert.equal(stateObj.sources[0].reseamPublicKey, 'a'.repeat(64));

  // 2) Failed background prefetch of an uninspected local override must NOT wipe upstream cache.
  stateObj.sourceManifestCache.anddea = upstreamPatches;
  stateObj.sourceManifestCacheKey.anddea = 'release:anddea/revanced-patches@v5.0.0-dev.1';
  stateObj.sourceManifestStatus.anddea = { status: 'ready', packageNames: new Set(['com.google.android.youtube']), loading: false };
  const uninspected = sandbox.attachLocalBundleToSource('anddea', {
    id: 'local-mpp-abcdef123456',
    bundleUrl: 'rvx-local://local-mpp-abcdef123456.mpp',
    format: 'morphe',
    name: 'Local MPP',
    fileName: 'local.mpp',
    size: 1000,
    sha256: 'd'.repeat(64),
    inspected: false,
    patches: []
  });
  const res = await sandbox.loadSourceManifest(stateObj.sources[0], true, uninspected.tag);
  assert.equal(res, null);
  assert.equal(stateObj.sourceManifestCache.anddea, upstreamPatches);
  assert.equal(stateObj.sourceManifestStatus.anddea.status, 'ready');

  // 3) Standalone local source preserves publicKey & bundleVersion and queues orphan cleanup on delete.
  const standalone = sandbox.addLocalBundleSource({
    id: 'solo-bundle-112233445566',
    bundleUrl: 'rvx-local://solo-bundle-112233445566.reseam',
    format: 'reseam',
    name: 'Solo Reseam',
    fileName: 'solo.reseam',
    size: 2000,
    sha256: 'e'.repeat(64),
    publicKey: 'f'.repeat(64),
    bundleVersion: '5.0.0',
    patches: [{ name: 'Solo patch', use: true }]
  });
  assert.equal(standalone.reseamPublicKey, 'f'.repeat(64));
  assert.equal(standalone.bundleVersion, '5.0.0');
  assert.equal(stateObj.sourceReleases[standalone.id][0].reseamPublicKey, 'f'.repeat(64));
  sandbox.deleteCustomSource(standalone.id);
  assert.deepEqual(Array.from(sandbox.drainOrphanedLocalBundleUrls()), ['rvx-local://solo-bundle-112233445566.reseam']);
});

test('v2.2.34 full UI/UX audit: clean local labels, searchable sources, home filter, localization, and active-release guard', () => {
  const webRoot = path.join(root, 'web');
  const indexHtml = fs.readFileSync(path.join(webRoot, 'index.html'), 'utf8');
  const styleCss = fs.readFileSync(path.join(webRoot, 'style.css'), 'utf8');
  const m3Css = fs.readFileSync(path.join(webRoot, 'css', 'material3.css'), 'utf8');
  const apiRegistry = fs.readFileSync(path.join(webRoot, 'js', 'api-registry.js'), 'utf8');
  const uiWizard = fs.readFileSync(path.join(webRoot, 'js', 'ui-wizard.js'), 'utf8');
  const uiWizardSources = fs.readFileSync(path.join(webRoot, 'js', 'ui-wizard-sources.js'), 'utf8');
  const uiSourceDetails = fs.readFileSync(path.join(webRoot, 'js', 'ui-source-details.js'), 'utf8');
  const uiMorpheEngine = fs.readFileSync(path.join(webRoot, 'js', 'ui-morphe-engine.js'), 'utf8');
  const uiDashboard = fs.readFileSync(path.join(webRoot, 'js', 'ui-dashboard.js'), 'utf8');
  const uiWizardFlow = fs.readFileSync(path.join(webRoot, 'js', 'ui-wizard-flow.js'), 'utf8');

  // 1) formatReleaseDisplayTag strips synthetic local hashes and formats real versions cleanly.
  const ctx = vm.createContext({ window: {}, document: { getElementById: () => null }, STATE: { authToken: '' } });
  vm.runInContext(apiRegistry, ctx);
  assert.equal(ctx.formatReleaseDisplayTag({ isLocalBundle: true, tag_name: 'local:anddea-rvx-patches-5-0-0-yt2-b538eafb32a1', bundleVersion: '5.0.0-yt2' }), 'v5.0.0-yt2 (Local)');
  assert.equal(ctx.formatReleaseDisplayTag({ isLocalBundle: true, tag_name: 'local:custom-bundle-123456abcdef', name: 'My Custom' }), 'My Custom (Local)');
  assert.equal(ctx.formatReleaseDisplayTag({ isLocalBundle: true, tag_name: 'local:patches-5-0-0-123456abcdef', localBundleFileName: 'patches-5.0.0.mpp' }), 'patches-5.0.0 (Local)');
  assert.equal(ctx.formatReleaseDisplayTag({ tag_name: 'v2.9.0-dev.9' }), 'v2.9.0-dev.9');
  assert.equal(ctx.formatReleaseDisplayTag(null, 'local:anddea-rvx-patches-5-0-0-b538eafb32a1'), 'anddea-rvx-patches-5-0-0 (Local)');
  assert.equal(ctx.formatReleaseDisplayTag(null, ''), '—');

  // 2) Localization: zero leftover Indonesian UI labels checked in audit.
  const apiJs = fs.readFileSync(path.join(webRoot, 'js', 'api.js'), 'utf8');
  const uiMicrog = fs.readFileSync(path.join(webRoot, 'js', 'ui-microg.js'), 'utf8');
  const uiMorphe = fs.readFileSync(path.join(webRoot, 'js', 'ui-morphe.js'), 'utf8');
  assert.doesNotMatch(apiRegistry, /textContent\s*=\s*'Tamu'/);
  assert.match(apiRegistry, /textContent\s*=\s*'Guest'/);
  assert.doesNotMatch(apiJs, /label:\s*'Stabil'/);
  assert.doesNotMatch(uiMorphe, /'Stabil'/);
  assert.doesNotMatch(uiSourceDetails, /'Stabil'/);
  assert.doesNotMatch(uiMicrog, /Membuka\s/);
  assert.doesNotMatch(uiSourceDetails, /`Pilihan:/);
  assert.match(uiSourceDetails, /`Options:/);
  assert.doesNotMatch(uiWizard, /option\(s\)/);
  assert.doesNotMatch(uiWizardSources, /source\(s\)/);
  assert.doesNotMatch(uiWizardFlow, /Created during build[\s\S]*Prepared during build/);
  assert.match(uiMorphe, /infoTagLabel[\s\S]*formatReleaseDisplayTag/);
  assert.match(uiMorphe, /notes-release-tag">\$\{escapeHtml\(releaseLabel\)\}/);
  assert.match(uiMorpheEngine, /toggleEngineUpdateNotifier[\s\S]*engine-toggle-desc/);
  assert.match(indexHtml, /id="homeFilterBar" role="group"/);
  assert.match(m3Css, /\.morphe-switch \.morphe-switch-slider::before[\s\S]*translateY\(-50%\)/);
  assert.match(m3Css, /#infoModal \.source-detail-row[\s\S]*justify-content:\s*space-between/);
  assert.match(m3Css, /#screenHome \.home-filter-bar[\s\S]*width:\s*fit-content/);
  assert.match(uiWizard, /replace\(\/\\s\*\\\(Local\\\)\$\/i,\s*''\)/);
  assert.match(uiWizardFlow, /\/<wbr>/);
  const daemonManagerKt = fs.readFileSync(path.join(root, 'android', 'app', 'src', 'main', 'java', 'com', 'rvext', 'patcher', 'DaemonManager.kt'), 'utf8');
  assert.match(daemonManagerKt, /lastUpdateTime/);

  // 3) Structural UI/UX audit fixes are wired.
  assert.match(indexHtml, /class="wizard-brand home-brand"/);
  assert.match(indexHtml, /id="homeFilterBar"/);
  assert.match(indexHtml, /id="inputSearchSourcesModal"/);
  assert.match(indexHtml, /id="infoAppVersion">v2\.2\.\d+</);
  assert.match(styleCss, /Version:\s*2\.2\.\d+/);
  assert.match(m3Css, /\.version-best-label\.is-installed/);
  assert.match(m3Css, /\.engine-toggle-stacked/);
  assert.match(m3Css, /#sourcesModal \.morphe-sources-list/);
  assert.match(m3Css, /#wizardStep5 \.patch-view-filters/);
  assert.match(uiWizard, /class="version-best-label is-installed"/);
  assert.doesNotMatch(uiWizard, /color:#4ade80/);
  assert.match(uiMorpheEngine, /engine-toggle-stacked/);
  assert.match(uiWizardSources, /alreadyActiveReady/);
  assert.match(uiDashboard, /is-hydrating-saved/);
});

test('v2.2.35 live-device critical fixes: stale root daemon, local Source Details, 360dp grid overflow, zero raw local leaks & complete localization', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

  const daemonManager = read('android/app/src/main/java/com/rvext/patcher/DaemonManager.kt');
  const uiSourceDetails = read('web/js/ui-source-details.js');
  const uiWizardSources = read('web/js/ui-wizard-sources.js');
  const uiWizard = read('web/js/ui-wizard.js');
  const uiDashboard = read('web/js/ui-dashboard.js');
  const uiMorphe = read('web/js/ui-morphe.js');
  const uiMorpheEngine = read('web/js/ui-morphe-engine.js');
  const apiJs = read('web/js/api.js');
  const apiReleases = read('web/js/api-releases.js');
  const appJs = read('web/app.js');
  const patchRs = read('daemon/src/api/patch.rs');
  const storageRs = read('daemon/src/api/storage.rs');
  const wizardSelCss = read('web/css/wizard-selection.css');
  const wizardSrcCss = read('web/css/wizard-sources.css');
  const m3Css = read('web/css/material3.css');
  const indexHtml = read('web/index.html');
  const styleCss = read('web/style.css');
  const swJs = read('web/sw.js');

  // 1) Stale root daemon restart on same-version APK upgrade / new process bridge + atomic web asset extraction
  assert.match(daemonManager, /last_native_libdir/);
  assert.match(daemonManager, /last_apk_update_time/);
  assert.match(daemonManager, /val staleApkOrBridge = \(process == null\)/);
  assert.match(daemonManager, /val tmpDir = File\(context\.filesDir, "web\.tmp"\)/);

  // 2) Source Details must never fetch local:<slug>-<hash> from raw.githubusercontent.com
  assert.match(uiSourceDetails, /const isLocalLatest = Boolean\(latest\?\.isLocalBundle \|\| String\(tag\)\.startsWith\('local:'\)\)/);
  assert.match(uiSourceDetails, /Local bundle patches are not loaded yet/);
  assert.match(uiSourceDetails, /formatReleaseDisplayTag\(matchedRel, selected\)/);
  assert.doesNotMatch(uiSourceDetails, /status\.textContent = selected \? `Selected release: \$\{selected\}`/);

  // 3) 360dp horizontal overflow fix on Source Details & Sources modal Version collision fix
  assert.match(wizardSelCss, /\.source-details-panel\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  assert.match(wizardSrcCss, /\.source-local-override-item\s*\{[^}]*flex-wrap:\s*wrap/);
  assert.match(wizardSrcCss, /\.source-details-local-card \.local-bundle-picker-btn\s*\{[^}]*box-sizing:\s*border-box/);
  assert.match(m3Css, /#sourcesModal \.source-info-row\s*\{[^}]*gap:\s*14px/);
  assert.match(m3Css, /#screenHome \.home-filter-row/);
  assert.match(m3Css, /#screenHome \.home-filter-row \.wizard-app-count\s*\{[^}]*width:\s*auto\s*!important/);
  assert.match(m3Css, /html\[data-rvx-theme="light"\] #screenHome \.btn-card-edit/);
  assert.match(m3Css, /\.morphe-bottom-dock,\s*#screenHome \.morphe-bottom-dock\s*\{[^}]*!important/);

  // 4) Cleaner, simpler labels & consistent comma-formatted counts
  assert.match(uiDashboard, /toLocaleString\('en-US'\)/);
  assert.match(uiMorphe, /appsCount\.toLocaleString\('en-US'\)/);
  assert.match(uiWizard, /entry\.partial \? 'Cached'/);
  assert.doesNotMatch(uiWizard, /entry\.partial \? 'Partial'/);
  assert.match(apiJs, /On-device \(Root\)/);
  assert.match(apiJs, /fmtOptTag\(latestPre/);
  assert.match(uiWizardSources, /Local file · \$\{rel\.localBundlePatchCount\}/);

  // 5) Complete English localization across WebUI & Rust daemon
  assert.doesNotMatch(appJs, /'Tamu'/);
  assert.doesNotMatch(apiReleases, /GitHub membatasi permintaan sementara/);
  assert.doesNotMatch(apiJs, /Bukan RVX Root WebUI/);
  assert.doesNotMatch(uiMorpheEngine, /kunci\.keystore/);
  assert.doesNotMatch(patchRs, /Payload JSON modul tidak valid/);
  assert.doesNotMatch(storageRs, /Lokasi tersimpan/);

  // 6) Version synced to 2.2.38 (updated from 2.2.35 on patch bump)
  assert.match(indexHtml, /id="infoAppVersion">v2\.2\.38</);
  assert.match(styleCss, /Version:\s*2\.2\.38/);
  assert.match(swJs, /rvx-shell-v2\.2\.38/);
  assert.match(read('daemon/Cargo.toml'), /version = "2\.2\.38"/);
  assert.match(read('android/app/build.gradle'), /versionName "2\.2\.38"/);
});

test('v2.2.36 atomic web swap, stable Step 2 order, 360dp version wrap, safe hydration & final English strings', () => {
  const daemonManager = read('android/app/src/main/java/com/rvext/patcher/DaemonManager.kt');
  const releasesRs = read('daemon/src/api/releases.rs');
  const apiReleases = read('web/js/api-releases.js');
  const uiDashboard = read('web/js/ui-dashboard.js');
  const uiWizard = read('web/js/ui-wizard.js');
  const uiMorphe = read('web/js/ui-morphe.js');
  const apiJs = read('web/js/api.js');
  const indexHtml = read('web/index.html');
  const m3Css = read('web/css/material3.css');

  // 1) Remaining Indonesian strings eliminated in daemon and WebUI
  assert.doesNotMatch(releasesRs, /GitHub membatasi permintaan sementara/);
  assert.match(releasesRs, /"error": "GitHub is temporarily rate-limiting requests\.", "rate_limited": true/);
  assert.doesNotMatch(apiReleases, /Sebagian · limit API/);
  assert.match(apiReleases, /Cached · API limit \(\$\{summary\.retryAfterSec \|\| 60\}s\)/);

  // 2) Atomic backup-and-swap web asset extraction in DaemonManager.kt
  assert.match(daemonManager, /val backupDir = File\(context\.filesDir, "web\.old"\)/);
  assert.match(daemonManager, /webDir\.renameTo\(backupDir\)/);
  assert.match(daemonManager, /backupDir\.renameTo\(webDir\)/);

  // 3) Step 2 source picker freezes order on background updates & breaks ties by isDefault
  const makeItem = () => ({
    className: '',
    dataset: {},
    style: {},
    innerHTML: '',
    textContent: '',
    disabled: false,
    children: [],
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    setAttribute() {},
    appendChild(child) { this.children.push(child); return child; },
    addEventListener() {},
    querySelector() { return null; }
  });
  const grid = {
    _html: '',
    children: [],
    get innerHTML() { return this._html; },
    set innerHTML(val) { this._html = val; if (!val) this.children = []; },
    appendChild(c) { this.children.push(c); return c; }
  };
  const srcA = {
    id: 'anddea',
    name: 'Anddea Patches',
    isDefault: true,
    bundleStatus: 'ready',
    catalogRelease: { tag_name: 'v5.0.0', published_at: '2027-01-02T10:00:00Z' }
  };
  const srcB = {
    id: 'morphe',
    name: 'Morphe Official',
    isDefault: false,
    bundleStatus: 'ready',
    catalogRelease: { tag_name: 'v2.9.0', published_at: '2027-01-02T10:00:00Z' }
  };
  const sandbox = {
    STATE: {
      currentApp: { packageName: 'com.google.android.youtube', name: 'YouTube' },
      currentSource: 'anddea',
      sources: [srcB, srcA],
      sourceReleases: { anddea: [srcA.catalogRelease], morphe: [srcB.catalogRelease] },
      sourceManifestCache: {},
      sourceManifestStatus: {
        anddea: { status: 'ready', packageNames: new Set(['com.google.android.youtube']) },
        morphe: { status: 'ready', packageNames: new Set(['com.google.android.youtube']) }
      }
    },
    document: {
      getElementById: id => (id === 'wizardSourcesGrid' ? grid : null),
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => makeItem()
    },
    isSourceCompatibleWithApp: () => true,
    renderSourceLatestRelease: () => '<span></span>',
    escapeHtml: s => String(s ?? ''),
    getSourceSearchScore: () => 1,
    filterPatchesForApp: () => []
  };
  vm.createContext(sandbox);
  vm.runInContext(`${read('web/js/ui-source-details.js')}\n${read('web/js/ui-wizard-sources.js')}`, sandbox);
  // Initial tie resolves with isDefault first (anddea before morphe).
  sandbox.renderWizardSourcePickerList();
  assert.deepEqual(grid.children.map(c => c.dataset.sourceId), ['anddea', 'morphe']);
  // Background update gives morphe a newer timestamp, but preserveOrder keeps visible order frozen.
  sandbox.STATE.sourceReleases.morphe = [{ tag_name: 'v2.9.1', published_at: '2027-01-02T18:00:00Z' }];
  sandbox.renderWizardSourcePickerList({ preserveOrder: true });
  assert.deepEqual(grid.children.map(c => c.dataset.sourceId), ['anddea', 'morphe']);

  // 4) Step 2 version line wraps cleanly on 360dp instead of truncating version with ellipsis
  assert.match(m3Css, /\.wizard-source-select \.source-item-latest\s*\{[^}]*flex-wrap:\s*wrap/);
  assert.match(m3Css, /\.wizard-source-select \.source-item-latest-version\s*\{[^}]*overflow-wrap:\s*anywhere/);

  // 5) Configured app hydration avoids flashing Step 2 Source Picker before jumping to Step 8
  assert.match(uiDashboard, /goToWizardStep\(2,\s*\{\s*skipAutoOpenPicker:\s*true\s*\}\)/);
  assert.match(uiWizard, /if\s*\(!options\.skipAutoOpenPicker\)/);

  // 6) Global Sources modal uses per-source manifest/registry counts & clean UI copy
  assert.match(uiMorphe, /STATE\.sourceManifestCache\?\.\[activeSrc\.id\]/);
  assert.match(uiMorphe, /manifestPkgCount \|\| registryPkgCount/);
  assert.match(indexHtml, />Clean cache</);
  assert.match(indexHtml, /GitHub token \(optional\)/);
  assert.match(apiJs, /Connects automatically on this device\. No pairing code needed\./);
  assert.match(m3Css, /#screenHome \.doctor-subtitle/);
  assert.match(m3Css, /#infoModal \.morphe-sheet-card,\s*#settingsModal \.morphe-sheet-card/);
});

test('v2.2.37 light-mode splash bars, Step 1 Back to Home, hydration indicator, fallback stamp safety & landscape/contrast fixes', () => {
  const mainActivity = read('android/app/src/main/java/com/rvext/patcher/MainActivity.kt');
  const daemonManager = read('android/app/src/main/java/com/rvext/patcher/DaemonManager.kt');
  const uiNav = read('web/js/ui-navigation.js');
  const indexHtml = read('web/index.html');
  const m3Css = read('web/css/material3.css');

  // 1) MainActivity applies light/dark system bar icons during splash setupLayout()
  assert.match(mainActivity, /private fun applySystemBars\(color:\s*Int,\s*useDarkIcons:\s*Boolean\)/);
  assert.match(mainActivity, /applySystemBars\(initialBg,\s*initialLightBg\)/);
  assert.match(mainActivity, /applySystemBars\(Color\.parseColor\(color\),\s*useDarkIcons\)/);

  // 2) DaemonManager fallback copy writes .web-assets-stamp ONLY after copy succeeds
  assert.match(daemonManager, /File\(webDir,\s*"\.web-assets-stamp"\)\.delete\(\)[\s\S]*val copied = tmpDir\.copyRecursively\(webDir,\s*overwrite = true\)/);
  assert.match(daemonManager, /if \(copied && File\(webDir,\s*"index\.html"\)\.isFile\) \{\s*File\(webDir,\s*"\.web-assets-stamp"\)\.writeText\(expectedStamp\)/);

  // 3) Step 1 Back gesture returns returning users to Home, exits only during first-time setup
  const switched = [];
  const navSandbox = {
    window: { addEventListener() {} },
    STATE: { activeScreen: 'wizard', wizardStep: 1, setupCompleted: true, uiMode: 'morphe' },
    document: {
      getElementById: () => null,
      querySelectorAll: () => [],
      addEventListener() {}
    },
    switchScreen: s => switched.push(s),
    syncPwaHistory: () => {},
    history: { state: null, pushState() {}, replaceState() {} },
    location: { hash: '' },
    addEventListener() {},
    requestAnimationFrame: fn => fn()
  };
  vm.createContext(navSandbox);
  vm.runInContext(uiNav, navSandbox);
  assert.equal(navSandbox.window.RVXHandleBackGesture(), true);
  assert.deepEqual(switched, ['home']);
  navSandbox.STATE.setupCompleted = false;
  assert.equal(navSandbox.window.RVXHandleBackGesture(), false);

  // 4) Simplified wizard header menu labels
  assert.match(indexHtml, /id="btnWizardOpenDashboard"[^>]*>.*<span>Home<\/span>/);
  assert.match(indexHtml, /id="btnWizardToggleUi"[^>]*>.*<span>Terminal view<\/span>/);
  assert.match(indexHtml, /id="btnDownloadSingleHtml"[^>]*>.*<span>Export offline WebUI<\/span>/);
  assert.match(indexHtml, /id="btnWizardInfo"[^>]*>.*<span>App info<\/span>/);

  // 5) Hydration loading pill, landscape Home compaction, Light Settings contrast & Sort chevron
  assert.match(m3Css, /#wizardStep2\.is-hydrating-saved::after\s*\{[^}]*Loading saved configuration/);
  assert.match(m3Css, /#screenHome \.home-heading\s*\{\s*display:\s*none !important;/);
  assert.match(m3Css, /#settingsModal \.runtime-summary-panel small\s*\{\s*color:\s*var\(--rvx-ink-2\);/);
  assert.match(m3Css, /html\[data-rvx-theme="light"\] #settingsModal \.settings-group-title/);
  assert.match(m3Css, /\.wizard-source-sort select\s*\{[^}]*appearance:\s*none/);
  assert.match(m3Css, /html\[data-rvx-theme="light"\] \.wizard-source-sort select/);
});

test('v2.2.38 process-scoped DaemonManager prevents web.tmp races and port 8089 origin switches on Activity recreation', () => {
  const daemonManager = read('android/app/src/main/java/com/rvext/patcher/DaemonManager.kt');
  const companionBlock = daemonManager.match(/companion object\s*\{([\s\S]*?)\n    \}/);
  assert.ok(companionBlock, 'companion object missing in DaemonManager.kt');
  assert.match(companionBlock[1], /private val startMutex = Mutex\(\)/);
  assert.match(companionBlock[1], /@Volatile private var process: Process\? = null/);
  assert.match(companionBlock[1], /@Volatile private var sharedReseamHostServer: ReseamHostServer\? = null/);
  assert.match(companionBlock[1], /@Volatile private var sharedVerifiedRootAccess: Boolean = false/);
  assert.match(companionBlock[1], /@Volatile private var sharedActivePort: Int = -1/);
});
