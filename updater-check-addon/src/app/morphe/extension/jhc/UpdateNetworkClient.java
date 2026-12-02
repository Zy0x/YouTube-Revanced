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

    static void performCheck(Context context, boolean manualCheck) {
        try {
            tryInstallSecurityProvider(context);
            Context appContext = context.getApplicationContext();
            SharedPreferences prefs = appContext.getSharedPreferences(JhcUpdateCheckPatch.PREFS_NAME, Context.MODE_PRIVATE);

            String targetTag = null;
            String downloadUrl = null;
            String appVersion = "";
            String patchVersion = "";
            String changelogUrl = null;

            // Primary source: GitHub Releases API, with ETag and cached-response support.
            try {
                JSONArray releases = fetchGitHubReleases(prefs);
                for (int i = 0; i < releases.length(); i++) {
                    JSONObject rel = releases.getJSONObject(i);
                    String tag = rel.optString("tag_name", "").trim();
                    if (tag.isEmpty()) continue;

                    JSONArray assets = rel.optJSONArray("assets");
                    if (assets == null || assets.length() == 0) continue;

                    String matchedUrl = findMatchingAsset(context, assets);
                    if (matchedUrl == null) continue;

                    String candidateVersion = extractVersionFromUrl(matchedUrl);
                    if (candidateVersion.isEmpty()) candidateVersion = JhcUpdateCheckPatch.extractVersionFromTag(tag);
                    if (targetTag != null && JhcUpdateCheckPatch.compareBuilds(candidateVersion, tag, appVersion, targetTag) <= 0) continue;

                    PatchInfo pInfo = extractPatchInfo(context, rel.optString("body", ""));
                    targetTag = tag;
                    downloadUrl = matchedUrl;
                    appVersion = candidateVersion;
                    patchVersion = pInfo.version.isEmpty() ? "YouTube RVX" : pInfo.version;
                    changelogUrl = rel.optString("html_url", "https://github.com/" + JhcUpdateCheckPatch.REPO_OWNER_NAME + "/releases/tag/" + tag);
                    Log.d(JhcUpdateCheckPatch.TAG, "GitHub Releases API matched release: " + targetTag);
                }
            } catch (Throwable t) {
                Log.w(JhcUpdateCheckPatch.TAG, "GitHub Releases API/cache unavailable; trying fallback channels", t);
            }

            // Channel 1 (Primary / Fastly CDN): raw.githubusercontent.com README.md
            if (targetTag == null || downloadUrl == null) try {
                HttpURLConnection conn = openCleanConnection(JhcUpdateCheckPatch.RAW_README_URL);
                conn.setRequestMethod("GET");
                conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
                conn.setConnectTimeout(JhcUpdateCheckPatch.CONNECT_TIMEOUT_MS);
                conn.setReadTimeout(JhcUpdateCheckPatch.READ_TIMEOUT_MS);

                if (conn.getResponseCode() == 200) {
                    BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream()));
                    StringBuilder sb = new StringBuilder();
                    String line;
                    while ((line = reader.readLine()) != null) {
                        sb.append(line).append("\n");
                    }
                    reader.close();
                    conn.disconnect();

                    String content = sb.toString();
                    String pkg = (context != null) ? context.getPackageName().toLowerCase(Locale.ROOT) : "";
                    boolean isMusic = pkg.contains("music");
                    boolean isRvx = JhcUpdateCheckPatch.isRvxTarget(context);
                    boolean is64Bit = isDevice64Bit();

                    String marker;
                    if (isMusic) {
                        if (isRvx) {
                            marker = is64Bit ? "<!--ytm-rvx-apk-arm64-->" : "<!--ytm-rvx-apk-armv7-->";
                        } else {
                            marker = is64Bit ? "<!--ytm-morphe-apk-arm64-->" : "<!--ytm-morphe-apk-armv7-->";
                        }
                    } else {
                        marker = isRvx ? "<!--yt-rvx-apk-->" : "<!--yt-morphe-apk-->";
                    }

                    String endMarker = marker.replace("<!--", "<!--/");
                    String patStr = Pattern.quote(marker) + ".*?\\[.*?\\]\\((https://github\\.com/[^/]+/[^/]+/releases/download/([0-9]+)/([^\\)]+))\\).*?" + Pattern.quote(endMarker);
                    Matcher m = Pattern.compile(patStr, Pattern.DOTALL).matcher(content);
                    if (m.find()) {
                        downloadUrl = m.group(1);
                        targetTag = m.group(2);
                        String fname = m.group(3);
                        appVersion = extractVersionFromUrl(fname);
                        changelogUrl = "https://github.com/" + JhcUpdateCheckPatch.REPO_OWNER_NAME + "/releases/tag/" + targetTag;

                        // Fetch exact patch version and changelog from update JSON
                        try {
                            String jsonFname;
                            if (isMusic) {
                                String arch = is64Bit ? "arm64-v8a" : "arm-v7a";
                                jsonFname = (isRvx ? "youtube-music-extended (" : "youtube-music-morphe (") + arch + ")-update.json";
                            } else {
                                jsonFname = isRvx ? "youtube-extended-update.json" : "youtube-morphe-update.json";
                            }
                            String encFname = java.net.URLEncoder.encode(jsonFname, "UTF-8").replace("+", "%20");
                            String jsonUrl = JhcUpdateCheckPatch.RAW_UPDATE_BASE_URL + encFname;
                            HttpURLConnection jConn = openCleanConnection(jsonUrl);
                            jConn.setRequestMethod("GET");
                            jConn.setRequestProperty("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
                            jConn.setConnectTimeout(6000);
                            jConn.setReadTimeout(6000);
                            if (jConn.getResponseCode() == 200) {
                                BufferedReader jReader = new BufferedReader(new InputStreamReader(jConn.getInputStream()));
                                StringBuilder jSb = new StringBuilder();
                                String jLine;
                                while ((jLine = jReader.readLine()) != null) jSb.append(jLine);
                                jReader.close();
                                jConn.disconnect();
                                JSONObject jObj = new JSONObject(jSb.toString());
                                String verStr = jObj.optString("version", "");
                                Matcher pMat = Pattern.compile("\\(p([0-9a-zA-Z._-]+)").matcher(verStr);
                                if (pMat.find()) {
                                    patchVersion = pMat.group(1);
                                    String patchCh = getPatchChangelogUrl(context, patchVersion);
                                    if (!patchCh.isEmpty()) {
                                        changelogUrl = patchCh;
                                    }
                                }
                            } else {
                                jConn.disconnect();
                            }
                        } catch (Throwable ignored) {}

                        Log.d(JhcUpdateCheckPatch.TAG, "Channel 1 (raw README CDN) matched successfully! Tag=" + targetTag + ", ver=" + appVersion);
                    }
                } else {
                    conn.disconnect();
                }
            } catch (Throwable t) {
                Log.w(JhcUpdateCheckPatch.TAG, "Channel 1 (raw README CDN) check failed, falling back", t);
            }

            // Channel 2 (Backup / Zero Rate Limit): releases.atom with Lookback Scan
            if (targetTag == null || downloadUrl == null) {
                try {
                    String atomUrl = "https://github.com/" + JhcUpdateCheckPatch.REPO_OWNER_NAME + "/releases.atom";
                    HttpURLConnection atomConn = openCleanConnection(atomUrl);
                    atomConn.setRequestMethod("GET");
                    atomConn.setRequestProperty("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
                    atomConn.setConnectTimeout(JhcUpdateCheckPatch.CONNECT_TIMEOUT_MS);
                    atomConn.setReadTimeout(JhcUpdateCheckPatch.READ_TIMEOUT_MS);

                    if (atomConn.getResponseCode() == 200) {
                        BufferedReader reader = new BufferedReader(new InputStreamReader(atomConn.getInputStream()));
                        StringBuilder sb = new StringBuilder();
                        String line;
                        while ((line = reader.readLine()) != null) {
                            sb.append(line).append("\n");
                        }
                        reader.close();
                        atomConn.disconnect();

                        String atom = sb.toString();
                        Matcher entryMatcher = Pattern.compile("<entry>(.*?)</entry>", Pattern.DOTALL).matcher(atom);
                        int expAttempts = 0;
                        while (entryMatcher.find()) {
                            String entry = entryMatcher.group(1);
                            Matcher tagMatcher = Pattern.compile("(?:/releases/tag/|Repository/[0-9]+/)([^<\\\"\\s]+)").matcher(entry);
                            if (!tagMatcher.find()) continue;
                            String candidateTag = tagMatcher.group(1);

                            Matcher contentMatcher = Pattern.compile("<content[^>]*>(.*?)</content>", Pattern.DOTALL).matcher(entry);
                            String entryContent = contentMatcher.find() ? contentMatcher.group(1) : "";

                            PatchInfo pInfo = extractPatchInfo(context, entryContent);
                            if (expAttempts++ >= 5) {
                                break;
                            }

                            // Query expanded_assets for this candidate tag
                            try {
                                String assetsUrl = "https://github.com/" + JhcUpdateCheckPatch.REPO_OWNER_NAME + "/releases/expanded_assets/" + candidateTag;
                                HttpURLConnection expConn = openCleanConnection(assetsUrl);
                                expConn.setRequestMethod("GET");
                                expConn.setRequestProperty("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
                                expConn.setConnectTimeout(JhcUpdateCheckPatch.CONNECT_TIMEOUT_MS);
                                expConn.setReadTimeout(JhcUpdateCheckPatch.READ_TIMEOUT_MS);
                                if (expConn.getResponseCode() == 200) {
                                    BufferedReader expReader = new BufferedReader(new InputStreamReader(expConn.getInputStream()));
                                    StringBuilder expSb = new StringBuilder();
                                    String expLine;
                                    while ((expLine = expReader.readLine()) != null) expSb.append(expLine);
                                    expReader.close();
                                    expConn.disconnect();

                                    Matcher linkMatcher = Pattern.compile("href=\"([^\"]*releases/download/[^\"]+)\"").matcher(expSb.toString());
                                    List<String> expUrls = new ArrayList<>();
                                    while (linkMatcher.find()) {
                                        String foundHref = linkMatcher.group(1);
                                        expUrls.add(foundHref.startsWith("/") ? ("https://github.com" + foundHref) : foundHref);
                                    }
                                    String matchedUrl = findMatchingUrl(context, expUrls);
                                    if (matchedUrl != null) {
                                        targetTag = candidateTag;
                                        downloadUrl = matchedUrl;
                                        appVersion = extractVersionFromUrl(matchedUrl);
                                        patchVersion = pInfo.version.isEmpty() ? "YouTube RVX" : pInfo.version;
                                        changelogUrl = !pInfo.changelogUrl.isEmpty() ? pInfo.changelogUrl : ("https://github.com/" + JhcUpdateCheckPatch.REPO_OWNER_NAME + "/releases/tag/" + candidateTag);
                                        Log.d(JhcUpdateCheckPatch.TAG, "Channel 2 (releases.atom lookback) matched successfully! Tag=" + targetTag);
                                        break;
                                    }
                                } else {
                                    expConn.disconnect();
                                }
                            } catch (Throwable expErr) {
                                Log.w(JhcUpdateCheckPatch.TAG, "expanded_assets check failed for tag " + candidateTag, expErr);
                            }
                        }
                    } else {
                        atomConn.disconnect();
                    }
                } catch (Throwable t) {
                    Log.e(JhcUpdateCheckPatch.TAG, "Channel 2 (releases.atom) failed", t);
                }
            }

            if (targetTag == null || downloadUrl == null) {
                Log.d(JhcUpdateCheckPatch.TAG, "No matching APK found in releases or network unreachable");
                if (manualCheck && context instanceof Activity) {
                    ((Activity) context).runOnUiThread(() -> 
                        JhcUpdateCheckPatch.showToast(context, JhcUpdateCheckPatch.getString("toast_check_failed")));
                }
                return;
            }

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
                Pattern pVer = Pattern.compile(Pattern.quote(repo) + "/patches-(?:v)?([0-9a-zA-Z._-]+)\\.mpp");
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
                Pattern pAnyVer = Pattern.compile("(lavinhoque33|anddea)/[^/\\s]+/patches-(?:v)?([0-9a-zA-Z._-]+)\\.mpp");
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

        for (String url : urls) {
            if (url == null || url.isEmpty()) continue;
            String name = url.toLowerCase(Locale.ROOT);
            int lastSlash = name.lastIndexOf('/');
            if (lastSlash != -1) name = name.substring(lastSlash + 1);

            // 1. Only look for non-root .apk packages; strictly ignore Magisk/KernelSU .zip modules
            if (!name.endsWith(".apk") || name.contains("module") || name.endsWith(".zip")) {
                continue;
            }

            // 2. Music vs YouTube separation:
            if (isMusic && !name.contains("music")) continue;
            if (!isMusic && name.contains("music")) continue;

            // 3. Brand separation (RVX vs Morphe):
            if (isRvx) {
                if (name.contains("morphe")) continue;
                if (!name.contains("rvx")) continue;
            } else {
                if (!name.contains("morphe")) continue;
                if (name.contains("revanced-extended") || name.contains("extended")) continue;
            }

            // 4. Architecture matching (arm64-v8a vs arm-v7a vs all):
            boolean isArm64Asset = name.contains("arm64") || name.contains("aarch64");
            boolean isArmV7Asset = name.contains("arm-v7a") || name.contains("armeabi-v7a") || name.contains("armv7");
            boolean isUniversalAsset = name.contains("-all.") || name.contains("universal") || name.contains("-nonroot");

            if (is64Bit) {
                // 64-bit device:
                // Primary: arm64
                // Secondary: universal (-all)
                // Fallback: arm-v7a (32-bit compat)
                if (isArm64Asset) {
                    exactArchUrl = url;
                } else if (isUniversalAsset) {
                    universalUrl = url;
                } else if (isArmV7Asset) {
                    fallbackArchUrl = url;
                }
            } else {
                // 32-bit device:
                // Primary: arm-v7a
                // Secondary: universal (-all)
                // STRICTLY DISALLOW arm64 (cannot run on 32-bit hardware)
                if (isArm64Asset) {
                    continue;
                }
                if (isArmV7Asset) {
                    exactArchUrl = url;
                } else if (isUniversalAsset) {
                    universalUrl = url;
                }
            }
        }

        if (exactArchUrl != null) return exactArchUrl;
        if (universalUrl != null) return universalUrl;
        return fallbackArchUrl;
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
            Matcher matcher = Pattern.compile("(?i)\\.v([0-9]+(?:\\.[0-9]+){1,3})")
                .matcher(url == null ? "" : url);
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
        HttpURLConnection conn = openCleanConnection(JhcUpdateCheckPatch.REPO_RELEASES_API);
        try {
            conn.setRequestMethod("GET");
            conn.setRequestProperty("Accept", "application/vnd.github+json");
            conn.setRequestProperty("User-Agent", "YouTube-RVX-Update-Checker");
            if (!etag.isEmpty()) conn.setRequestProperty("If-None-Match", etag);
            conn.setConnectTimeout(JhcUpdateCheckPatch.CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(JhcUpdateCheckPatch.READ_TIMEOUT_MS);

            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_NOT_MODIFIED && !cachedJson.isEmpty()) {
                prefs.edit().putLong(JhcUpdateCheckPatch.KEY_CACHE_UPDATED_AT, System.currentTimeMillis()).apply();
                return new JSONArray(cachedJson);
            }
            if (code == HttpURLConnection.HTTP_OK) {
                BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream(), "UTF-8"));
                StringBuilder body = new StringBuilder();
                String line;
                while ((line = reader.readLine()) != null) body.append(line);
                reader.close();
                String json = body.toString();
                JSONArray releases = new JSONArray(json);
                SharedPreferences.Editor edit = prefs.edit()
                    .putString(JhcUpdateCheckPatch.KEY_CACHED_RELEASES, json)
                    .putLong(JhcUpdateCheckPatch.KEY_CACHE_UPDATED_AT, System.currentTimeMillis());
                String responseEtag = conn.getHeaderField("ETag");
                if (responseEtag != null && !responseEtag.isEmpty()) edit.putString(JhcUpdateCheckPatch.KEY_GITHUB_ETAG, responseEtag);
                edit.apply();
                return releases;
            }
            long cacheAge = System.currentTimeMillis() - prefs.getLong(JhcUpdateCheckPatch.KEY_CACHE_UPDATED_AT, 0L);
            if (!cachedJson.isEmpty() && cacheAge >= 0L && cacheAge < 7L * 24L * 60L * 60L * 1000L) {
                Log.w(JhcUpdateCheckPatch.TAG, "GitHub API returned " + code + "; using cached release data");
                return new JSONArray(cachedJson);
            }
            throw new IOException("GitHub API returned HTTP " + code);
        } finally {
            conn.disconnect();
        }
    }
}
