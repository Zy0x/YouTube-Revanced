//! Root installation is an explicit operation on one verified build, never every cached APK.
use crate::state::AppState;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use tokio::process::Command;
static INSTALL_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

const SU_CANDIDATES: &[&str] = &[
    "/system/bin/su",
    "/system/xbin/su",
    "/system_ext/bin/su",
    "/sbin/su",
    "/data/adb/ap/bin/su",
    "/data/adb/ksu/bin/su",
    "/data/adb/magisk/su",
    "/debug_ramdisk/su",
];

fn find_su_binary() -> Option<PathBuf> {
    if let Some(found) = SU_CANDIDATES
        .iter()
        .map(Path::new)
        .find(|path| path.is_file())
    {
        return Some(found.to_path_buf());
    }
    if let Some(path_env) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path_env) {
            let candidate = dir.join("su");
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    None
}

pub fn installer_present() -> bool {
    cfg!(target_os = "android") && find_su_binary().is_some()
}

fn in_global_mount_namespace() -> bool {
    #[cfg(target_os = "android")]
    {
        return matches!(
            (
                std::fs::read_link("/proc/self/ns/mnt"),
                std::fs::read_link("/proc/1/ns/mnt")
            ),
            (Ok(self_ns), Ok(init_ns)) if self_ns == init_ns
        );
    }
    #[cfg(not(target_os = "android"))]
    {
        false
    }
}

fn quote(text: &str) -> String {
    format!("'{}'", text.replace('\'', "'\\''"))
}

pub async fn root_command(script: &str) -> Result<String, String> {
    if !cfg!(target_os = "android") {
        return Err("Root installation is only available on Android".into());
    }
    let mut command = if crate::api::storage::runtime_has_root_access()
        && in_global_mount_namespace()
    {
        let mut c = Command::new("/system/bin/sh");
        c.args(["-c", script]);
        c
    } else if let Some(su) = find_su_binary() {
        let mut c = Command::new(su);
        c.args(["-M", "-c", script]);
        c
    } else if crate::api::storage::runtime_has_root_access() {
        let mut c = Command::new("/system/bin/sh");
        c.args(["-c", script]);
        c
    } else {
        return Err("Root access is not granted for this app yet. In APatch or KernelSU, allow RVext Patcher on the Superuser tab, then reopen the app.".into());
    };
    let output = tokio::time::timeout(
        std::time::Duration::from_secs(90),
        command
            .kill_on_drop(true)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .output(),
    )
    .await
    .map_err(|_| "Root installation timed out; check root permissions".to_string())?
    .map_err(|e| format!("Failed to open root session: {}", e))?;
    let text = format!(
        "{}\n{}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    );
    if !output.status.success() {
        return Err(format!(
            "Root operation failed ({}): {}",
            output.status.code().unwrap_or(-1),
            text.trim()
        ));
    }
    Ok(text)
}

pub async fn install(
    state: &AppState,
    input: &str,
    install_on_boot: bool,
    override_cfg: Option<&crate::module_maker::ModuleMakerConfig>,
    save_profile: bool,
) -> Result<serde_json::Value, String> {
    let _guard = INSTALL_LOCK.lock().await;
    if state.is_patching() {
        return Err("Wait for patching to finish before installing".into());
    }
    let apk = tokio::fs::canonicalize(input)
        .await
        .map_err(|e| format!("Patched APK cannot be read: {}", e))?;
    let selection = crate::api::storage::read_storage_selection(state).await;
    let output = selection
        .as_ref()
        .and_then(|v| v.get("outputPath"))
        .and_then(|v| v.as_str())
        .map(PathBuf::from)
        .unwrap_or_else(|| crate::api::storage::storage_defaults(state).1);
    let mut allowed = false;
    for folder in [state.modpath.join("app"), output] {
        if let Ok(folder) = tokio::fs::canonicalize(folder).await {
            allowed |= apk.starts_with(folder);
        }
    }
    if !allowed || apk.extension().is_none_or(|e| e != "apk") {
        return Err("Select a built APK from an approved output folder".into());
    }
    let candidate = apk.clone();
    let identity = tokio::task::spawn_blocking(move || crate::apk::inspect_apk(&candidate))
        .await
        .map_err(|e| e.to_string())??;
    if !crate::module_maker::is_safe_module_token(&identity.package, false)
        || !crate::module_maker::is_safe_module_token(&identity.version, true)
    {
        return Err("Invalid APK identity for root installation".into());
    }
    let package = &identity.package;
    let workspace = selection
        .as_ref()
        .and_then(|v| v.get("workspacePath").or_else(|| v.get("storagePath")))
        .and_then(|v| v.as_str())
        .map(PathBuf::from)
        .unwrap_or_else(|| crate::api::storage::storage_defaults(state).0);

    let saved_cfg = crate::module_maker::read_module_config(state).await;
    let mut eff_cfg = crate::module_maker::merge_module_config(&saved_cfg, override_cfg);
    // Avoid letting a saved single-app moduleId/moduleName override a different app's root install.
    let explicit_id = override_cfg
        .and_then(|c| c.module_id.as_deref())
        .is_some_and(|s| !s.trim().is_empty());
    let explicit_name = override_cfg
        .and_then(|c| c.module_name.as_deref())
        .is_some_and(|s| !s.trim().is_empty());
    let default_pkg_id = crate::module_maker::module_identity_for_package(package, &identity.version);
    if !explicit_id {
        if let Some(ref cur_id) = eff_cfg.module_id {
            if cur_id.ends_with("-RVext") && cur_id != &default_pkg_id.module_id {
                eff_cfg.module_id = None;
            }
        }
    }
    if !explicit_name {
        if let Some(ref cur_name) = eff_cfg.module_name {
            if cur_name.ends_with(" RVext") && cur_name != &default_pkg_id.module_name {
                eff_cfg.module_name = None;
            }
        }
    }
    if save_profile {
        if let Some(cfg_in) = override_cfg {
            let _ = crate::module_maker::save_module_config(state, cfg_in).await;
        }
    }
    if eff_cfg.source.is_none() || eff_cfg.engine.is_none() {
        let stem = apk.file_stem().and_then(|s| s.to_str()).unwrap_or_default();
        let prov_path = workspace.join("metadata").join(format!("{}.provenance.json", stem));
        if let Ok(bytes) = tokio::fs::read(&prov_path).await {
            if let Ok(prov) = serde_json::from_slice::<serde_json::Value>(&bytes) {
                if eff_cfg.source.is_none() {
                    eff_cfg.source = prov
                        .get("patchSource")
                        .or_else(|| prov.get("patch_source"))
                        .and_then(|v| v.as_str())
                        .map(str::to_string);
                }
                if eff_cfg.tag.is_none() {
                    eff_cfg.tag = prov
                        .get("patchTag")
                        .or_else(|| prov.get("patch_tag"))
                        .and_then(|v| v.as_str())
                        .map(str::to_string);
                }
                if eff_cfg.engine.is_none() {
                    eff_cfg.engine = prov.get("engine").and_then(|v| v.as_str()).map(str::to_string);
                }
                if eff_cfg.patch_count.is_none() {
                    eff_cfg.patch_count = prov
                        .get("includedPatches")
                        .or_else(|| prov.get("included_patches"))
                        .and_then(|v| v.as_array())
                        .map(|a| a.len());
                }
            }
        }
    }

    let stock_apk_path = crate::module_maker::find_matching_stock_apk(
        state,
        &workspace,
        package,
        &identity.version,
    )
    .await;
    let original_path_str = stock_apk_path
        .as_ref()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();

    let targets = vec![crate::module_maker::ModuleAppTarget {
        label: crate::module_maker::short_label_for_package(package),
        package_name: package.clone(),
        version: identity.version.clone(),
        patched_apk_path: apk.clone(),
        stock_apk_path,
    }];
    let id = crate::module_maker::module_identity_for_package(package, &identity.version);
    let scripts = crate::module_maker::build_module_scripts(&targets, &eff_cfg);
    let (module_id, _, _, _, _, _, _, _) =
        crate::module_maker::resolve_effective_prop_and_zip_name(&targets, &eff_cfg);
    let module = format!("/data/adb/modules/{}", module_id);

    let tmp_dir = state.modpath.join("tmp");
    tokio::fs::create_dir_all(&tmp_dir)
        .await
        .map_err(|e| e.to_string())?;
    let service_file = tmp_dir.join("root-install-service.sh");
    let action_file = tmp_dir.join("root-install-action.sh");
    let uninstall_file = tmp_dir.join("root-install-uninstall.sh");
    let prop_file = tmp_dir.join("root-install-module.prop");
    let manifest_file = tmp_dir.join("root-install-manifest.tsv");

    tokio::fs::write(&service_file, &scripts.service_sh).await.map_err(|e| e.to_string())?;
    tokio::fs::write(&action_file, &scripts.action_sh).await.map_err(|e| e.to_string())?;
    tokio::fs::write(&uninstall_file, &scripts.uninstall_sh).await.map_err(|e| e.to_string())?;
    tokio::fs::write(&prop_file, &scripts.module_prop).await.map_err(|e| e.to_string())?;
    tokio::fs::write(&manifest_file, &scripts.app_manifest_tsv).await.map_err(|e| e.to_string())?;

    let modpath_canon = std::fs::canonicalize(&state.modpath).ok();
    let mut legacy_cleanup = String::new();
    for old_id in crate::module_maker::legacy_module_ids_for_package(package) {
        if old_id != module_id {
            let old_mod = format!("/data/adb/modules/{}", old_id);
            let same_as_modpath = std::fs::canonicalize(&old_mod)
                .ok()
                .zip(modpath_canon.as_ref())
                .is_some_and(|(a, b)| &a == b)
                || state.modpath == Path::new(&old_mod);
            if same_as_modpath {
                continue;
            }
            legacy_cleanup.push_str(&format!(
                "if [ -d {old} ] && [ ! -f {old}/.daemon_token ] && [ ! -f {old}/bin/rvx-daemon ]; then rm -rf {old}; fi\n",
                old = quote(&old_mod)
            ));
        }
    }

    let script = format!(
        r#"set -eu
[ "$(id -u)" = 0 ] || exit 1
MOD={module}
PKG={package}
ORIGINAL={original}
APK_REL={patched_apk_name}
CURRENT=$(dumpsys package "$PKG" | sed -n 's/^[[:space:]]*versionName=//p' | head -n 1)
COUNT=$(pm path "$PKG" | grep -c '^package:' || true)
EXISTING_TARGET=$(pm path "$PKG" | sed -n 's/^package://p' | head -n 1 || true)
if [ -n "$EXISTING_TARGET" ]; then
 while grep -Fq " $EXISTING_TARGET " /proc/mounts 2>/dev/null; do
  umount "$EXISTING_TARGET" 2>/dev/null || umount -l "$EXISTING_TARGET" 2>/dev/null || break
 done
fi
if [ "$CURRENT" != '{version}' ] || [ "$COUNT" != 1 ]; then
 [ -n "$ORIGINAL" ] && [ -f "$ORIGINAL" ] || {{ echo "Base APK $PKG v{version} not found in cache (installed: $CURRENT)"; exit 1; }}
 echo 'Preparing matching base APK before root mount'
 TMP_BASE=/data/local/tmp/rvx-stock-base.apk
 cp "$ORIGINAL" "$TMP_BASE"
 chmod 644 "$TMP_BASE"
 INSTALLED=$(pm install -r -d "$TMP_BASE" 2>&1) || {{ rm -f "$TMP_BASE"; printf '%s\n' "$INSTALLED" >&2; exit 1; }}
 rm -f "$TMP_BASE"
 printf '%s\n' "$INSTALLED" | grep -qx Success || {{ printf '%s\n' "$INSTALLED" >&2; exit 1; }}
fi
mkdir -p "$MOD/app" "$MOD/ori" "$MOD/rvx-backup" /data/adb/service.d
cp {source} "$MOD/app/result.next.apk"
chmod 644 "$MOD/app/result.next.apk"
chown system:system "$MOD/app/result.next.apk"
chcon u:object_r:apk_data_file:s0 "$MOD/app/result.next.apk"
STAMP=$(date +%s)
for OLD_APK in "$MOD/app"/*.apk; do
 [ -f "$OLD_APK" ] || continue
 [ "$OLD_APK" = "$MOD/app/result.next.apk" ] && continue
 cp -p "$OLD_APK" "$MOD/rvx-backup/$STAMP-$(basename "$OLD_APK")" 2>/dev/null || true
 rm -f "$OLD_APK"
done
if [ -f "$MOD/service.sh" ]; then cp -p "$MOD/service.sh" "$MOD/rvx-backup/$STAMP-service.sh"; fi
if [ -f /data/adb/service.d/mount_{raw_pkg}.sh ]; then cp -p /data/adb/service.d/mount_{raw_pkg}.sh "$MOD/rvx-backup/$STAMP-legacy-mount.sh"; fi
ls -1t "$MOD/rvx-backup"/*.apk 2>/dev/null | tail -n +3 | xargs -r rm -f 2>/dev/null || true
mv "$MOD/app/result.next.apk" "$MOD/app/$APK_REL"
if [ -n "$ORIGINAL" ] && [ -f "$ORIGINAL" ]; then
 cp -f "$ORIGINAL" "$MOD/ori/{raw_pkg}-{version_slug}.apk" 2>/dev/null || true
 chmod 644 "$MOD/ori/{raw_pkg}-{version_slug}.apk" 2>/dev/null || true
fi
cp {manifest} "$MOD/app_manifest.tsv"
cp {prop} "$MOD/module.prop"
cp {action} "$MOD/action.sh"
cp {uninstall} "$MOD/uninstall.sh"
cp {service} "$MOD/service.sh"
chmod 644 "$MOD/app_manifest.tsv" "$MOD/module.prop"
chmod 755 "$MOD/service.sh" "$MOD/action.sh" "$MOD/uninstall.sh"
touch "$MOD/skip_mount"
if [ "{install_on_boot}" = "1" ]; then
 rm -f "$MOD/disable"
else
 touch "$MOD/disable"
fi
rm -f /data/adb/service.d/mount_{raw_pkg}.sh
{legacy_cleanup}
STOCKAPK=$(pm path "$PKG" | sed -n 's/^package://p' | head -n 1)
[ -n "$STOCKAPK" ] && [ -f "$STOCKAPK" ] || {{ echo 'Base APK path not found'; exit 1; }}
mount -o bind "$MOD/app/$APK_REL" "$STOCKAPK"
[ "$(stat -c '%d:%i' "$MOD/app/$APK_REL")" = "$(stat -c '%d:%i' "$STOCKAPK")" ] || {{
 echo 'Bind-mount verification failed' >&2; exit 1;
}}
am force-stop "$PKG" 2>/dev/null || true
RVX_NO_LAUNCH=1 /system/bin/sh "$MOD/action.sh" >/dev/null 2>&1 || true
echo "ROOT_INSTALL_VERIFIED|$PKG|{version}|$STOCKAPK"
"#,
        module = quote(&module),
        source = quote(&apk.to_string_lossy()),
        original = quote(&original_path_str),
        service = quote(&service_file.to_string_lossy()),
        action = quote(&action_file.to_string_lossy()),
        uninstall = quote(&uninstall_file.to_string_lossy()),
        prop = quote(&prop_file.to_string_lossy()),
        manifest = quote(&manifest_file.to_string_lossy()),
        patched_apk_name = quote(&id.patched_apk_filename),
        package = quote(package),
        raw_pkg = package,
        version = identity.version,
        version_slug = crate::module_maker::sanitize_zip_slug(&identity.version),
        install_on_boot = if install_on_boot { "1" } else { "0" },
        legacy_cleanup = legacy_cleanup,
    );
    let root_res = root_command(&script).await;
    for tmp_file in [
        &service_file,
        &action_file,
        &uninstall_file,
        &prop_file,
        &manifest_file,
    ] {
        let _ = tokio::fs::remove_file(tmp_file).await;
    }
    let text = root_res?;
    if !text.contains(&format!(
        "ROOT_INSTALL_VERIFIED|{}|{}|",
        package, identity.version
    )) {
        return Err("Root session ended without installation verification".into());
    }
    state.log(text.trim());
    let summary_msg = if install_on_boot {
        format!(
            "Module {} installed via root, verified, and auto-enabled on boot",
            module_id
        )
    } else {
        format!(
            "Module {} installed via root and verified for this session (without boot script)",
            module_id
        )
    };
    let entry = serde_json::json!({
        "success": true,
        "verified": true,
        "install_on_boot": install_on_boot,
        "package": package,
        "version": identity.version,
        "module": module,
        "module_id": module_id,
        "apk_rel": format!("app/{}", id.patched_apk_filename),
        "message": summary_msg
    });
    let record_path = state.modpath.join("config/root-install.json");
    tokio::fs::create_dir_all(record_path.parent().unwrap())
        .await
        .map_err(|e| e.to_string())?;
    let mut store: serde_json::Value = tokio::fs::read(&record_path)
        .await
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_else(|| serde_json::json!({ "modules": {} }));
    if store.get("modules").and_then(|m| m.as_object()).is_none() {
        let mut modules_map = serde_json::Map::new();
        if let Some(old_pkg) = store.get("package").and_then(|p| p.as_str()) {
            modules_map.insert(old_pkg.to_string(), store.clone());
        }
        store = serde_json::json!({ "modules": modules_map });
    }
    if let Some(obj) = store.as_object_mut() {
        obj.insert("latest".to_string(), entry.clone());
        if let Some(modules_map) = obj.get_mut("modules").and_then(|m| m.as_object_mut()) {
            modules_map.insert(package.clone(), entry.clone());
        }
    }
    tokio::fs::write(record_path, store.to_string())
        .await
        .map_err(|e| {
            format!(
                "Mount is active, but the install record could not be saved: {}",
                e
            )
        })?;
    Ok(entry)
}

pub async fn inspect_install(state: &AppState, remove: bool) -> Result<serde_json::Value, String> {
    let _guard = INSTALL_LOCK.lock().await;
    let record_path = state.modpath.join("config/root-install.json");
    let raw: serde_json::Value = match tokio::fs::read(&record_path).await {
        Ok(bytes) => serde_json::from_slice(&bytes).map_err(|e| e.to_string())?,
        Err(_) => {
            return Ok(
                serde_json::json!({"mounted":false,"apps":[],"message":"No root installation recorded yet"}),
            )
        }
    };
    let mut records: Vec<(String, String, String)> = Vec::new();
    if let Some(modules_map) = raw.get("modules").and_then(|m| m.as_object()) {
        for (pkg, rec) in modules_map {
            let mod_path = rec.get("module").and_then(|v| v.as_str()).unwrap_or_default().to_string();
            let apk_rel = rec
                .get("apk_rel")
                .and_then(|v| v.as_str())
                .unwrap_or("app/YouTubeRevanced.apk")
                .to_string();
            if !pkg.is_empty() && !mod_path.is_empty() {
                records.push((pkg.clone(), mod_path, apk_rel));
            }
        }
    } else if let Some(package) = raw.get("package").and_then(|v| v.as_str()) {
        let mod_path = raw
            .get("module")
            .and_then(|v| v.as_str())
            .map(str::to_string)
            .unwrap_or_else(|| {
                if package == "com.google.android.youtube" {
                    "/data/adb/modules/YouTube-RVX".to_string()
                } else {
                    format!("/data/adb/modules/rvx_patcher_{}", package.replace('.', "_"))
                }
            });
        records.push((package.to_string(), mod_path, "app/YouTubeRevanced.apk".to_string()));
    }

    if records.is_empty() {
        return Ok(
            serde_json::json!({"mounted":false,"apps":[],"message":"No root installation recorded yet"}),
        );
    }

    let mut mounted_apps = Vec::new();
    for (package, module, apk_rel) in &records {
        if !crate::module_maker::is_safe_module_token(package, false) {
            continue;
        }
        let operation = if remove {
            r#"
if [ "$ACTIVE" = 1 ]; then umount "$TARGET" || umount -l "$TARGET"; fi
[ "$(stat -c '%d:%i' "$APK" 2>/dev/null || echo A)" != "$(stat -c '%d:%i' "$TARGET" 2>/dev/null || echo B)" ] || exit 1
touch "$MOD/disable"
am force-stop "$PKG" 2>/dev/null || true
echo ROOT_INSTALL_DETACHED
"#
        } else {
            "echo ROOT_INSTALL_ACTIVE=$ACTIVE"
        };
        let apk_full = format!("{}/{}", module, apk_rel);
        let text = root_command(&format!(
            r#"set -eu
PKG={pkg}
MOD={module}
APK={apk}
TARGET=$(pm path "$PKG" 2>/dev/null | sed -n 's/^package://p' | head -n 1 || true)
ACTIVE=0
if [ -f "$APK" ] && [ -n "$TARGET" ] && [ -f "$TARGET" ] && [ "$(stat -c '%d:%i' "$APK" 2>/dev/null)" = "$(stat -c '%d:%i' "$TARGET" 2>/dev/null)" ]; then ACTIVE=1; fi
{operation}
"#,
            pkg = quote(package),
            module = quote(module),
            apk = quote(&apk_full),
            operation = operation
        ))
        .await?;
        if remove && !text.contains("ROOT_INSTALL_DETACHED") {
            return Err(format!("Unmount for {} could not be verified", package));
        }
        if !remove && text.contains("ROOT_INSTALL_ACTIVE=1") {
            mounted_apps.push(package.clone());
        }
    }

    if remove {
        let _ = tokio::fs::remove_file(record_path).await;
        return Ok(
            serde_json::json!({"success":true,"verified":true,"mounted":false,"message":"Patched mount detached and boot mounting disabled"}),
        );
    }

    let active = !mounted_apps.is_empty();
    Ok(serde_json::json!({"mounted":active,"verified":true,"apps":mounted_apps}))
}

#[cfg(test)]
mod tests {
    #[cfg(not(target_os = "android"))]
    #[tokio::test]
    async fn unsupported_hosts_cannot_report_a_simulated_installation_success() {
        assert!(super::root_command("echo ROOT_INSTALL_VERIFIED")
            .await
            .is_err());
    }
}
