package app.morphe.extension.jhc;

import android.app.Activity;
import android.app.Dialog;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.DisplayMetrics;
import android.util.Log;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import android.app.Application;
import android.app.Fragment;
import android.app.FragmentManager;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.Icon;
import android.content.ComponentName;
import android.content.pm.ShortcutManager;
import android.os.Bundle;
import android.preference.Preference;
import android.preference.PreferenceActivity;
import android.preference.PreferenceFragment;
import android.preference.PreferenceScreen;
import java.lang.ref.WeakReference;
import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.IOException;
import java.lang.reflect.Method;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocketFactory;
import java.security.Provider;
import java.security.Security;

public class JhcUpdateCheckPatch {
    static final String TAG = "YouTubeRVX_UpdateChecker";
    static final String PREFS_NAME = "youtube_rvx_update_checker";
    static final String KEY_LAST_CHECK_TIME = "last_check_time";
    static final String KEY_CACHED_RELEASES = "github_releases_json";
    static final String KEY_GITHUB_ETAG = "github_releases_etag";
    static final String KEY_CACHE_UPDATED_AT = "github_releases_cached_at";
    static final String KEY_UPDATE_JSON_CACHE = "update_json_cache";
    static final String KEY_UPDATE_JSON_ETAG = "update_json_etag";
    static final String KEY_UPDATE_JSON_CACHED_AT = "update_json_cached_at";
    static final String KEY_ATOM_CACHE = "releases_atom_cache";
    static final String KEY_ATOM_ETAG = "releases_atom_etag";
    static final String KEY_ATOM_CACHED_AT = "releases_atom_cached_at";
    static final String KEY_TAG_ASSETS_CACHE = "tag_assets_cache_json";
    static final String KEY_GITHUB_RATE_LIMIT_UNTIL = "github_rate_limit_until";
    static final long MAX_CACHE_AGE_MS = 7L * 24L * 60L * 60L * 1000L;

    // Target repository
    static final String REPO_OWNER_NAME = "Zy0x/YouTube-Revanced";
    static final String RAW_UPDATE_JSON_URL = "https://raw.githubusercontent.com/" + REPO_OWNER_NAME + "/main/update.json";
    static final String REPO_RELEASES_ATOM_URL = "https://github.com/" + REPO_OWNER_NAME + "/releases.atom";
    static final String REPO_RELEASES_API = "https://api.github.com/repos/" + REPO_OWNER_NAME + "/releases?per_page=10";
    static final String RAW_README_URL = "https://raw.githubusercontent.com/" + REPO_OWNER_NAME + "/main/README.md";
    static final String RAW_UPDATE_BASE_URL = "https://raw.githubusercontent.com/" + REPO_OWNER_NAME + "/update/";
    static final int CONNECT_TIMEOUT_MS = 7000;
    static final int READ_TIMEOUT_MS = 10000;

    public static boolean isRvxTarget(Context context) {
        if (context == null) return false;
        try {
            String pkg = context.getPackageName().toLowerCase(Locale.ROOT);
            if (pkg.contains("anddea") || pkg.contains("rvx") || pkg.contains("revanced")) {
                return true;
            }
            if (pkg.contains("morphe")) {
                return false;
            }
        } catch (Throwable ignored) {}
        try {
            Class.forName("anddea.extension.shared.settings.preference.AbstractPreferenceFragment");
            return true;
        } catch (Throwable ignored) {}
        try {
            Class.forName("app.revanced.extension.shared.settings.preference.AbstractPreferenceFragment");
            return true;
        } catch (Throwable ignored) {}
        return false;
    }

    static String getAppDisplayName(Context context) {
        String pkg = (context != null) ? context.getPackageName().toLowerCase(Locale.ROOT) : "";
        boolean isMusic = pkg.contains("music");
        boolean isAnddea = isRvxTarget(context);
        if (isMusic) {
            return isAnddea ? "YT Music RVX" : "YT Music Morphe";
        } else {
            return isAnddea ? "YouTube RVX" : "YouTube Morphe";
        }
    }
    static String getSettingsBrandName(Context context) {
        return isRvxTarget(context) ? "RVX" : "Morphe";
    }
    private static final String ACTION_MANUAL_CHECK = "app.morphe.action.CHECK_UPDATES";

    // 10 seconds delay on normal startup
    private static final long STARTUP_DELAY_MS = 10000L;
    // 24 hours cooldown between automatic background checks
    private static final long API_COOLDOWN_MS = 86_400_000L;
    // Fixed 32-byte DEX-safe placeholder replaced at patch time with "__RVXTAG:<tag>~~~...".
    static final String EMBEDDED_RELEASE_TAG = "__RVXTAG:~~~~~~~~~~~~~~~~~~~~~~~";

    static String embeddedReleaseTag() {
        String raw = EMBEDDED_RELEASE_TAG;
        if (raw == null) return "";
        if (raw.startsWith("__RVXTAG:")) {
            return raw.substring("__RVXTAG:".length()).replace("~", "").trim();
        }
        String trimmed = raw.trim();
        return trimmed.startsWith("__") ? "" : trimmed;
    }
    // Automatic checks are throttled; manual checks always contact the release service.
    static final boolean FORCE_TEST_ALWAYS_SHOW = false;

    public static void checkUpdate(Context context) {
        if (context == null) return;
        try {
            String pkg = context.getPackageName().toLowerCase(Locale.ROOT);
            if (pkg.startsWith("com.google.android")) {
                // Root installation: in-app updater disabled (updates handled via Magisk/KernelSU)
                return;
            }
        } catch (Throwable ignored) {}

        registerLifecycleIfNeeded(context);
        UpdateSettingsInjector.cleanupShortcuts(context);

        boolean isManual = false;
        if (context instanceof Activity) {
            Intent intent = ((Activity) context).getIntent();
            if (intent != null && ACTION_MANUAL_CHECK.equals(intent.getAction())) {
                isManual = true;
                intent.setAction(Intent.ACTION_MAIN);
            }
        }

        final boolean manualCheck = isManual;
        long delay = manualCheck ? 300L : STARTUP_DELAY_MS;

        if (manualCheck && context instanceof Activity) {
            showToast(context, getString("toast_checking_updates"));
        }

        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            try {
                Context appContext = context.getApplicationContext();
                SharedPreferences prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);

                long now = System.currentTimeMillis();
                long lastCheck = prefs.getLong(KEY_LAST_CHECK_TIME, 0L);
                if (!manualCheck && !FORCE_TEST_ALWAYS_SHOW && API_COOLDOWN_MS > 0 && (now - lastCheck < API_COOLDOWN_MS)) {
                    Log.d(TAG, "Cooldown active, skipping check");
                    return;
                }

                new Thread(() -> UpdateNetworkClient.performCheck(context, manualCheck)).start();
            } catch (Throwable t) {
                Log.e(TAG, "Error in checkUpdate scheduler", t);
            }
        }, delay);
    }

    private static boolean lifecycleRegistered = false;
    static final String PREF_KEY_UPDATE = "jhc_morphe_update_check_action_sort_by_unsorted";
    static WeakReference<Activity> currentActivityRef = new WeakReference<>(null);

    private static void registerLifecycleIfNeeded(Context context) {
        if (lifecycleRegistered || context == null) return;
        try {
            Application app = null;
            if (context instanceof Activity) {
                app = ((Activity) context).getApplication();
            } else if (context instanceof Application) {
                app = (Application) context;
            } else if (context.getApplicationContext() instanceof Application) {
                app = (Application) context.getApplicationContext();
            }
            if (app != null) {
                lifecycleRegistered = true;
                app.registerActivityLifecycleCallbacks(new Application.ActivityLifecycleCallbacks() {
                    @Override
                    public void onActivityResumed(Activity activity) {
                        currentActivityRef = new WeakReference<>(activity);
                        Intent intent = activity.getIntent();
                        if (intent != null && ACTION_MANUAL_CHECK.equals(intent.getAction())) {
                            intent.setAction(Intent.ACTION_MAIN);
                            showToast(activity, getString("toast_checking_updates"));
                            new Thread(() -> UpdateNetworkClient.performCheck(activity, true)).start();
                        }
                        UpdateSettingsInjector.scheduleInjection(activity);
                    }

                    @Override
                    public void onActivityStarted(Activity activity) {
                        UpdateSettingsInjector.scheduleInjection(activity);
                    }

                    @Override
                    public void onActivityCreated(Activity a, Bundle b) {
                        try {
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                                a.getFragmentManager().registerFragmentLifecycleCallbacks(
                                    new FragmentManager.FragmentLifecycleCallbacks() {
                                        @Override
                                        public void onFragmentResumed(FragmentManager fm, Fragment f) {
                                            UpdateSettingsInjector.tryInjectIntoFragment(f, a);
                                        }
                                        @Override
                                        public void onFragmentStarted(FragmentManager fm, Fragment f) {
                                            UpdateSettingsInjector.tryInjectIntoFragment(f, a);
                                        }
                                    }, true);
                            }
                        } catch (Throwable ignored) {}
                    }

                    @Override public void onActivityPaused(Activity a) {}
                    @Override public void onActivityStopped(Activity a) {}
                    @Override public void onActivitySaveInstanceState(Activity a, Bundle b) {}
                    @Override public void onActivityDestroyed(Activity a) {}
                });
            }
        } catch (Throwable t) {
            Log.e(TAG, "Failed to register lifecycle callbacks", t);
        }
    }

    static int compareBuilds(String remoteVersion, String remoteTag, String installedVersion, String installedTag) {
        int versionOrder = compareVersions(remoteVersion, installedVersion);
        if (versionOrder != 0) return versionOrder;
        if (installedTag == null || installedTag.trim().isEmpty() || installedTag.startsWith("__")) return 0;

        String remoteTagVersion = extractVersionFromTag(remoteTag);
        String installedTagVersion = extractVersionFromTag(installedTag);
        versionOrder = compareVersions(remoteTagVersion, installedTagVersion);
        if (versionOrder != 0) return versionOrder;
        return Long.compare(extractReleaseRevision(remoteTag), extractReleaseRevision(installedTag));
    }

    static String extractVersionFromTag(String tag) {
        if (tag == null) return "";
        Matcher matcher = Pattern.compile("(?i)^v?([0-9]+(?:\\.[0-9]+){1,3})").matcher(tag.trim());
        return matcher.find() ? matcher.group(1) : "";
    }

    private static long extractReleaseRevision(String tag) {
        if (tag == null) return 0L;
        Matcher matcher = Pattern.compile("(?i)-R([0-9]+)$").matcher(tag.trim());
        if (!matcher.find()) return 0L;
        return parseVersionPart(matcher.group(1));
    }

    static boolean hasNewerBuild(String remoteVersion, String remoteTag, String installedVersion, String installedTag) {
        if (installedTag == null || installedTag.trim().isEmpty() || installedTag.startsWith("__")) {
            return compareVersions(remoteVersion, installedVersion) > 0;
        }
        return compareBuilds(remoteVersion, remoteTag, installedVersion, installedTag) > 0;
    }

    private static int compareVersions(String left, String right) {
        if (left == null || left.trim().isEmpty()) return 0;
        if (right == null || right.trim().isEmpty()) return 1;
        String[] leftParts = left.split("[^0-9]+");
        String[] rightParts = right.split("[^0-9]+");
        int length = Math.max(leftParts.length, rightParts.length);
        for (int i = 0; i < length; i++) {
            long leftPart = parseVersionPart(i < leftParts.length ? leftParts[i] : "");
            long rightPart = parseVersionPart(i < rightParts.length ? rightParts[i] : "");
            if (leftPart != rightPart) return Long.compare(leftPart, rightPart);
        }
        return 0;
    }

    private static long parseVersionPart(String part) {
        if (part == null || part.isEmpty()) return 0L;
        try {
            return Long.parseLong(part);
        } catch (NumberFormatException ignored) {
            return Long.MAX_VALUE;
        }
    }


    static void showToast(Context context, String msg) {
        try {
            Toast.makeText(context, msg, Toast.LENGTH_SHORT).show();
        } catch (Exception ignored) {}
    }

    private static int dp(float dp, float density) {
        return (int) (dp * density + 0.5f);
    }

    static String getString(String key) {
        boolean indonesian = Locale.getDefault().getLanguage().equalsIgnoreCase("id");
        if (indonesian) {
            switch (key) {
                case "title": return "Pembaruan tersedia";
                case "title_latest": return "Anda menggunakan versi terbaru";
                case "status_update": return "Pembaruan tersedia";
                case "status_latest": return "Versi terbaru";
                case "description_update": return "Rilis baru tersedia. Lihat detail dan asetnya di GitHub.";
                case "description_latest": return "Belum ada rilis yang lebih baru untuk YouTube RVX.";
                case "installed_version": return "Versi terpasang";
                case "available_version": return "Rilis terbaru";
                case "patch_version": return "Versi patch";
                case "release_notes": return "Lihat catatan rilis";
                case "open_release_btn": return "Buka rilis GitHub";
                case "btn_close": return "Tutup";
                case "toast_checking_updates": return "Memeriksa pembaruan YouTube RVX…";
                case "toast_check_failed": return "Pemeriksaan gagal. Periksa koneksi internet lalu coba lagi.";
                case "update_settings_title": return "Periksa pembaruan RVX";
                default: return key;
            }
        }
        switch (key) {
            case "title": return "Update available";
            case "title_latest": return "You’re up to date";
            case "status_update": return "Update available";
            case "status_latest": return "Latest version";
            case "description_update": return "A new release is available. View its details and assets on GitHub.";
            case "description_latest": return "There are no newer YouTube RVX releases.";
            case "installed_version": return "Installed version";
            case "available_version": return "Latest release";
            case "patch_version": return "Patch version";
            case "release_notes": return "View release notes";
            case "open_release_btn": return "Open GitHub release";
            case "btn_close": return "Close";
            case "toast_checking_updates": return "Checking for YouTube RVX updates…";
            case "toast_check_failed": return "Could not check for updates. Check your internet connection and retry.";
            case "update_settings_title": return "Check for RVX updates";
            default: return key;
        }
    }
}
