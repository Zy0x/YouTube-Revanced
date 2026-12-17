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

final class UpdateNetworkClient {
    private static volatile SSLSocketFactory cleanSslSocketFactory = null;

    private static void tryInstallSecurityProvider(Context context) {
        if (context == null) return;
        try {
            Class<?> piClass = Class.forName("com.google.android.gms.security.ProviderInstaller");
            Method method = piClass.getMethod("installIfNeeded", Context.class);
            method.invoke(null, context.getApplicationContext());
            Log.d(JhcUpdateCheckPatch.TAG, "ProviderInstaller.installIfNeeded executed successfully");
        } catch (Throwable ignored) {
            // Expected on microG or systems without Google Play Services
        }
    }

    private static SSLSocketFactory getCleanSslSocketFactory() {
        if (cleanSslSocketFactory != null) {
            return cleanSslSocketFactory;
        }
        synchronized (JhcUpdateCheckPatch.class) {
            if (cleanSslSocketFactory != null) {
                return cleanSslSocketFactory;
            }

            List<Provider> candidates = new ArrayList<>();

            // 1. System Conscrypt / AndroidOpenSSL providers
            try {
                Provider androidOpenSsl = Security.getProvider("AndroidOpenSSL");
                if (androidOpenSsl != null) candidates.add(androidOpenSsl);
                Provider conscrypt = Security.getProvider("Conscrypt");
                if (conscrypt != null) candidates.add(conscrypt);
            } catch (Throwable ignored) {}

            // 2. Direct instantiation of platform Conscrypt provider classes
            String[] conscryptClasses = new String[] {
                "com.android.org.conscrypt.OpenSSLProvider",
                "org.conscrypt.OpenSSLProvider"
            };
            for (String clsName : conscryptClasses) {
                try {
                    Class<?> cls = Class.forName(clsName);
                    Provider p = (Provider) cls.getDeclaredConstructor().newInstance();
                    candidates.add(p);
                    Log.d(JhcUpdateCheckPatch.TAG, "Instantiated platform provider directly: " + clsName);
                } catch (Throwable ignored) {}
            }

            // 3. Registered non-GMS providers
            try {
                for (Provider p : Security.getProviders()) {
                    String pName = p.getName().toLowerCase(Locale.ROOT);
                    if (!pName.contains("gms") && !pName.contains("google")) {
                        if (!candidates.contains(p)) {
                            candidates.add(p);
                        }
                    }
                }
            } catch (Throwable ignored) {}

            String[] protocols = new String[] { "TLS", "Default", "TLSv1.3", "TLSv1.2" };

            // Attempt candidates, prioritizing clean platform providers
            for (Provider p : candidates) {
                for (String protocol : protocols) {
                    try {
                        SSLContext sc = SSLContext.getInstance(protocol, p);
                        sc.init(null, null, null);
                        SSLSocketFactory sf = sc.getSocketFactory();
                        String sfClass = sf.getClass().getName();
                        if (!sfClass.contains("xxb") && !sfClass.startsWith("xx") && (sfClass.contains(".") && sfClass.length() > 5)) {
                            cleanSslSocketFactory = sf;
                            Log.d(JhcUpdateCheckPatch.TAG, "Acquired clean platform SSLSocketFactory: " + sfClass + " via " + p.getName() + " (" + protocol + ")");
                            return cleanSslSocketFactory;
                        }
                    } catch (Throwable t) {
                        Log.w(JhcUpdateCheckPatch.TAG, "Provider " + p.getName() + " (" + protocol + ") failed: " + t.getMessage());
                    }
                }
            }

            // Fallback: try candidates without strict class name filter
            for (Provider p : candidates) {
                for (String protocol : protocols) {
                    try {
                        SSLContext sc = SSLContext.getInstance(protocol, p);
                        sc.init(null, null, null);
                        SSLSocketFactory sf = sc.getSocketFactory();
                        cleanSslSocketFactory = sf;
                        Log.d(JhcUpdateCheckPatch.TAG, "Acquired fallback SSLSocketFactory: " + sf.getClass().getName() + " via " + p.getName());
                        return cleanSslSocketFactory;
                    } catch (Throwable ignored) {}
                }
            }

            // Final fallback
            try {
                SSLContext sslContext = SSLContext.getInstance("TLS");
                sslContext.init(null, null, null);
                cleanSslSocketFactory = sslContext.getSocketFactory();
                Log.d(JhcUpdateCheckPatch.TAG, "Using default SSLSocketFactory fallback: " + cleanSslSocketFactory.getClass().getName());
            } catch (Throwable ignored) {}

            return cleanSslSocketFactory;
        }
    }

    private static HttpURLConnection openCleanConnection(String urlStr) throws IOException {
        URL url = new URL(urlStr);
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        if (conn instanceof HttpsURLConnection) {
            SSLSocketFactory sf = getCleanSslSocketFactory();
            if (sf != null) {
                ((HttpsURLConnection) conn).setSSLSocketFactory(sf);
            }
        }
        return conn;
    }

    private static class ReleaseCandidate {
        final String tag;
        final String downloadUrl;
        final String appVersion;
        final String patchVersion;
        final String changelogUrl;

        ReleaseCandidate(String tag, String downloadUrl, String appVersion, String patchVersion, String changelogUrl) {
            this.tag = tag;
            this.downloadUrl = downloadUrl;
            this.appVersion = (appVersion != null) ? appVersion : "";
            this.patchVersion = (patchVersion != null && !patchVersion.isEmpty()) ? patchVersion : "YouTube RVX";
            this.changelogUrl = changelogUrl;
        }
    }

    private static String readResponseBody(HttpURLConnection conn) throws IOException {
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream(), "UTF-8"))) {
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) {
                sb.append(line).append('\n');
            }
            return sb.toString();
        }
    }

    private static boolean isCacheFreshEnough(long cachedAtMs) {
        if (cachedAtMs <= 0L) return false;
        long age = System.currentTimeMillis() - cachedAtMs;
        return age >= 0L && age < JhcUpdateCheckPatch.MAX_CACHE_AGE_MS;
    }

    private static long parseRetryDelayMs(HttpURLConnection conn) {
        try {
            String retryAfter = conn.getHeaderField("Retry-After");
            if (retryAfter != null && !retryAfter.trim().isEmpty()) {
                long secs = Long.parseLong(retryAfter.trim());
                return Math.max(60_000L, Math.min(3_600_000L, secs * 1000L));
            }
        } catch (Throwable ignored) {}
        try {
            String reset = conn.getHeaderField("X-RateLimit-Reset");
            if (reset != null && !reset.trim().isEmpty()) {
                long resetMs = Long.parseLong(reset.trim()) * 1000L;
                long delta = resetMs - System.currentTimeMillis();
                return Math.max(60_000L, Math.min(3_600_000L, delta));
            }
        } catch (Throwable ignored) {}
        return 15L * 60L * 1000L;
    }

    private static ReleaseCandidate tryCheckViaUpdateJson(Context context, SharedPreferences prefs) {
        HttpURLConnection conn = null;
        try {
            String cachedJson = prefs.getString(JhcUpdateCheckPatch.KEY_UPDATE_JSON_CACHE, "");
            String etag = prefs.getString(JhcUpdateCheckPatch.KEY_UPDATE_JSON_ETAG, "");
            long cachedAt = prefs.getLong(JhcUpdateCheckPatch.KEY_UPDATE_JSON_CACHED_AT, 0L);

            conn = openCleanConnection(JhcUpdateCheckPatch.RAW_UPDATE_JSON_URL);
            conn.setRequestMethod("GET");
            conn.setRequestProperty("Accept", "application/json");
            conn.setRequestProperty("User-Agent", "YouTube-RVX-Update-Checker");
            if (!etag.isEmpty() && !cachedJson.isEmpty()) {
                conn.setRequestProperty("If-None-Match", etag);
            }
            conn.setConnectTimeout(JhcUpdateCheckPatch.CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(JhcUpdateCheckPatch.READ_TIMEOUT_MS);

            int code = conn.getResponseCode();
            String jsonText = null;
            if (code == HttpURLConnection.HTTP_NOT_MODIFIED && !cachedJson.isEmpty()) {
                prefs.edit().putLong(JhcUpdateCheckPatch.KEY_UPDATE_JSON_CACHED_AT, System.currentTimeMillis()).apply();
                jsonText = cachedJson;
            } else if (code == HttpURLConnection.HTTP_OK) {
                jsonText = readResponseBody(conn);
                SharedPreferences.Editor edit = prefs.edit()
                    .putString(JhcUpdateCheckPatch.KEY_UPDATE_JSON_CACHE, jsonText)
                    .putLong(JhcUpdateCheckPatch.KEY_UPDATE_JSON_CACHED_AT, System.currentTimeMillis());
                String nextEtag = conn.getHeaderField("ETag");
                if (nextEtag != null && !nextEtag.isEmpty()) {
                    edit.putString(JhcUpdateCheckPatch.KEY_UPDATE_JSON_ETAG, nextEtag);
                }
                edit.apply();
            } else if (!cachedJson.isEmpty() && isCacheFreshEnough(cachedAt)) {
                jsonText = cachedJson;
            }

            if (jsonText == null || jsonText.trim().isEmpty()) {
                return null;
            }

            JSONObject obj = new JSONObject(jsonText);
            JSONArray apks = obj.optJSONArray("nonrootApks");
            if (apks == null || apks.length() == 0) {
                return null;
            }

            List<String> urls = new ArrayList<>();
            for (int i = 0; i < apks.length(); i++) {
                Object entry = apks.opt(i);
                if (entry instanceof String) {
                    String u = ((String) entry).trim();
                    if (!u.isEmpty()) urls.add(u);
                } else if (entry instanceof JSONObject) {
                    String u = ((JSONObject) entry).optString("url", "").trim();
                    if (u.isEmpty()) u = ((JSONObject) entry).optString("browser_download_url", "").trim();
                    if (!u.isEmpty()) urls.add(u);
                }
            }
            String matchedUrl = findMatchingUrl(context, urls);
            if (matchedUrl == null) {
                return null;
            }

            String tag = obj.optString("tagName", "").trim();
            if (tag.isEmpty()) tag = obj.optString("version", "").trim();
            if (tag.isEmpty()) return null;

            String ver = extractVersionFromUrl(matchedUrl);
            if (ver.isEmpty()) ver = JhcUpdateCheckPatch.extractVersionFromTag(tag);
            String patchVer = obj.optString("patchVersion", "").trim();
            String htmlUrl = obj.optString("htmlUrl", "").trim();
            if (htmlUrl.isEmpty()) {
                htmlUrl = "https://github.com/" + JhcUpdateCheckPatch.REPO_OWNER_NAME + "/releases/tag/" + tag;
            }
            Log.d(JhcUpdateCheckPatch.TAG, "Channel 1 (CDN update.json) matched release: " + tag);
            return new ReleaseCandidate(tag, matchedUrl, ver, patchVer, htmlUrl);
        } catch (Throwable t) {
            Log.w(JhcUpdateCheckPatch.TAG, "Channel 1 (CDN update.json) skipped", t);
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static JSONObject loadTagAssetsCache(SharedPreferences prefs) {
        try {
            String raw = prefs.getString(JhcUpdateCheckPatch.KEY_TAG_ASSETS_CACHE, "");
            if (raw != null && !raw.isEmpty()) {
                return new JSONObject(raw);
            }
        } catch (Throwable ignored) {}
        return new JSONObject();
    }

    private static void saveTagAssetsCache(SharedPreferences prefs, JSONObject cacheObj) {
        try {
            while (cacheObj.length() > 12) {
                java.util.Iterator<String> it = cacheObj.keys();
                if (!it.hasNext()) break;
                cacheObj.remove(it.next());
            }
            prefs.edit().putString(JhcUpdateCheckPatch.KEY_TAG_ASSETS_CACHE, cacheObj.toString()).apply();
        } catch (Throwable ignored) {}
    }

    private static ReleaseCandidate tryCheckViaReleasesAtom(Context context, SharedPreferences prefs) {
        HttpURLConnection atomConn = null;
        try {
            String cachedAtom = prefs.getString(JhcUpdateCheckPatch.KEY_ATOM_CACHE, "");
            String atomEtag = prefs.getString(JhcUpdateCheckPatch.KEY_ATOM_ETAG, "");
            long cachedAt = prefs.getLong(JhcUpdateCheckPatch.KEY_ATOM_CACHED_AT, 0L);

            atomConn = openCleanConnection(JhcUpdateCheckPatch.REPO_RELEASES_ATOM_URL);
            atomConn.setRequestMethod("GET");
            atomConn.setRequestProperty("User-Agent", "YouTube-RVX-Update-Checker");
            if (!atomEtag.isEmpty() && !cachedAtom.isEmpty()) {
                atomConn.setRequestProperty("If-None-Match", atomEtag);
            }
            atomConn.setConnectTimeout(JhcUpdateCheckPatch.CONNECT_TIMEOUT_MS);
            atomConn.setReadTimeout(JhcUpdateCheckPatch.READ_TIMEOUT_MS);

            int code = atomConn.getResponseCode();
            String atom = null;
            if (code == HttpURLConnection.HTTP_NOT_MODIFIED && !cachedAtom.isEmpty()) {
                prefs.edit().putLong(JhcUpdateCheckPatch.KEY_ATOM_CACHED_AT, System.currentTimeMillis()).apply();
                atom = cachedAtom;
            } else if (code == HttpURLConnection.HTTP_OK) {
                atom = readResponseBody(atomConn);
                SharedPreferences.Editor edit = prefs.edit()
                    .putString(JhcUpdateCheckPatch.KEY_ATOM_CACHE, atom)
                    .putLong(JhcUpdateCheckPatch.KEY_ATOM_CACHED_AT, System.currentTimeMillis());
                String nextEtag = atomConn.getHeaderField("ETag");
                if (nextEtag != null && !nextEtag.isEmpty()) {
                    edit.putString(JhcUpdateCheckPatch.KEY_ATOM_ETAG, nextEtag);
                }
                edit.apply();
            } else if (!cachedAtom.isEmpty() && isCacheFreshEnough(cachedAt)) {
                atom = cachedAtom;
            }

            if (atom == null || atom.isEmpty()) {
                return null;
            }

            JSONObject tagAssetsCache = loadTagAssetsCache(prefs);
            boolean tagCacheDirty = false;
            Matcher entryMatcher = Pattern.compile("<entry>(.*?)</entry>", Pattern.DOTALL).matcher(atom);
            int expAttempts = 0;

            while (entryMatcher.find()) {
                String entry = entryMatcher.group(1);
                Matcher tagMatcher = Pattern.compile("(?:/releases/tag/|Repository/[0-9]+/)([^<\"\\s]+)").matcher(entry);
                if (!tagMatcher.find()) continue;
                String candidateTag = tagMatcher.group(1);

                Matcher contentMatcher = Pattern.compile("<content[^>]*>(.*?)</content>", Pattern.DOTALL).matcher(entry);
                String entryContent = contentMatcher.find() ? contentMatcher.group(1) : "";
                PatchInfo pInfo = extractPatchInfo(context, entryContent);

                List<String> expUrls = null;
                JSONArray cachedTagUrls = tagAssetsCache.optJSONArray(candidateTag);
                if (cachedTagUrls != null && cachedTagUrls.length() > 0) {
                    expUrls = new ArrayList<>();
                    for (int i = 0; i < cachedTagUrls.length(); i++) {
                        String u = cachedTagUrls.optString(i, "");
                        if (!u.isEmpty()) expUrls.add(u);
                    }
                } else {
                    if (expAttempts++ >= 5) break;
                    HttpURLConnection expConn = null;
                    try {
                        String assetsUrl = "https://github.com/" + JhcUpdateCheckPatch.REPO_OWNER_NAME + "/releases/expanded_assets/" + candidateTag;
                        expConn = openCleanConnection(assetsUrl);
                        expConn.setRequestMethod("GET");
                        expConn.setRequestProperty("User-Agent", "YouTube-RVX-Update-Checker");
                        expConn.setConnectTimeout(JhcUpdateCheckPatch.CONNECT_TIMEOUT_MS);
                        expConn.setReadTimeout(JhcUpdateCheckPatch.READ_TIMEOUT_MS);
                        int expCode = expConn.getResponseCode();
                        if (expCode == HttpURLConnection.HTTP_OK) {
                            String expBody = readResponseBody(expConn);
                            Matcher linkMatcher = Pattern.compile("href=\"([^\"]*releases/download/[^\"]+)\"").matcher(expBody);
                            expUrls = new ArrayList<>();
                            JSONArray arr = new JSONArray();
                            while (linkMatcher.find()) {
                                String foundHref = linkMatcher.group(1);
                                String fullUrl = foundHref.startsWith("/") ? ("https://github.com" + foundHref) : foundHref;
                                expUrls.add(fullUrl);
                                arr.put(fullUrl);
                            }
                            if (arr.length() > 0) {
                                tagAssetsCache.put(candidateTag, arr);
                                tagCacheDirty = true;
                            }
                        } else if (expCode == 403 || expCode == 429) {
                            Log.w(JhcUpdateCheckPatch.TAG, "expanded_assets throttled (" + expCode + "); stopping Atom asset lookups");
                            break;
                        }
                    } catch (Throwable expErr) {
                        Log.w(JhcUpdateCheckPatch.TAG, "expanded_assets check failed for tag " + candidateTag, expErr);
                    } finally {
                        if (expConn != null) expConn.disconnect();
                    }
                }

                if (expUrls != null) {
                    String matchedUrl = findMatchingUrl(context, expUrls);
                    if (matchedUrl != null) {
                        if (tagCacheDirty) saveTagAssetsCache(prefs, tagAssetsCache);
                        String ver = extractVersionFromUrl(matchedUrl);
                        if (ver.isEmpty()) ver = JhcUpdateCheckPatch.extractVersionFromTag(candidateTag);
                        String chUrl = !pInfo.changelogUrl.isEmpty()
                            ? pInfo.changelogUrl
                            : ("https://github.com/" + JhcUpdateCheckPatch.REPO_OWNER_NAME + "/releases/tag/" + candidateTag);
                        Log.d(JhcUpdateCheckPatch.TAG, "Channel 2 (releases.atom) matched release: " + candidateTag);
                        return new ReleaseCandidate(candidateTag, matchedUrl, ver, pInfo.version, chUrl);
                    }
                }
            }
            if (tagCacheDirty) saveTagAssetsCache(prefs, tagAssetsCache);
        } catch (Throwable t) {
            Log.w(JhcUpdateCheckPatch.TAG, "Channel 2 (releases.atom) failed", t);
        } finally {
            if (atomConn != null) atomConn.disconnect();
        }
        return null;
    }

    private static ReleaseCandidate tryCheckViaGitHubApi(Context context, SharedPreferences prefs) {
        try {
            JSONArray releases = fetchGitHubReleases(prefs);
            ReleaseCandidate best = null;
            for (int i = 0; i < releases.length(); i++) {
                JSONObject rel = releases.optJSONObject(i);
                if (rel == null || rel.optBoolean("draft", false)) continue;
                String tag = rel.optString("tag_name", "").trim();
                if (tag.isEmpty()) continue;

                JSONArray assets = rel.optJSONArray("assets");
                if (assets == null || assets.length() == 0) continue;

                String matchedUrl = findMatchingAsset(context, assets);
                if (matchedUrl == null) continue;

                String candidateVersion = extractVersionFromUrl(matchedUrl);
                if (candidateVersion.isEmpty()) candidateVersion = JhcUpdateCheckPatch.extractVersionFromTag(tag);
                if (best != null && JhcUpdateCheckPatch.compareBuilds(candidateVersion, tag, best.appVersion, best.tag) <= 0) {
                    continue;
                }

                PatchInfo pInfo = extractPatchInfo(context, rel.optString("body", ""));
                String htmlUrl = rel.optString("html_url", "https://github.com/" + JhcUpdateCheckPatch.REPO_OWNER_NAME + "/releases/tag/" + tag);
                best = new ReleaseCandidate(tag, matchedUrl, candidateVersion, pInfo.version, htmlUrl);
            }
            if (best != null) {
                Log.d(JhcUpdateCheckPatch.TAG, "Channel 3 (GitHub Releases API fallback) matched release: " + best.tag);
            }
            return best;
        } catch (Throwable t) {
            Log.w(JhcUpdateCheckPatch.TAG, "Channel 3 (GitHub Releases API fallback) unavailable", t);
            return null;
        }
    }

    static void performCheck(Context context, boolean manualCheck) {
        try {
            tryInstallSecurityProvider(context);
            Context appContext = context.getApplicationContext();
            SharedPreferences prefs = appContext.getSharedPreferences(JhcUpdateCheckPatch.PREFS_NAME, Context.MODE_PRIVATE);

            // Priority 1: Zero-limit Fastly CDN update.json (with ETag)
            ReleaseCandidate candidate = tryCheckViaUpdateJson(context, prefs);

            // Priority 2: Zero-REST-quota GitHub releases.atom + cached expanded_assets
            if (candidate == null) {
                candidate = tryCheckViaReleasesAtom(context, prefs);
            }

            // Priority 3: GitHub Releases REST API fallback (ETag + 403/429 backoff + 7d cache)
            if (candidate == null) {
                candidate = tryCheckViaGitHubApi(context, prefs);
            }

            if (candidate == null) {
                Log.d(JhcUpdateCheckPatch.TAG, "No matching APK found in releases or network unreachable");
                if (manualCheck && context instanceof Activity) {
                    ((Activity) context).runOnUiThread(() -> 
                        JhcUpdateCheckPatch.showToast(context, JhcUpdateCheckPatch.getString("toast_check_failed")));
                }
                return;
            }

            String targetTag = candidate.tag;
            String appVersion = candidate.appVersion;
            String patchVersion = candidate.patchVersion;
            String changelogUrl = candidate.changelogUrl;

            // Record last successful check timestamp only when a valid release response was obtained
            prefs.edit().putLong(JhcUpdateCheckPatch.KEY_LAST_CHECK_TIME, System.currentTimeMillis()).apply();

            boolean isLatest = false;
            if (!JhcUpdateCheckPatch.FORCE_TEST_ALWAYS_SHOW && !manualCheck) {
                if (!JhcUpdateCheckPatch.hasNewerBuild(appVersion, targetTag, getInstalledAppVersion(context), JhcUpdateCheckPatch.EMBEDDED_RELEASE_TAG)) {
                    Log.d(JhcUpdateCheckPatch.TAG, "YouTube is up to date (remote: " + appVersion + ")");
                    return;
                }
            } else if (manualCheck && !JhcUpdateCheckPatch.FORCE_TEST_ALWAYS_SHOW) {
                if (!JhcUpdateCheckPatch.hasNewerBuild(appVersion, targetTag, getInstalledAppVersion(context), JhcUpdateCheckPatch.EMBEDDED_RELEASE_TAG)) {
                    isLatest = true;
                }
            }

            final String finalTag = targetTag;
            final String finalVer = appVersion;
            final String finalPatchVer = patchVersion;
            final String finalChangelog = changelogUrl;
            final boolean finalIsLatest = isLatest;

            if (context instanceof Activity) {
                ((Activity) context).runOnUiThread(() -> 
                    UpdateSheetDialog.showDialog((Activity) context, finalTag, finalVer, finalPatchVer, finalChangelog, finalIsLatest));
            }
        } catch (Throwable t) {
            Log.e(JhcUpdateCheckPatch.TAG, "Error checking updates", t);
        }
    }

    private static class PatchInfo {
        final String version;
        final String changelogUrl;

        PatchInfo(String version, String changelogUrl) {
            this.version = (version != null) ? version : "";
            this.changelogUrl = (changelogUrl != null) ? changelogUrl : "";
        }
    }

    private static String getPatchChangelogUrl(Context context, String patchVersion) {
        if (patchVersion == null || patchVersion.isEmpty()) {
            return "";
        }
        String cleanVer = patchVersion.replaceAll("^[vV]", "");
        boolean isAnddea = JhcUpdateCheckPatch.isRvxTarget(context);
        if (isAnddea) {
            return "https://github.com/lavinhoque33/revanced-patches/releases/tag/v" + cleanVer;
        } else {
            String baseVer = cleanVer.replaceAll("-dualvot\\.[0-9a-zA-Z._-]+", "");
            return "https://github.com/MorpheApp/morphe-patches/releases/tag/v" + baseVer;
        }
    }

    private static PatchInfo extractPatchInfo(Context context, String body) {
        if (body == null || body.isEmpty()) {
            return new PatchInfo("", "");
        }

        String pkg = (context != null) ? context.getPackageName().toLowerCase(Locale.ROOT) : "";
        boolean isMusic = pkg.contains("music");
        boolean isAnddea = JhcUpdateCheckPatch.isRvxTarget(context);

        String[] targetRepos;
        if (isAnddea) {
            targetRepos = new String[] { "lavinhoque33/revanced-patches", "anddea/revanced-patches" };
        } else if (isMusic) {
            targetRepos = new String[] { "MorpheApp/morphe-patches", "sashade8-ship-it/dual-vot-patches" };
        } else {
            targetRepos = new String[] { "sashade8-ship-it/dual-vot-patches", "MorpheApp/morphe-patches" };
        }

        for (String repo : targetRepos) {
            try {
                Pattern pVer = Pattern.compile(Pattern.quote(repo) + "/(?:patches|rvx-patches)-(?:v)?([0-9a-zA-Z._-]+)\\.(?:mpp|reseam)");
                Matcher mVer = pVer.matcher(body);
                if (mVer.find()) {
                    String ver = mVer.group(1);
                    String changelog = "";

                    // For dual-vot patches, link strictly to official upstream MorpheApp base version
                    if (repo.contains("dual-vot") || ver.toLowerCase(Locale.ROOT).contains("dualvot")) {
                        String baseVer = ver.replaceAll("-dualvot\\.[0-9a-zA-Z._-]+", "").replaceAll("^[vV]", "");
                        changelog = "https://github.com/MorpheApp/morphe-patches/releases/tag/v" + baseVer;
                    } else {
                        int startIdx = mVer.end();
                        int nextPatchesIdx = body.indexOf("Patches:", startIdx);
                        String section = (nextPatchesIdx != -1) ? body.substring(startIdx, nextPatchesIdx) : body.substring(startIdx);
                        Pattern pCh = Pattern.compile("https://github\\.com/" + Pattern.quote(repo) + "/releases/tag/[^\\s)\"<>]+");
                        Matcher mCh = pCh.matcher(section);
                        if (mCh.find()) {
                            changelog = mCh.group(0);
                        } else {
                            String cleanVer = ver.replaceAll("^[vV]", "");
                            changelog = "https://github.com/" + repo + "/releases/tag/v" + cleanVer;
                        }
                    }
                    return new PatchInfo(ver, changelog);
                }
            } catch (Throwable ignored) {}
        }

        // Strict brand-aware fallback: NEVER cross Morphe and RVX
        if (isAnddea) {
            try {
                Pattern pAnyVer = Pattern.compile("(lavinhoque33|anddea)/[^/\\s]+/(?:patches|rvx-patches)-(?:v)?([0-9a-zA-Z._-]+)\\.(?:mpp|reseam)");
                Matcher mAnyVer = pAnyVer.matcher(body);
                if (mAnyVer.find()) {
                    String owner = mAnyVer.group(1);
                    String ver = mAnyVer.group(2);
                    String cleanVer = ver.replaceAll("^[vV]", "");
                    String ch = "https://github.com/" + owner + "/revanced-patches/releases/tag/v" + cleanVer;
                    return new PatchInfo(ver, ch);
                }
            } catch (Throwable ignored) {}
            return new PatchInfo("", "");
        } else {
            try {
                Pattern pAnyVer = Pattern.compile("(?:MorpheApp|sashade8-ship-it)/[^/\\s]+/patches-(?:v)?([0-9a-zA-Z._-]+)\\.mpp");
                Matcher mAnyVer = pAnyVer.matcher(body);
                if (mAnyVer.find()) {
                    String ver = mAnyVer.group(1);
                    String cleanVer = ver.replaceAll("^[vV]", "");
                    String ch;
                    if (cleanVer.toLowerCase(Locale.ROOT).contains("dualvot")) {
                        String baseVer = cleanVer.replaceAll("-dualvot\\.[0-9a-zA-Z._-]+", "");
                        ch = "https://github.com/MorpheApp/morphe-patches/releases/tag/v" + baseVer;
                    } else {
                        ch = "https://github.com/MorpheApp/morphe-patches/releases/tag/v" + cleanVer;
                    }
                    return new PatchInfo(ver, ch);
                }
            } catch (Throwable ignored) {}
            return new PatchInfo("", "");
        }
    }

    private static boolean isDevice64Bit() {
        if (Build.SUPPORTED_ABIS != null && Build.SUPPORTED_ABIS.length > 0) {
            for (String abi : Build.SUPPORTED_ABIS) {
                if (abi != null) {
                    String a = abi.toLowerCase(Locale.ROOT);
                    if (a.contains("arm64") || a.contains("aarch64") || a.contains("x86_64") || a.contains("mips64")) {
                        return true;
                    }
                }
            }
        }
        return false;
    }

    private static String findMatchingUrl(Context context, java.util.List<String> urls) {
        if (urls == null || urls.isEmpty()) return null;

        boolean is64Bit = isDevice64Bit();
        String pkg = (context != null) ? context.getPackageName().toLowerCase(Locale.ROOT) : "";
        boolean isMusic = pkg.contains("music");
        boolean isRvx = JhcUpdateCheckPatch.isRvxTarget(context);

        String exactArchUrl = null;
        String universalUrl = null;
        String fallbackArchUrl = null;
        String genericFallbackUrl = null;

        for (String url : urls) {
            if (url == null || url.isEmpty()) continue;
            String name = url.toLowerCase(Locale.ROOT);
            int lastSlash = name.lastIndexOf('/');
            if (lastSlash != -1) name = name.substring(lastSlash + 1);
            int queryIdx = name.indexOf('?');
            if (queryIdx != -1) name = name.substring(0, queryIdx);

            // 1. Only look for non-root app .apk packages; strictly ignore .zip modules & patcher app APKs
            if (!name.endsWith(".apk") || name.contains("module") || name.endsWith(".zip") || name.contains("patcher")) {
                continue;
            }

            // 2. Music vs YouTube separation:
            if (isMusic && !name.contains("music")) continue;
            if (!isMusic && name.contains("music")) continue;

            // 3. Brand separation (RVX / RVext / generic YouTube Non-Root vs Morphe):
            if (isRvx) {
                if (name.contains("morphe")) continue;
                boolean matchesRvxBrand = name.contains("rvx")
                    || name.contains("rvext")
                    || name.contains("extended")
                    || name.contains("youtube")
                    || name.contains("nonroot");
                if (!matchesRvxBrand) continue;
            } else {
                if (!name.contains("morphe")) continue;
                if (name.contains("revanced-extended") || name.contains("extended")) continue;
            }

            // 4. Architecture matching (arm64-v8a vs arm-v7a vs universal vs generic non-root):
            boolean isArm64Asset = name.contains("arm64") || name.contains("aarch64");
            boolean isArmV7Asset = name.contains("arm-v7a") || name.contains("armeabi-v7a") || name.contains("armv7");
            boolean isUniversalAsset = name.contains("-all.")
                || name.contains("_all.")
                || name.contains(".all.")
                || name.contains("universal")
                || name.contains("nonroot");

            if (is64Bit) {
                // 64-bit device: arm64 > universal/nonroot > arm-v7a > generic matching .apk
                if (isArm64Asset) {
                    exactArchUrl = url;
                } else if (isUniversalAsset) {
                    universalUrl = url;
                } else if (isArmV7Asset) {
                    fallbackArchUrl = url;
                } else if (genericFallbackUrl == null) {
                    genericFallbackUrl = url;
                }
            } else {
                // 32-bit device: arm-v7a > universal/nonroot > generic matching .apk (never arm64)
                if (isArm64Asset) {
                    continue;
                }
                if (isArmV7Asset) {
                    exactArchUrl = url;
                } else if (isUniversalAsset) {
                    universalUrl = url;
                } else if (genericFallbackUrl == null) {
                    genericFallbackUrl = url;
                }
            }
        }

        if (exactArchUrl != null) return exactArchUrl;
        if (universalUrl != null) return universalUrl;
        if (fallbackArchUrl != null) return fallbackArchUrl;
        return genericFallbackUrl;
    }

    private static String findMatchingAsset(Context context, JSONArray assets) {
        if (assets == null) return null;
        java.util.List<String> urls = new java.util.ArrayList<>();
        for (int i = 0; i < assets.length(); i++) {
            JSONObject asset = assets.optJSONObject(i);
            if (asset != null) {
                String u = asset.optString("browser_download_url", "");
                if (!u.isEmpty()) urls.add(u);
            }
        }
        return findMatchingUrl(context, urls);
    }

    private static String extractVersionFromUrl(String url) {
        try {
            String target = url == null ? "" : url;
            int lastSlash = target.lastIndexOf('/');
            if (lastSlash != -1) target = target.substring(lastSlash + 1);
            Matcher matcher = Pattern.compile("(?i)(?:^|[._-])v?([0-9]+\\.[0-9]+(?:\\.[0-9]+)+)")
                .matcher(target);
            if (matcher.find()) return matcher.group(1);
        } catch (Throwable ignored) {}
        return "";
    }

    static String getInstalledAppVersion(Context context) {
        try {
            String version = context.getPackageManager()
                .getPackageInfo(context.getPackageName(), 0).versionName;
            return version == null ? "" : version;
        } catch (Throwable ignored) {
            return "";
        }
    }

    private static JSONArray fetchGitHubReleases(SharedPreferences prefs) throws Exception {
        String cachedJson = prefs.getString(JhcUpdateCheckPatch.KEY_CACHED_RELEASES, "");
        String etag = prefs.getString(JhcUpdateCheckPatch.KEY_GITHUB_ETAG, "");
        long cachedAt = prefs.getLong(JhcUpdateCheckPatch.KEY_CACHE_UPDATED_AT, 0L);
        long now = System.currentTimeMillis();
        long limitUntil = prefs.getLong(JhcUpdateCheckPatch.KEY_GITHUB_RATE_LIMIT_UNTIL, 0L);

        if (now < limitUntil) {
            if (!cachedJson.isEmpty() && isCacheFreshEnough(cachedAt)) {
                Log.d(JhcUpdateCheckPatch.TAG, "GitHub REST cooldown active; returning cached releases");
                return new JSONArray(cachedJson);
            }
            throw new IOException("GitHub API cooldown active");
        }

        HttpURLConnection conn = openCleanConnection(JhcUpdateCheckPatch.REPO_RELEASES_API);
        try {
            conn.setRequestMethod("GET");
            conn.setRequestProperty("Accept", "application/vnd.github+json");
            conn.setRequestProperty("User-Agent", "YouTube-RVX-Update-Checker");
            if (!etag.isEmpty() && !cachedJson.isEmpty()) conn.setRequestProperty("If-None-Match", etag);
            conn.setConnectTimeout(JhcUpdateCheckPatch.CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(JhcUpdateCheckPatch.READ_TIMEOUT_MS);

            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_NOT_MODIFIED && !cachedJson.isEmpty()) {
                prefs.edit().putLong(JhcUpdateCheckPatch.KEY_CACHE_UPDATED_AT, System.currentTimeMillis()).apply();
                return new JSONArray(cachedJson);
            }
            if (code == HttpURLConnection.HTTP_OK) {
                String json = readResponseBody(conn);
                JSONArray releases = new JSONArray(json);
                SharedPreferences.Editor edit = prefs.edit()
                    .putString(JhcUpdateCheckPatch.KEY_CACHED_RELEASES, json)
                    .putLong(JhcUpdateCheckPatch.KEY_CACHE_UPDATED_AT, System.currentTimeMillis())
                    .remove(JhcUpdateCheckPatch.KEY_GITHUB_RATE_LIMIT_UNTIL);
                String responseEtag = conn.getHeaderField("ETag");
                if (responseEtag != null && !responseEtag.isEmpty()) edit.putString(JhcUpdateCheckPatch.KEY_GITHUB_ETAG, responseEtag);
                edit.apply();
                return releases;
            }
            if (code == HttpURLConnection.HTTP_FORBIDDEN || code == 429) {
                long backoffMs = parseRetryDelayMs(conn);
                prefs.edit().putLong(JhcUpdateCheckPatch.KEY_GITHUB_RATE_LIMIT_UNTIL, System.currentTimeMillis() + backoffMs).apply();
            }
            if (!cachedJson.isEmpty() && isCacheFreshEnough(cachedAt)) {
                Log.w(JhcUpdateCheckPatch.TAG, "GitHub API returned " + code + "; using cached release data");
                return new JSONArray(cachedJson);
            }
            throw new IOException("GitHub API returned HTTP " + code);
        } finally {
            conn.disconnect();
        }
    }
}
