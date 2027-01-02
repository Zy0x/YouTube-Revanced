/* ==========================================================================
   YouTube RVX — Ordered Hierarchical Back Gesture & History Navigation
   Version: 2.1.27
   Handles step-by-step back gestures across Android Native App, PWA, and Web.
   Strict hierarchy:
     1. Menus / Popovers (#patchBulkMenu, #wizardHeaderMenu)
     2. Nested Drawers (#drawerManualTag, #wizAddSourceDrawer, #versionSearchDrawer)
     3. Modals (Storage, Consent, Options, Versions, Tags, Sources, Info, etc.)
     4. TUI Terminal View (back to Morphe UI)
     5. Wizard Steps (Step 5 -> 4 -> 3 -> 2 -> 1) / Screens (Progress -> Patches -> Version -> Home)
     6. Double-Back-to-Exit prompt on root level (2000ms threshold)
   ========================================================================== */

let rvxWebLastBackPressTime = 0;
let rvxToastTimer = null;

/**
 * Displays a non-intrusive floating toast notification for web/PWA.
 */
function showRvxToast(message) {
  let toast = document.getElementById('rvxFloatingToast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'rvxFloatingToast';
    toast.className = 'rvx-floating-toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(rvxToastTimer);
  rvxToastTimer = setTimeout(() => {
    toast?.classList.remove('visible');
  }, 2600);
}

function showToast(message) {
  return showRvxToast(message);
}

/**
 * Checks whether there is an active menu, drawer, modal, or navigable step/screen
 * that can be backed out of.
 */
function rvxHasBackNavTarget() {
  // 1. Menus
  const bulkMenu = document.getElementById('patchBulkMenu');
  if (bulkMenu && !bulkMenu.classList.contains('hidden')) return true;

  const headerMenu = document.getElementById('wizardHeaderMenu');
  if (headerMenu && !headerMenu.classList.contains('hidden')) return true;

  // 2. Drawers
  const manualDrawer = document.getElementById('drawerManualTag');
  if (manualDrawer && !manualDrawer.classList.contains('hidden')) return true;

  const addSourceDrawer = document.getElementById('wizAddSourceDrawer');
  if (addSourceDrawer && !addSourceDrawer.classList.contains('hidden')) return true;

  const verSearchDrawer = document.getElementById('versionSearchDrawer');
  if (verSearchDrawer && !verSearchDrawer.classList.contains('hidden')) return true;

  // 3. Modals
  const modalIds = [
    'storageBrowserModal',
    'patchOptionsModal',
    'modalWizardSourceDetails',
    'modalPatchTagPicker',
    'modalWizardSourcePicker',
    'patchNotesModal',
    'microgDetailsModal',
    'rootGmsConfirmModal',
    'smartMicrogModal',
    'infoModal',
    'settingsModal',
    'sourcesModal',
    'presetSheetModal',
    'buildProgressModal',
    'moduleMakerModal',
    'silentDevModal'
  ];
  for (const id of modalIds) {
    const el = document.getElementById(id);
    if (el && !el.classList.contains('hidden')) return true;
  }

  const anyVisibleModal = Array.from(document.querySelectorAll('.modal-overlay:not(.hidden)'))
    .find(el => el.id !== 'tuiView');
  if (anyVisibleModal) return true;

  // 4. TUI Mode
  if (STATE?.uiMode === 'tui') return true;
  const tuiView = document.getElementById('tuiView');
  if (tuiView && !tuiView.classList.contains('hidden')) return true;

  // 5. Wizard Steps
  if (STATE?.activeScreen === 'wizard' && (STATE?.wizardStep || 1) > 1) return true;

  // 6. Classic Morphe Screens
  if (STATE?.activeScreen && STATE?.activeScreen !== 'wizard' && STATE?.activeScreen !== 'home') {
    return true;
  }

  return false;
}

/**
 * Keeps browser history stack synchronized for PWA and Mobile Browsers.
 */
function syncPwaHistory() {
  if (window.RVXNativeBridge) return; // Managed natively by MainActivity.kt
  if (!window.history || !window.history.pushState) return;

  if (rvxHasBackNavTarget()) {
    if (!window.history.state?.rvxSub) {
      window.history.pushState({ rvxSub: true }, '');
    }
  }
}

/**
 * Master Back Gesture Handler for YouTube RVX (both Android Native App and Web/PWA).
 * Executes strictly ordered step-by-step back navigation.
 * Returns true if an action was handled; returns false if at the root level.
 */
window.RVXHandleBackGesture = function() {
  // -------------------------------------------------------------
  // Level 1: Popups & Dropdown Menus
  // -------------------------------------------------------------
  const bulkMenu = document.getElementById('patchBulkMenu');
  if (bulkMenu && !bulkMenu.classList.contains('hidden')) {
    bulkMenu.classList.add('hidden');
    document.getElementById('btnPatchBulkMenu')?.setAttribute('aria-expanded', 'false');
    syncPwaHistory();
    return true;
  }

  const headerMenu = document.getElementById('wizardHeaderMenu');
  if (headerMenu && !headerMenu.classList.contains('hidden')) {
    headerMenu.classList.add('hidden');
    document.getElementById('btnWizardHeaderMenu')?.setAttribute('aria-expanded', 'false');
    syncPwaHistory();
    return true;
  }

  // -------------------------------------------------------------
  // Level 2: Nested Drawers & Sub-panels
  // -------------------------------------------------------------
  const manualDrawer = document.getElementById('drawerManualTag');
  if (manualDrawer && !manualDrawer.classList.contains('hidden')) {
    manualDrawer.classList.add('hidden');
    const icon = document.getElementById('manualToggleIcon');
    if (icon) icon.textContent = '▾';
    syncPwaHistory();
    return true;
  }

  const addSourceDrawer = document.getElementById('wizAddSourceDrawer');
  if (addSourceDrawer && !addSourceDrawer.classList.contains('hidden')) {
    if (typeof resetWizardSourcePickerView === 'function') resetWizardSourcePickerView();
    else addSourceDrawer.classList.add('hidden');
    syncPwaHistory();
    return true;
  }

  const verSearchDrawer = document.getElementById('versionSearchDrawer');
  if (verSearchDrawer && !verSearchDrawer.classList.contains('hidden')) {
    verSearchDrawer.classList.add('hidden');
    syncPwaHistory();
    return true;
  }

  // -------------------------------------------------------------
  // Level 3: Modal Dialogs (in reverse stack order)
  // -------------------------------------------------------------
  const storageModal = document.getElementById('storageBrowserModal');
  if (storageModal && !storageModal.classList.contains('hidden')) {
    if (typeof closeStorageBrowser === 'function') closeStorageBrowser();
    else storageModal.classList.add('hidden');
    syncPwaHistory();
    return true;
  }

  const patchOptionsModal = document.getElementById('patchOptionsModal');
  if (patchOptionsModal && !patchOptionsModal.classList.contains('hidden')) {
    if (typeof closePatchOptionsModal === 'function') closePatchOptionsModal();
    else patchOptionsModal.classList.add('hidden');
    syncPwaHistory();
    return true;
  }

  const extVersionWarning = document.getElementById('externalVersionWarning');
  if (extVersionWarning && !extVersionWarning.classList.contains('hidden')) {
    extVersionWarning.classList.add('hidden');
    syncPwaHistory();
    return true;
  }

  const sourceDetailsModal = document.getElementById('modalWizardSourceDetails');
  if (sourceDetailsModal && !sourceDetailsModal.classList.contains('hidden')) {
    const closeDetailsBtn = document.getElementById('btnCloseWizardSourceDetails');
    if (closeDetailsBtn) closeDetailsBtn.click();
    else sourceDetailsModal.classList.add('hidden');
    syncPwaHistory();
    return true;
  }

  const tagPickerModal = document.getElementById('modalPatchTagPicker');
  if (tagPickerModal && !tagPickerModal.classList.contains('hidden')) {
    const backBtn = document.getElementById('btnBackFromTagPicker') || document.getElementById('btnClosePatchTagPicker');
    if (backBtn) backBtn.click();
    else {
      tagPickerModal.classList.add('hidden');
      document.getElementById('modalWizardSourcePicker')?.classList.remove('hidden');
    }
    syncPwaHistory();
    return true;
  }

  const sourcePickerModal = document.getElementById('modalWizardSourcePicker');
  if (sourcePickerModal && !sourcePickerModal.classList.contains('hidden')) {
    const backBtn = document.getElementById('btnCloseWizardSourcePicker');
    if (backBtn) {
      backBtn.click();
    } else if (STATE.activeScreen === 'wizard' && STATE.wizardStep === 2 && typeof goToWizardStep === 'function') {
      sourcePickerModal.classList.add('hidden');
      goToWizardStep(1);
    } else {
      sourcePickerModal.classList.add('hidden');
    }
    syncPwaHistory();
    return true;
  }

  const patchNotesModal = document.getElementById('patchNotesModal');
  if (patchNotesModal && !patchNotesModal.classList.contains('hidden')) {
    patchNotesModal.classList.add('hidden');
    syncPwaHistory();
    return true;
  }

  const microgDetailsModal = document.getElementById('microgDetailsModal');
  if (microgDetailsModal && !microgDetailsModal.classList.contains('hidden')) {
    microgDetailsModal.classList.add('hidden');
    syncPwaHistory();
    return true;
  }

  const rootGmsConfirmModal = document.getElementById('rootGmsConfirmModal');
  if (rootGmsConfirmModal && !rootGmsConfirmModal.classList.contains('hidden')) {
    rootGmsConfirmModal.classList.add('hidden');
    syncPwaHistory();
    return true;
  }

  const moduleMakerModal = document.getElementById('moduleMakerModal');
  if (moduleMakerModal && !moduleMakerModal.classList.contains('hidden')) {
    if (typeof closeModuleMakerModal === 'function') closeModuleMakerModal();
    else moduleMakerModal.classList.add('hidden');
    syncPwaHistory();
    return true;
  }

  const smartMicrogModal = document.getElementById('smartMicrogModal');
  if (smartMicrogModal && !smartMicrogModal.classList.contains('hidden')) {
    smartMicrogModal.classList.add('hidden');
    syncPwaHistory();
    return true;
  }

  const infoModal = document.getElementById('infoModal');
  if (infoModal && !infoModal.classList.contains('hidden')) {
    infoModal.classList.add('hidden');
    syncPwaHistory();
    return true;
  }

  const settingsModal = document.getElementById('settingsModal');
  if (settingsModal && !settingsModal.classList.contains('hidden')) {
    settingsModal.classList.add('hidden');
    syncPwaHistory();
    return true;
  }

  const sourcesModal = document.getElementById('sourcesModal');
  if (sourcesModal && !sourcesModal.classList.contains('hidden')) {
    sourcesModal.classList.add('hidden');
    syncPwaHistory();
    return true;
  }

  const presetSheetModal = document.getElementById('presetSheetModal');
  if (presetSheetModal && !presetSheetModal.classList.contains('hidden')) {
    presetSheetModal.classList.add('hidden');
    syncPwaHistory();
    return true;
  }

  const buildProgressModal = document.getElementById('buildProgressModal');
  if (buildProgressModal && !buildProgressModal.classList.contains('hidden')) {
    buildProgressModal.classList.add('hidden');
    syncPwaHistory();
    return true;
  }

  const silentDevModal = document.getElementById('silentDevModal');
  if (silentDevModal && !silentDevModal.classList.contains('hidden')) {
    silentDevModal.classList.add('hidden');
    syncPwaHistory();
    return true;
  }

  // Generic fallback for any other modal overlay
  const anyVisibleModal = Array.from(document.querySelectorAll('.modal-overlay:not(.hidden)'))
    .find(el => el.id !== 'tuiView');
  if (anyVisibleModal) {
    anyVisibleModal.classList.add('hidden');
    syncPwaHistory();
    return true;
  }

  // -------------------------------------------------------------
  // Level 4: TUI Terminal mode -> switch back to Morphe UI
  // -------------------------------------------------------------
  if (STATE?.uiMode === 'tui' || (document.getElementById('tuiView') && !document.getElementById('tuiView').classList.contains('hidden'))) {
    if (typeof setUiMode === 'function') setUiMode('morphe');
    syncPwaHistory();
    return true;
  }

  // -------------------------------------------------------------
  // Level 5: Wizard Step Navigation (Step 5 -> 4 -> 3 -> 2 -> 1)
  // -------------------------------------------------------------
  if (STATE?.activeScreen === 'wizard') {
    const currentStep = Number(STATE?.wizardStep || 1);
    if (currentStep > 1) {
      if (typeof goToWizardStep === 'function') {
        goToWizardStep(currentStep - 1);
      }
      syncPwaHistory();
      return true;
    }
    if (STATE.setupCompleted && typeof switchScreen === 'function') {
      switchScreen('home');
      syncPwaHistory();
      return true;
    }
    // First-time setup Step 1: Root reached
    return false;
  }

  // -------------------------------------------------------------
  // Level 6: Classic Morphe Screens (Progress -> Patches -> Version -> Home)
  // -------------------------------------------------------------
  if (STATE?.activeScreen === 'progress') {
    if (STATE.buildSession?.status === 'running') {
      showRvxToast('A patch process is still running.');
      return true;
    }
    goToWizardStep(8);
    switchScreen('wizard');
    syncPwaHistory();
    return true;
  }
  if (STATE?.activeScreen === 'patches') {
    if (typeof switchScreen === 'function') switchScreen('version');
    syncPwaHistory();
    return true;
  }
  if (STATE?.activeScreen === 'version') {
    if (typeof switchScreen === 'function') switchScreen('home');
    syncPwaHistory();
    return true;
  }

  // Root level reached (Step 1 or Home)
  return false;
};

const RVX_FLOATING_MENUS = [
  { menuId: 'wizardHeaderMenu', triggerId: 'btnWizardHeaderMenu' },
  { menuId: 'patchBulkMenu', triggerId: 'btnPatchBulkMenu' }
];

function closeAllRvxFloatingMenus(exceptMenuId = '') {
  let closedAny = false;
  for (const item of RVX_FLOATING_MENUS) {
    if (item.menuId === exceptMenuId) continue;
    const menu = document.getElementById(item.menuId);
    if (menu && !menu.classList.contains('hidden')) {
      menu.classList.add('hidden');
      document.getElementById(item.triggerId)?.setAttribute('aria-expanded', 'false');
      closedAny = true;
    }
  }
  return closedAny;
}

function handleSmartOutsideDismiss(event) {
  const target = event?.target;
  if (!target || typeof target.closest !== 'function') return false;
  // Never intercept synthetic/programmatic clicks (e.g. hidden <input type="file">.click())
  if (event.isTrusted === false) return false;
  if (target.tagName === 'INPUT' && target.type === 'file') return false;

  // 1. Capture-phase smart dismiss for open floating menus/popovers:
  //    Tapping outside closes the menu and swallows the tap so elements underneath
  //    (like patch toggles or buttons) are not accidentally triggered.
  for (const item of RVX_FLOATING_MENUS) {
    const menu = document.getElementById(item.menuId);
    if (!menu || menu.classList.contains('hidden')) continue;
    const trigger = document.getElementById(item.triggerId);
    const insideMenu = menu.contains(target);
    const insideTrigger = Boolean(trigger && trigger.contains(target));
    if (!insideMenu && !insideTrigger) {
      menu.classList.add('hidden');
      trigger?.setAttribute('aria-expanded', 'false');
      event.preventDefault();
      event.stopPropagation();
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(syncPwaHistory);
      return true;
    }
  }

  // 2. Backdrop tap dismiss for any open .modal-overlay (except active build progress)
  if (target.classList?.contains('modal-overlay') && !target.classList.contains('hidden')) {
    if (target.id === 'buildProgressModal' && STATE?.buildSession?.status === 'running') {
      return false;
    }
    if (target.id === 'patchOptionsModal' && typeof closePatchOptionsModal === 'function') {
      closePatchOptionsModal();
    } else if (target.id === 'storageBrowserModal' && typeof closeStorageBrowser === 'function') {
      closeStorageBrowser();
    } else if (target.id === 'modalWizardSourcePicker') {
      document.getElementById('btnCloseWizardSourcePicker')?.click();
    } else if (target.id === 'modalPatchTagPicker') {
      (document.getElementById('btnBackFromTagPicker') || document.getElementById('btnClosePatchTagPicker'))?.click();
    } else if (target.id === 'modalWizardSourceDetails') {
      document.getElementById('btnCloseWizardSourceDetails')?.click();
    } else if (target.id === 'moduleMakerModal' && typeof closeModuleMakerModal === 'function') {
      closeModuleMakerModal();
    } else {
      target.classList.add('hidden');
    }
    event.preventDefault();
    event.stopPropagation();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(syncPwaHistory);
    return true;
  }

  return false;
}

/**
 * Initializes listeners for PWA popstate, click delegation, and keyboard escape.
 */
function initRvxNavigation() {
  if (window.history && window.history.replaceState) {
    window.history.replaceState({ rvxBase: true }, '');
  }

  // Handle browser popstate (mobile Chrome, Firefox, Safari, and PWA)
  window.addEventListener('popstate', () => {
    if (window.RVXNativeBridge) return; // Handled directly in MainActivity.kt

    const handled = window.RVXHandleBackGesture();
    if (handled) {
      if (rvxHasBackNavTarget()) {
        window.history.pushState({ rvxSub: true }, '');
      }
    } else {
      const now = Date.now();
      if (now - rvxWebLastBackPressTime < 2000) {
        showRvxToast('Closing app…');
      } else {
        rvxWebLastBackPressTime = now;
        showRvxToast('Press again to exit');
        window.history.pushState({ rvxSub: true }, '');
      }
    }
  });

  // Global delegation: smart outside-tap dismiss (capture phase) + PWA history sync
  document.addEventListener('click', (event) => {
    if (handleSmartOutsideDismiss(event)) return;
    requestAnimationFrame(syncPwaHistory);
  }, true);

  // Also close open floating menus when user begins scrolling away
  document.addEventListener('scroll', () => {
    closeAllRvxFloatingMenus();
  }, { capture: true, passive: true });

  // Keyboard accessibility: Escape key triggers ordered back navigation
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      const handled = window.RVXHandleBackGesture();
      if (handled) event.preventDefault();
    }
  });
}

// Automatically initialize when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initRvxNavigation);
} else {
  initRvxNavigation();
}

/* ==========================================================================
   STORAGE CACHE CLEANER HANDLER
   ========================================================================== */
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('btnCleanCache')?.addEventListener('click', async () => {
    const btn = document.getElementById('btnCleanCache');
    if (btn) btn.disabled = true;
    try {
      if (!STATE?.daemonOnline) {
        if (typeof showRvxToast === 'function') showRvxToast('Start the local daemon to clean device cache.');
        return;
      }
      const token = RVX_STORAGE.session.getItem('rvx_daemon_token') || '';
      const res = await fetch(`${STATE.daemonUrl || ''}/api/v1/storage/clean-cache`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-rvx-token': token
        },
        body: JSON.stringify({ all: false })
      });
      if (res.ok && typeof invalidateWizardReview === 'function') invalidateWizardReview();
      if (res.ok) {
        const data = await res.json();
        if (typeof showToast === 'function') {
          showToast(`🧹 Cache cleared: ${data.freedFormatted || '0 MB'} freed!`);
        } else {
          alert(`Cache cleared: ${data.freedFormatted || '0 MB'} freed!`);
        }
        if (typeof updatePreflightDoctor === 'function') updatePreflightDoctor();
      } else {
        if (typeof showToast === 'function') showToast('Cache cleanup could not be completed.', 'warning');
      }
    } catch (e) {
      if (typeof showToast === 'function') showToast(`Error clearing cache: ${e.message}`, 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  });
});
