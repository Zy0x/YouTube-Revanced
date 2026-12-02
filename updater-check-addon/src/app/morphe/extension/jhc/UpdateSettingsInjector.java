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

final class UpdateSettingsInjector {
    static void scheduleInjection(Activity activity) {
        if (activity == null) return;
        JhcUpdateCheckPatch.currentActivityRef = new WeakReference<>(activity);
        Handler handler = new Handler(Looper.getMainLooper());
        runInjectionPass(activity);
        handler.postDelayed(() -> runInjectionPass(activity), 150L);
        handler.postDelayed(() -> runInjectionPass(activity), 450L);
        handler.postDelayed(() -> runInjectionPass(activity), 1000L);
    }

    private static void runInjectionPass(Activity activity) {
        if (activity == null || activity.isFinishing()) return;
        if (Build.VERSION.SDK_INT >= 17 && activity.isDestroyed()) return;

        try {
            // 1. Attempt via static instances of Morphe / RVX
            tryInjectFromStaticInstances(activity);

            // 2. Attempt via Activity FragmentManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                FragmentManager fm = activity.getFragmentManager();
                if (fm != null) {
                    List<Fragment> fragments = fm.getFragments();
                    if (fragments != null) {
                        for (Fragment f : fragments) {
                            if (f != null && tryInjectIntoFragment(f, activity)) {
                                return;
                            }
                        }
                    }
                }
            }

            // 3. Attempt via SupportFragmentManager (AndroidX FragmentActivity)
            try {
                Method getSupportFm = activity.getClass().getMethod("getSupportFragmentManager");
                Object sfm = getSupportFm.invoke(activity);
                if (sfm != null) {
                    Method getFragments = sfm.getClass().getMethod("getFragments");
                    Object listObj = getFragments.invoke(sfm);
                    if (listObj instanceof List) {
                        for (Object f : (List<?>) listObj) {
                            if (f != null && tryInjectIntoFragment(f, activity)) {
                                return;
                            }
                        }
                    }
                }
            } catch (Throwable ignored) {}

            // 4. Attempt if Activity itself is PreferenceActivity
            if (activity instanceof PreferenceActivity) {
                PreferenceScreen screen = ((PreferenceActivity) activity).getPreferenceScreen();
                if (screen != null && isRootMorpheOrRvxScreen(screen, null)) {
                    tryInjectIntoScreen(screen, activity);
                }
            }
        } catch (Throwable t) {
            Log.d(JhcUpdateCheckPatch.TAG, "runInjectionPass error: " + t.getMessage());
        }
    }

    private static void tryInjectFromStaticInstances(Activity activity) {
        if (activity == null) return;
        String[] knownFragmentClasses = new String[] {
            "app.morphe.extension.shared.settings.preference.AbstractPreferenceFragment",
            "app.morphe.extension.shared.settings.preference.ToolbarPreferenceFragment",
            "app.morphe.extension.music.settings.preference.YouTubeMusicPreferenceFragment",
            "app.revanced.extension.shared.settings.preference.AbstractPreferenceFragment",
            "anddea.extension.shared.settings.preference.AbstractPreferenceFragment"
        };

        for (String clsName : knownFragmentClasses) {
            try {
                Class<?> clazz = Class.forName(clsName);
                Field instanceField = clazz.getField("instance");
                Object weakRefObj = instanceField.get(null);
                if (weakRefObj instanceof WeakReference) {
                    Object fragment = ((WeakReference<?>) weakRefObj).get();
                    if (fragment != null) {
                        if (tryInjectIntoFragment(fragment, activity)) {
                            return;
                        }
                    }
                }
            } catch (Throwable ignored) {}
        }
    }

    static boolean tryInjectIntoFragment(Object fragment, Activity activity) {
        if (fragment == null || activity == null) return false;
        try {
            Class<?> cls = fragment.getClass();
            Method getScreenMethod = null;
            try {
                getScreenMethod = cls.getMethod("getPreferenceScreen");
            } catch (NoSuchMethodException ignored) {}

            if (getScreenMethod == null) return false;

            Object screenObj = getScreenMethod.invoke(fragment);
            if (screenObj instanceof PreferenceScreen) {
                PreferenceScreen screen = (PreferenceScreen) screenObj;
                if (isRootMorpheOrRvxScreen(screen, fragment)) {
                    return tryInjectIntoScreen(screen, activity);
                }
            }
        } catch (Throwable t) {
            Log.d(JhcUpdateCheckPatch.TAG, "tryInjectIntoFragment: " + t.getMessage());
        }
        return false;
    }

    private static boolean isRootMorpheOrRvxScreen(PreferenceScreen screen, Object fragment) {
        if (screen == null) return false;

        // 1. Check fragment class if provided
        if (fragment != null) {
            String clsName = fragment.getClass().getName().toLowerCase(Locale.ROOT);
            boolean isMorpheOrRvx = clsName.contains("morphe") 
                                 || clsName.contains("revanced") 
                                 || clsName.contains("anddea") 
                                 || clsName.contains("preference");
            if (!isMorpheOrRvx) {
                return false;
            }
        }

        // 2. Check screen key for nested sub-screens
        String key = screen.getKey();
        if (key != null) {
            String keyLower = key.toLowerCase(Locale.ROOT);
            if (keyLower.contains("player") || keyLower.contains("sponsorblock")
                    || keyLower.contains("video") || keyLower.contains("audio")
                    || keyLower.contains("overlay") || keyLower.contains("layout")
                    || keyLower.contains("ads") || keyLower.contains("sub_")
                    || keyLower.contains("flyout") || keyLower.contains("general")) {
                return false;
            }
        }

        return true;
    }

    private static boolean tryInjectIntoScreen(PreferenceScreen screen, Activity activity) {
        if (screen == null || activity == null) return false;
        try {
            if (screen.findPreference(JhcUpdateCheckPatch.PREF_KEY_UPDATE) != null) {
                return true;
            }

            Preference pref = new Preference(activity) {
                @Override
                public View getView(View convertView, ViewGroup parent) {
                    View view = super.getView(convertView, parent);
                    bindIconView(activity, view);
                    return view;
                }

                @Override
                protected void onBindView(View view) {
                    super.onBindView(view);
                    bindIconView(activity, view);
                }
            };
            pref.setKey(JhcUpdateCheckPatch.PREF_KEY_UPDATE);
            pref.setTitle(JhcUpdateCheckPatch.getString("update_settings_title"));
            pref.setPersistent(false);
            pref.setOrder(99999);

            // 1. Copy layoutResource from existing screen preference to guarantee 100% style, padding, and layout parity across all targets (RVX and Morphe)
            int layoutRes = 0;
            if (screen.getPreferenceCount() > 0) {
                for (int i = 0; i < screen.getPreferenceCount(); i++) {
                    Preference p = screen.getPreference(i);
                    if (p != null && p.getLayoutResource() != 0) {
                        layoutRes = p.getLayoutResource();
                        break;
                    }
                }
            }
            if (layoutRes != 0) {
                pref.setLayoutResource(layoutRes);
            } else {
                String[] layoutCandidates = new String[] {
                    "preference_with_icon"
                };
                for (String lName : layoutCandidates) {
                    try {
                        int id = activity.getResources().getIdentifier(lName, "layout", activity.getPackageName());
                        if (id != 0) {
                            pref.setLayoutResource(id);
                            break;
                        }
                    } catch (Throwable ignored) {}
                }
            }

            Drawable icon = createSettingsIcon(activity);
            if (icon != null) {
                pref.setIcon(icon);
            }

            try {
                pref.setIconSpaceReserved(true);
            } catch (Throwable ignored) {}

            final Activity actRef = activity;
            pref.setOnPreferenceClickListener(p -> {
                try {
                    Activity act = (!actRef.isFinishing()) ? actRef : JhcUpdateCheckPatch.currentActivityRef.get();
                    if (act != null) {
                        JhcUpdateCheckPatch.showToast(act, JhcUpdateCheckPatch.getString("toast_checking_updates"));
                        new Thread(() -> UpdateNetworkClient.performCheck(act, true)).start();
                    }
                } catch (Throwable t) {
                    Log.e(JhcUpdateCheckPatch.TAG, "Failed to perform manual update check from settings", t);
                }
                return true;
            });

            screen.addPreference(pref);
            Log.i(JhcUpdateCheckPatch.TAG, "Successfully injected update preference into root settings screen!");
            return true;
        } catch (Throwable t) {
            Log.e(JhcUpdateCheckPatch.TAG, "Error injecting preference into screen", t);
            return false;
        }
    }

    private static void bindIconView(Activity activity, View view) {
        if (activity == null || view == null) return;
        try {
            // Force hide summary line, keeping title only
            View summaryView = view.findViewById(android.R.id.summary);
            if (summaryView != null) {
                summaryView.setVisibility(View.GONE);
            }

            Drawable icon = createSettingsIcon(activity);
            if (icon == null) return;

            // 1. Standard Android icon ID (used in Morphe YouTube and Morphe Music)
            View iv = view.findViewById(android.R.id.icon);

            // 2. Custom RVX YouTube icon ID (revanced_custom_icon)
            if (iv == null) {
                try {
                    int rvxIconId = activity.getResources().getIdentifier("revanced_custom_icon", "id", activity.getPackageName());
                    if (rvxIconId != 0) {
                        iv = view.findViewById(rvxIconId);
                    }
                } catch (Throwable ignored) {}
            }

            // 3. If ImageView found in layout - center icon without distortion
            if (iv instanceof ImageView) {
                ImageView img = (ImageView) iv;
                img.setImageDrawable(icon);
                img.setScaleType(ImageView.ScaleType.CENTER);
                img.setVisibility(View.VISIBLE);
                View iconFrame = view.findViewById(android.R.id.icon_frame);
                if (iconFrame != null) {
                    iconFrame.setVisibility(View.VISIBLE);
                }
                return;
            }

            // 4. If layout lacks icon container (RVX Music), dynamically insert 48dp slot
            if (view instanceof ViewGroup) {
                ViewGroup vg = (ViewGroup) view;
                View custom = vg.findViewWithTag("jhc_update_icon");
                ImageView img;
                if (custom instanceof ImageView) {
                    img = (ImageView) custom;
                } else {
                    img = new ImageView(activity);
                    img.setTag("jhc_update_icon");
                    img.setFocusable(false);
                    img.setClickable(false);

                    float density = activity.getResources().getDisplayMetrics().density;
                    int slotSize = Math.round(48f * density);
                    if (slotSize <= 0) slotSize = 96;

                    // 16dp margin and 48dp slot match standard grid of other RVX Music items (center 40dp, 16dp margin to text)
                    int marginStart = Math.max(0, Math.round(16f * density) - vg.getPaddingStart());
                    int marginEnd = Math.round(16f * density);

                    if (vg instanceof LinearLayout) {
                        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(slotSize, slotSize);
                        lp.gravity = Gravity.CENTER_VERTICAL;
                        lp.setMarginStart(marginStart);
                        lp.setMarginEnd(marginEnd);
                        lp.leftMargin = marginStart;
                        lp.rightMargin = marginEnd;
                        img.setLayoutParams(lp);
                    } else {
                        ViewGroup.MarginLayoutParams mlp = new ViewGroup.MarginLayoutParams(slotSize, slotSize);
                        mlp.setMarginStart(marginStart);
                        mlp.setMarginEnd(marginEnd);
                        mlp.leftMargin = marginStart;
                        mlp.rightMargin = marginEnd;
                        img.setLayoutParams(mlp);
                    }
                    img.setScaleType(ImageView.ScaleType.CENTER);
                    vg.addView(img, 0);
                }
                img.setImageDrawable(icon);
                img.setVisibility(View.VISIBLE);
            }
        } catch (Throwable t) {
            Log.e(JhcUpdateCheckPatch.TAG, "bindIconView error: " + t.getMessage(), t);
        }
    }

    static void cleanupShortcuts(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N_MR1 && context != null) {
            try {
                Context appContext = (context.getApplicationContext() != null) ? context.getApplicationContext() : context;
                ShortcutManager sm = (ShortcutManager) appContext.getSystemService(Context.SHORTCUT_SERVICE);
                if (sm != null) {
                    sm.removeDynamicShortcuts(Collections.singletonList("morphe_check_updates"));
                    sm.removeAllDynamicShortcuts();
                    Log.d(JhcUpdateCheckPatch.TAG, "Removed dynamic shortcuts from system");
                }
            } catch (Throwable t) {
                Log.w(JhcUpdateCheckPatch.TAG, "Failed to remove dynamic shortcuts", t);
            }
        }
    }

    private static Drawable createSettingsIcon(Context context) {
        try {
            float density = context.getResources().getDisplayMetrics().density;
            String pkg = context.getPackageName();
            boolean isRvx = JhcUpdateCheckPatch.isRvxTarget(context);
            boolean isMorphe = !isRvx;
            boolean isYtmRvx = isRvx && pkg != null && pkg.contains("music");

            // In Morphe, the ImageView is fixed to 24dp in its custom layout.
            // In RVX, the icon slot is standard 48dp (with icon_frame).
            int slotSize = Math.round((isMorphe ? 24f : 48f) * density);
            if (slotSize <= 0) slotSize = isMorphe ? 48 : 96;

            // Glyph size (circular arrow) is 24dp
            int iconSize = Math.round(24f * density);
            if (iconSize <= 0) iconSize = 48;

            Bitmap bitmap = Bitmap.createBitmap(slotSize, slotSize, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(bitmap);

            int color = Color.WHITE;
            try {
                TypedValue tv = new TypedValue();
                if (context.getTheme().resolveAttribute(android.R.attr.textColorPrimary, tv, true)) {
                    if (tv.type >= TypedValue.TYPE_FIRST_COLOR_INT && tv.type <= TypedValue.TYPE_LAST_COLOR_INT) {
                        color = tv.data;
                    } else if (tv.resourceId != 0) {
                        try {
                            if (Build.VERSION.SDK_INT >= 23) {
                                color = context.getColor(tv.resourceId);
                            } else {
                                color = context.getResources().getColor(tv.resourceId);
                            }
                        } catch (Throwable ignored) {
                            if (tv.data != 0) color = tv.data;
                        }
                    } else if (tv.data != 0) {
                        color = tv.data;
                    }
                }
            } catch (Throwable ignored) {}

            Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
            paint.setColor(color);

            Path path = null;
            // 1. Attempt to create exact Material Design 'refresh' vector via PathParser
            try {
                Class<?> ppClass = Class.forName("androidx.core.graphics.PathParser");
                Method m = ppClass.getMethod("createPathFromPathData", String.class);
                path = (Path) m.invoke(null, "M17.65,6.35C16.2,4.9 14.21,4 12,4c-4.42,0 -7.99,3.58 -7.99,8s3.57,8 7.99,8c3.73,0 6.84,-2.55 7.73,-6h-2.08c-.82,2.33 -3.04,4 -5.65,4-3.31,0 -6,-2.69 -6,-6s2.69,-6 6,-6c1.66,0 3.14,0.69 4.22,1.78L13,11h7V4l-2.35,2.35z");
            } catch (Throwable t) {
                try {
                    Class<?> ppClass2 = Class.forName("android.util.PathParser");
                    Method m2 = ppClass2.getMethod("createPathFromPathData", String.class);
                    path = (Path) m2.invoke(null, "M17.65,6.35C16.2,4.9 14.21,4 12,4c-4.42,0 -7.99,3.58 -7.99,8s3.57,8 7.99,8c3.73,0 6.84,-2.55 7.73,-6h-2.08c-.82,2.33 -3.04,4 -5.65,4-3.31,0 -6,-2.69 -6,-6s2.69,-6 6,-6c1.66,0 3.14,0.69 4.22,1.78L13,11h7V4l-2.35,2.35z");
                } catch (Throwable ignored) {}
            }

            float scale = (float) iconSize / 24f;
            float offsetX = (slotSize - iconSize) / 2f;
            float offsetY = (slotSize - iconSize) / 2f;

            if (isYtmRvx) {
                // In ReVanced Extended for YouTube Music, vector preference icons (revanced_preference_screen_*)
                // have an internal offset (pivotX=300, scale=0.57 in 960 viewport -> center at 20.13dp instead of 24dp).
                // Shift glyph left by 3.87dp for exact alignment with the other 13 menu items.
                offsetX -= 3.87f * density;
            }

            if (path != null) {
                paint.setStyle(Paint.Style.FILL);
                Matrix matrix = new Matrix();
                matrix.setScale(scale, scale);
                matrix.postTranslate(offsetX, offsetY);
                path.transform(matrix);
                canvas.drawPath(path, paint);
            } else {
                // 2. Fallback direct drawing of refresh circular arrow via Canvas
                paint.setStyle(Paint.Style.STROKE);
                paint.setStrokeWidth(2.3f * density);
                paint.setStrokeCap(Paint.Cap.ROUND);

                float centerX = slotSize / 2f;
                if (isYtmRvx) {
                    centerX -= 3.87f * density;
                }
                float centerY = slotSize / 2f;
                float r = 7.5f * density;
                RectF arcBounds = new RectF(centerX - r, centerY - r, centerX + r, centerY + r);
                canvas.drawArc(arcBounds, 45, 275, false, paint);

                Paint arrowPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
                arrowPaint.setColor(color);
                arrowPaint.setStyle(Paint.Style.FILL);

                float arrowSize = 3.2f * density;
                float tipX = centerX + (float) (r * Math.cos(Math.toRadians(45)));
                float tipY = centerY + (float) (r * Math.sin(Math.toRadians(45)));
                Path arrow = new Path();
                arrow.moveTo(tipX + arrowSize * 0.2f, tipY - arrowSize * 1.3f);
                arrow.lineTo(tipX + arrowSize * 1.5f, tipY + arrowSize * 0.5f);
                arrow.lineTo(tipX - arrowSize * 1.1f, tipY + arrowSize * 0.5f);
                arrow.close();
                canvas.drawPath(arrow, arrowPaint);
            }

            return new BitmapDrawable(context.getResources(), bitmap);
        } catch (Throwable t) {
            Log.w(JhcUpdateCheckPatch.TAG, "Failed to create settings icon", t);
            return null;
        }
    }
}
