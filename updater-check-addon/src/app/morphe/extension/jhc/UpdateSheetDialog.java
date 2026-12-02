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

final class UpdateSheetDialog {
    // --- ACCURATE THEME DETECTION (Morphe Utils, ThemeUtils, DecorView, Attributes, System) ---
    private static boolean isDarkTheme(Activity activity) {
        if (activity == null) return true;

        // 1. Morphe / ReVanced internal API via reflection
        try {
            Class<?> utilsClass = Class.forName("app.morphe.extension.shared.Utils");
            Method isDarkMethod = utilsClass.getMethod("isDarkModeEnabled");
            Object result = isDarkMethod.invoke(null);
            if (result instanceof Boolean) {
                return (Boolean) result;
            }
        } catch (Throwable ignored) {}

        // 2. ThemeUtils getDialogBackgroundColor via reflection
        try {
            Class<?> themeUtilsClass = Class.forName("app.morphe.extension.shared.theme.ThemeUtils");
            Method getBgMethod = themeUtilsClass.getMethod("getDialogBackgroundColor");
            Object result = getBgMethod.invoke(null);
            if (result instanceof Integer) {
                return isColorDark((Integer) result);
            }
        } catch (Throwable ignored) {}

        // 3. SharedPreferences of Morphe
        try {
            SharedPreferences sp = activity.getSharedPreferences(activity.getPackageName() + "_preferences", Context.MODE_PRIVATE);
            if (sp.contains("morphe_theme_last_used_dark_mode")) {
                return sp.getBoolean("morphe_theme_last_used_dark_mode", true);
            }
        } catch (Throwable ignored) {}

        // 4. Activity DecorView background color
        try {
            if (activity.getWindow() != null && activity.getWindow().getDecorView() != null) {
                Drawable decorBg = activity.getWindow().getDecorView().getBackground();
                if (decorBg instanceof ColorDrawable) {
                    int c = ((ColorDrawable) decorBg).getColor();
                    if (c != 0) return isColorDark(c);
                }
            }
        } catch (Throwable ignored) {}

        // 5. Activity Theme attributes
        try {
            TypedValue tv = new TypedValue();
            if (activity.getTheme().resolveAttribute(android.R.attr.colorBackground, tv, true)) {
                if (tv.type >= TypedValue.TYPE_FIRST_COLOR_INT && tv.type <= TypedValue.TYPE_LAST_COLOR_INT) {
                    return isColorDark(tv.data);
                }
            }
            if (activity.getTheme().resolveAttribute(android.R.attr.windowBackground, tv, true)) {
                if (tv.type >= TypedValue.TYPE_FIRST_COLOR_INT && tv.type <= TypedValue.TYPE_LAST_COLOR_INT) {
                    return isColorDark(tv.data);
                }
            }
            if (activity.getTheme().resolveAttribute(android.R.attr.isLightTheme, tv, true)) {
                return (tv.data == 0);
            }
        } catch (Throwable ignored) {}

        // 6. System Configuration uiMode
        try {
            int uiMode = activity.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
            if (uiMode == Configuration.UI_MODE_NIGHT_YES) return true;
            if (uiMode == Configuration.UI_MODE_NIGHT_NO) return false;
        } catch (Throwable ignored) {}

        return true;
    }

    private static boolean isColorDark(int color) {
        double lum = (0.299 * Color.red(color) + 0.587 * Color.green(color) + 0.114 * Color.blue(color)) / 255.0;
        return lum < 0.5;
    }

    // --- Compact Material-style release sheet ---
    static void showDialog(Activity activity, String tag, String version, String patchVersion, String changelogUrl, boolean isLatest) {
        if (activity == null || activity.isFinishing() || activity.isDestroyed()) return;

        try {
            float density = activity.getResources().getDisplayMetrics().density;
            DisplayMetrics metrics = activity.getResources().getDisplayMetrics();
            boolean dark = isDarkTheme(activity);
            int surface = resolveThemeColor(activity, android.R.attr.colorBackground, dark ? 0xFF201D1A : 0xFFFFFBF7);
            int onSurface = resolveThemeColor(activity, android.R.attr.textColorPrimary, dark ? 0xFFF2EEE9 : 0xFF211F1C);
            int onSurfaceVariant = resolveThemeColor(activity, android.R.attr.textColorSecondary, dark ? 0xFFCAC4BE : 0xFF625D58);
            int primary = resolveThemeColor(activity, android.R.attr.colorAccent, dark ? 0xFFFFB4A8 : 0xFFBA1A1A);
            int container = mixColor(surface, onSurface, dark ? 0.12f : 0.055f);
            int outline = mixColor(surface, onSurface, dark ? 0.22f : 0.14f);

            Dialog dialog = new Dialog(activity, android.R.style.Theme_Translucent_NoTitleBar);
            dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
            dialog.setCancelable(true);

            FrameLayout backdrop = new FrameLayout(activity);
            backdrop.setBackgroundColor(dark ? 0x99000000 : 0x66000000);
            backdrop.setOnClickListener(v -> dialog.dismiss());

            MaxHeightScrollView scroll = new MaxHeightScrollView(activity);
            scroll.setFillViewport(false);
            scroll.setVerticalScrollBarEnabled(false);
            scroll.setMaxHeight((int) (metrics.heightPixels * 0.88f));
            scroll.setBackground(makeRoundedBackground(surface, outline, dp(28, density), true));
            scroll.setClipToOutline(true);
            scroll.setClickable(true);

            LinearLayout sheet = new LinearLayout(activity);
            sheet.setOrientation(LinearLayout.VERTICAL);
            sheet.setPadding(dp(24, density), dp(10, density), dp(24, density), dp(24, density));

            View handle = new View(activity);
            LinearLayout.LayoutParams handleLp = new LinearLayout.LayoutParams(dp(32, density), dp(4, density));
            handleLp.gravity = Gravity.CENTER_HORIZONTAL;
            handleLp.bottomMargin = dp(20, density);
            handle.setLayoutParams(handleLp);
            handle.setBackground(makeRoundedBackground(outline, 0, dp(4, density), false));
            sheet.addView(handle);

            LinearLayout heading = new LinearLayout(activity);
            heading.setOrientation(LinearLayout.HORIZONTAL);
            heading.setGravity(Gravity.CENTER_VERTICAL);

            TextView statusIcon = new TextView(activity);
            statusIcon.setText(isLatest ? "✓" : "↑");
            statusIcon.setTextSize(24);
            statusIcon.setTypeface(Typeface.DEFAULT_BOLD);
            statusIcon.setTextColor(surface);
            statusIcon.setGravity(Gravity.CENTER);
            statusIcon.setContentDescription(isLatest ? JhcUpdateCheckPatch.getString("status_latest") : JhcUpdateCheckPatch.getString("status_update"));
            statusIcon.setBackground(makeRoundedBackground(primary, 0, dp(16, density), false));
            LinearLayout.LayoutParams iconLp = new LinearLayout.LayoutParams(dp(48, density), dp(48, density));
            iconLp.rightMargin = dp(16, density);
            statusIcon.setLayoutParams(iconLp);
            heading.addView(statusIcon);

            LinearLayout headingText = new LinearLayout(activity);
            headingText.setOrientation(LinearLayout.VERTICAL);
            headingText.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

            TextView title = new TextView(activity);
            title.setText(JhcUpdateCheckPatch.getString(isLatest ? "title_latest" : "title"));
            title.setTextColor(onSurface);
            title.setTextSize(20);
            title.setTypeface(Typeface.DEFAULT_BOLD);
            title.setMaxLines(2);
            headingText.addView(title);

            TextView subtitle = new TextView(activity);
            subtitle.setText(JhcUpdateCheckPatch.getAppDisplayName(activity) + "  ·  " + (version == null || version.isEmpty() ? tag : "v" + version));
            subtitle.setTextColor(onSurfaceVariant);
            subtitle.setTextSize(14);
            subtitle.setPadding(0, dp(3, density), 0, 0);
            headingText.addView(subtitle);
            heading.addView(headingText);
            sheet.addView(heading);

            TextView description = new TextView(activity);
            description.setText(JhcUpdateCheckPatch.getString(isLatest ? "description_latest" : "description_update"));
            description.setTextColor(onSurfaceVariant);
            description.setTextSize(14);
            description.setLineSpacing(dp(2, density), 1f);
            LinearLayout.LayoutParams descriptionLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            descriptionLp.topMargin = dp(18, density);
            description.setLayoutParams(descriptionLp);
            sheet.addView(description);

            LinearLayout details = new LinearLayout(activity);
            details.setOrientation(LinearLayout.VERTICAL);
            details.setPadding(dp(16, density), dp(8, density), dp(16, density), dp(8, density));
            details.setBackground(makeRoundedBackground(container, outline, dp(20, density), true));
            LinearLayout.LayoutParams detailsLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            detailsLp.topMargin = dp(18, density);
            details.setLayoutParams(detailsLp);

            appendValueRow(activity, details, JhcUpdateCheckPatch.getString("installed_version"), UpdateNetworkClient.getInstalledAppVersion(activity), onSurfaceVariant, onSurface, density);
            appendValueRow(activity, details, JhcUpdateCheckPatch.getString("available_version"), tag, onSurfaceVariant, onSurface, density);
            if (patchVersion != null && !patchVersion.isEmpty() && !"YouTube RVX".equals(patchVersion)) {
                appendValueRow(activity, details, JhcUpdateCheckPatch.getString("patch_version"), patchVersion, onSurfaceVariant, onSurface, density);
            }
            sheet.addView(details);

            if (changelogUrl != null && !changelogUrl.isEmpty()) {
                TextView releaseNotes = new TextView(activity);
                releaseNotes.setText(JhcUpdateCheckPatch.getString("release_notes"));
                releaseNotes.setTextColor(primary);
                releaseNotes.setTextSize(14);
                releaseNotes.setFocusable(true);
                releaseNotes.setClickable(true);
                releaseNotes.setGravity(Gravity.CENTER_VERTICAL);
                releaseNotes.setMinHeight(dp(48, density));
                releaseNotes.setOnClickListener(v -> openUrl(activity, changelogUrl));
                sheet.addView(releaseNotes);
            }

            TextView openRelease = createButton(activity, JhcUpdateCheckPatch.getString("open_release_btn"), primary, surface, density, 15);
            openRelease.setMinHeight(dp(52, density));
            openRelease.setContentDescription(JhcUpdateCheckPatch.getString("open_release_btn"));
            openRelease.setOnClickListener(v -> {
                dialog.dismiss();
                openUrl(activity, changelogUrl);
            });
            LinearLayout.LayoutParams primaryLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            primaryLp.topMargin = dp(8, density);
            openRelease.setLayoutParams(primaryLp);
            sheet.addView(openRelease);

            TextView close = new TextView(activity);
            close.setText(JhcUpdateCheckPatch.getString("btn_close"));
            close.setTextColor(onSurfaceVariant);
            close.setTextSize(14);
            close.setGravity(Gravity.CENTER);
            close.setMinHeight(dp(48, density));
            close.setFocusable(true);
            close.setClickable(true);
            close.setOnClickListener(v -> dialog.dismiss());
            sheet.addView(close);

            scroll.addView(sheet);
            FrameLayout.LayoutParams sheetLp;
            if (metrics.widthPixels > metrics.heightPixels) {
                scroll.setMaxHeight(Math.min(metrics.heightPixels - dp(32, density), dp(520, density)));
                scroll.setBackground(makeRoundedBackground(surface, outline, dp(28, density), false));
                sheet.setPadding(dp(28, density), dp(20, density), dp(28, density), dp(20, density));
                sheetLp = new FrameLayout.LayoutParams(Math.min(metrics.widthPixels - dp(32, density), dp(560, density)), ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER);
            } else {
                sheetLp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM);
            }
            backdrop.addView(scroll, sheetLp);
            dialog.setContentView(backdrop);

            Window window = dialog.getWindow();
            if (window != null) {
                window.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
                window.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
                window.setDimAmount(0f);
                window.setNavigationBarColor(surface);
            }
            dialog.show();
        } catch (Throwable t) {
            Log.e(JhcUpdateCheckPatch.TAG, "Error displaying update dialog", t);
        }
    }

    private static void appendValueRow(Context context, LinearLayout parent, String label, String value, int labelColor, int valueColor, float density) {
        LinearLayout row = new LinearLayout(context);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(0, dp(8, density), 0, dp(8, density));

        TextView labelView = new TextView(context);
        labelView.setText(label);
        labelView.setTextColor(labelColor);
        labelView.setTextSize(13);
        row.addView(labelView, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        TextView valueView = new TextView(context);
        valueView.setText(value == null || value.isEmpty() ? "—" : value);
        valueView.setTextColor(valueColor);
        valueView.setTextSize(13);
        valueView.setTypeface(Typeface.DEFAULT_BOLD);
        valueView.setGravity(Gravity.END);
        valueView.setMaxLines(2);
        row.addView(valueView);
        parent.addView(row);
    }

    private static int resolveThemeColor(Context context, int attribute, int fallback) {
        try {
            TypedValue value = new TypedValue();
            if (!context.getTheme().resolveAttribute(attribute, value, true)) return fallback;
            if (value.type >= TypedValue.TYPE_FIRST_COLOR_INT && value.type <= TypedValue.TYPE_LAST_COLOR_INT) return value.data;
            if (value.resourceId != 0) {
                if (Build.VERSION.SDK_INT >= 23) return context.getResources().getColor(value.resourceId, context.getTheme());
                return context.getResources().getColor(value.resourceId);
            }
        } catch (Throwable ignored) {}
        return fallback;
    }

    private static int mixColor(int base, int overlay, float amount) {
        float t = Math.max(0f, Math.min(1f, amount));
        int a = Math.round(Color.alpha(base) * (1f - t) + Color.alpha(overlay) * t);
        int r = Math.round(Color.red(base) * (1f - t) + Color.red(overlay) * t);
        int g = Math.round(Color.green(base) * (1f - t) + Color.green(overlay) * t);
        int b = Math.round(Color.blue(base) * (1f - t) + Color.blue(overlay) * t);
        return Color.argb(a, r, g, b);
    }

    private static GradientDrawable makeRoundedBackground(int color, int stroke, float radius, boolean withStroke) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(color);
        drawable.setCornerRadius(radius);
        if (withStroke) drawable.setStroke(1, stroke);
        return drawable;
    }

    private static TextView createButton(Context context, String text, int bgColor, int textColor, float density, int textSize) {
        TextView view = new TextView(context);
        view.setText(text);
        view.setTextColor(textColor);
        view.setTextSize(textSize);
        view.setTypeface(Typeface.DEFAULT_BOLD);
        view.setGravity(Gravity.CENTER);
        view.setMinHeight(dp(52, density));
        view.setFocusable(true);
        view.setClickable(true);
        view.setBackground(makeRoundedBackground(bgColor, 0, dp(18, density), false));
        return view;
    }

    private static void openUrl(Context context, String url) {
        try {
            if (url == null || url.trim().isEmpty()) return;
            Uri uri = Uri.parse(url);
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.addCategory(Intent.CATEGORY_BROWSABLE);
            if (!(context instanceof Activity)) intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

            Intent browserIntent = new Intent(Intent.ACTION_VIEW, Uri.parse("https://"));
            PackageManager pm = context.getPackageManager();
            ResolveInfo resolveInfo = pm.resolveActivity(browserIntent, PackageManager.MATCH_DEFAULT_ONLY);

            if (resolveInfo != null && resolveInfo.activityInfo != null) {
                String browserPkg = resolveInfo.activityInfo.packageName;
                if (browserPkg != null && !browserPkg.equals(context.getPackageName()) && !browserPkg.contains("youtube")) {
                    intent.setPackage(browserPkg);
                }
            }

            context.startActivity(intent);
        } catch (ActivityNotFoundException ex) {
            try {
                Intent fallback = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(fallback);
            } catch (Exception ignored) {}
        } catch (Exception e) {
            Log.e(JhcUpdateCheckPatch.TAG, "Failed to open url: " + url, e);
        }
    }

    private static int dp(float dp, float density) {
        return (int) (dp * density + 0.5f);
    }

    private static class MaxHeightScrollView extends ScrollView {
        private int maxHeight = -1;

        public MaxHeightScrollView(Context context) {
            super(context);
        }

        public void setMaxHeight(int max) {
            this.maxHeight = max;
            requestLayout();
        }

        @Override
        protected void onMeasure(int widthMeasureSpec, int heightMeasureSpec) {
            if (maxHeight > 0) {
                int size = MeasureSpec.getSize(heightMeasureSpec);
                int mode = MeasureSpec.getMode(heightMeasureSpec);
                int target = (mode == MeasureSpec.UNSPECIFIED) ? maxHeight : Math.min(size, maxHeight);
                heightMeasureSpec = MeasureSpec.makeMeasureSpec(target, MeasureSpec.AT_MOST);
            }
            super.onMeasure(widthMeasureSpec, heightMeasureSpec);
        }
    }
}
