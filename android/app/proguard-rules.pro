# Proguard rules for RVext Patcher
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class app.reseam.patch.** { *; }
-keep class app.reseam.sdk.** { *; }
-keep class kotlin.** { *; }
