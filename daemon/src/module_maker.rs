use crate::api::storage::{read_storage_selection, storage_defaults};
use crate::patcher::app_alias_for_package;
use crate::state::AppState;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

pub const DEFAULT_UPDATE_JSON_URL: &str =
    "https://raw.githubusercontent.com/Zy0x/YouTube-Revanced/main/update.json";

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ModuleMakerConfig {
    #[serde(default, alias = "module_id")]
    pub module_id: Option<String>,
    #[serde(default, alias = "module_name")]
    pub module_name: Option<String>,
    #[serde(default)]
    pub version: Option<String>,
    #[serde(default, alias = "version_suffix")]
    pub version_suffix: Option<String>,
    #[serde(default, alias = "version_code")]
    pub version_code: Option<u64>,
    #[serde(default)]
    pub author: Option<String>,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default, alias = "update_json_url")]
    pub update_json_url: Option<String>,
    #[serde(default, alias = "include_stock_apk")]
    pub include_stock_apk: Option<bool>,
    #[serde(default, alias = "play_store_exclude_mode")]
    pub play_store_exclude_mode: Option<String>,
    #[serde(default, alias = "extra_exclude_packages")]
    pub extra_exclude_packages: Vec<String>,
    #[serde(default, alias = "notify_on_boot")]
    pub notify_on_boot: Option<bool>,
    #[serde(default, alias = "auto_launch_after_flash")]
    pub auto_launch_after_flash: Option<bool>,
    #[serde(default, alias = "generate_update_json")]
    pub generate_update_json: Option<bool>,
    #[serde(default, alias = "zip_base_url")]
    pub zip_base_url: Option<String>,
    #[serde(default)]
    pub source: Option<String>,
    #[serde(default)]
    pub tag: Option<String>,
    #[serde(default)]
    pub engine: Option<String>,
    #[serde(default, alias = "patch_count")]
    pub patch_count: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModuleAppTarget {
    pub package_name: String,
    pub version: String,
    pub label: String,
    pub patched_apk_path: PathBuf,
    #[serde(default)]
    pub stock_apk_path: Option<PathBuf>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleIdentity {
    pub module_id: String,
    pub module_name: String,
    pub short_label: String,
    pub patched_apk_filename: String,
    pub zip_filename: String,
    pub clean_ver: String,
}

pub struct ModuleZipScripts {
    pub update_binary: &'static str,
    pub updater_script: &'static str,
    pub app_manifest_tsv: String,
    pub module_prop: String,
    pub customize_sh: String,
    pub service_sh: String,
    pub action_sh: String,
    pub uninstall_sh: String,
}

pub fn is_safe_module_token(text: &str, allow_dash: bool) -> bool {
    !text.is_empty()
        && !text.contains("..")
        && text
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '_' || (allow_dash && c == '-'))
}

pub fn is_safe_module_id(text: &str) -> bool {
    !text.is_empty()
        && !text.contains("..")
        && text.len() <= 64
        && text
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '_' || c == '-')
}

pub fn sanitize_zip_slug(text: &str) -> String {
    let cleaned: String = text
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '.' || c == '_' || c == '-' {
                c
            } else {
                '-'
            }
        })
        .collect();
    let trimmed = cleaned.trim_matches(['-', '.']);
    if trimmed.is_empty() {
        "patched".to_string()
    } else {
        trimmed.to_string()
    }
}

fn sanitize_prop_line(text: &str) -> String {
    text.chars()
        .map(|c| if c == '\r' || c == '\n' { ' ' } else { c })
        .collect::<String>()
        .trim()
        .to_string()
}

fn shell_single_quote(text: &str) -> String {
    let cleaned: String = text.chars().filter(|c| !c.is_control()).collect();
    format!("'{}'", cleaned.replace('\'', "'\\''"))
}

fn sanitize_notify_title(text: &str) -> String {
    text.chars()
        .filter(|c| !c.is_control() && !matches!(c, '"' | '\'' | '$' | '`' | '\\' | ';'))
        .collect::<String>()
        .trim()
        .to_string()
}

/// Pure civil date in UTC+8 (matching local WIB/WITA build convention YYYYMMDD).
pub fn today_ymd_parts() -> (i64, u32, u32) {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64
        + 8 * 3600;
    let z = secs.div_euclid(86400) + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u32;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = y + if m <= 2 { 1 } else { 0 };
    (y, m, d)
}

pub fn today_version_code() -> u64 {
    let (y, m, d) = today_ymd_parts();
    ((y as u64) * 10000) + ((m as u64) * 100) + (d as u64)
}

pub fn today_iso_date() -> String {
    let (y, m, d) = today_ymd_parts();
    format!("{:04}-{:02}-{:02}", y, m, d)
}

pub fn short_label_for_package(pkg: &str) -> String {
    match pkg {
        "com.google.android.youtube" => "YouTube".to_string(),
        "com.google.android.apps.youtube.music" => "YTMusic".to_string(),
        "com.reddit.frontpage" => "Reddit".to_string(),
        "com.twitter.android" => "X".to_string(),
        "com.zhiliaoapp.musically" | "com.ss.android.ugc.trill" => "TikTok".to_string(),
        "com.instagram.android" => "Instagram".to_string(),
        "com.spotify.music" => "Spotify".to_string(),
        _ => {
            let alias = app_alias_for_package(pkg);
            sanitize_zip_slug(&alias)
        }
    }
}

pub fn module_identity_for_package(pkg: &str, ver: &str) -> ModuleIdentity {
    let safe_ver = sanitize_zip_slug(ver);
    let short_label = short_label_for_package(pkg);
    let module_id = format!("{}-RVext", short_label);
    let module_name = format!("{} RVext", short_label);
    let patched_apk_filename = format!("{}-RVext-{}.apk", short_label, safe_ver);
    let zip_filename = format!("{}-RVext-v{}.zip", short_label, safe_ver);
    ModuleIdentity {
        module_id,
        module_name,
        short_label,
        patched_apk_filename,
        zip_filename,
        clean_ver: ver.to_string(),
    }
}

pub fn legacy_module_ids_for_package(pkg: &str) -> Vec<String> {
    let mut ids = Vec::new();
    if pkg == "com.google.android.youtube" {
        ids.push("YouTube-RVX".to_string());
    }
    ids.push(format!("rvx_patcher_{}", pkg.replace('.', "_")));
    ids
}

fn format_version_tag(raw_ver: &str, suffix: Option<&str>) -> String {
    let base = sanitize_prop_line(raw_ver);
    let with_v = if base.starts_with('v') || base.starts_with('V') {
        format!("v{}", &base[1..])
    } else if base.is_empty() {
        format!("v{}", today_iso_date().replace('-', "."))
    } else {
        format!("v{}", base)
    };
    let clean_suffix = suffix
        .map(sanitize_prop_line)
        .filter(|s| !s.is_empty())
        .map(|s| {
            let trimmed = s.trim_start_matches('-');
            sanitize_zip_slug(trimmed)
        })
        .unwrap_or_default();
    if clean_suffix.is_empty() || with_v.ends_with(&format!("-{}", clean_suffix)) {
        with_v
    } else {
        format!("{}-{}", with_v, clean_suffix)
    }
}

fn resolve_description(targets: &[ModuleAppTarget], version_tag: &str, cfg: &ModuleMakerConfig) -> String {
    let apps_list: Vec<String> = targets
        .iter()
        .map(|t| format!("{} v{}", short_label_for_package(&t.package_name), t.version))
        .collect();
    let apps_joined = apps_list.join(", ");
    let primary_label = if targets.len() == 1 {
        short_label_for_package(&targets[0].package_name)
    } else {
        format!("Multi-App ({})", targets.len())
    };
    let ver_no_v = version_tag.trim_start_matches(['v', 'V']);
    let source = cfg
        .source
        .as_deref()
        .map(sanitize_prop_line)
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "RVext".to_string());
    let tag = cfg
        .tag
        .as_deref()
        .map(sanitize_prop_line)
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "latest".to_string());
    let engine = cfg
        .engine
        .as_deref()
        .map(sanitize_prop_line)
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Native".to_string());
    let patch_count = cfg
        .patch_count
        .map(|n| n.to_string())
        .unwrap_or_else(|| "-".to_string());
    let date = today_iso_date();

    let template = cfg
        .description
        .as_deref()
        .map(sanitize_prop_line)
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            if targets.len() == 1 {
                "{app} v{version} · Source {source} ({tag}) · Engine {engine} · Bind-mount & Play Store Guard by RVext Patcher".to_string()
            } else {
                "RVext Multi-App Module: {apps} · Auto-mount & Play Store Guard".to_string()
            }
        });

    sanitize_prop_line(
        &template
            .replace("{apps}", &apps_joined)
            .replace("{app}", &primary_label)
            .replace("{version}", ver_no_v)
            .replace("{source}", &source)
            .replace("{tag}", &tag)
            .replace("{engine}", &engine)
            .replace("{patch_count}", &patch_count)
            .replace("{date}", &date),
    )
}

fn normalized_exclude_mode(cfg: &ModuleMakerConfig) -> &'static str {
    match cfg
        .play_store_exclude_mode
        .as_deref()
        .map(|s| s.trim().to_ascii_lowercase())
        .as_deref()
    {
        Some("off") | Some("none") | Some("disabled") => "off",
        Some("sqlite") => "sqlite",
        Some("sqlite_library") | Some("library") => "sqlite_library",
        _ => "auto",
    }
}

pub fn resolve_effective_prop_and_zip_name(
    targets: &[ModuleAppTarget],
    cfg: &ModuleMakerConfig,
) -> (String, String, String, u64, String, String, String, Option<String>) {
    assert!(!targets.is_empty(), "Module targets cannot be empty");
    let is_multi = targets.len() > 1;
    let first_id = module_identity_for_package(&targets[0].package_name, &targets[0].version);

    let default_id = if is_multi {
        "Suite-RVext".to_string()
    } else {
        first_id.module_id.clone()
    };
    let module_id = cfg
        .module_id
        .as_deref()
        .map(str::trim)
        .filter(|s| is_safe_module_id(s))
        .map(str::to_string)
        .unwrap_or(default_id);

    let default_name = if is_multi {
        "RVext Multi-App Suite".to_string()
    } else {
        first_id.module_name.clone()
    };
    let module_name = cfg
        .module_name
        .as_deref()
        .map(sanitize_prop_line)
        .filter(|s| !s.is_empty())
        .unwrap_or(default_name);

    let default_ver = if is_multi {
        today_iso_date().replace('-', ".")
    } else {
        targets[0].version.clone()
    };
    let raw_ver = cfg
        .version
        .as_deref()
        .map(sanitize_prop_line)
        .filter(|s| !s.is_empty())
        .unwrap_or(default_ver);
    let version = format_version_tag(&raw_ver, cfg.version_suffix.as_deref());
    let version_code = cfg.version_code.filter(|&n| n > 0).unwrap_or_else(today_version_code);
    let author = cfg
        .author
        .as_deref()
        .map(sanitize_prop_line)
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "RVext Patcher".to_string());
    let description = resolve_description(targets, &version, cfg);

    let update_json_url = match cfg.update_json_url.as_deref() {
        Some(raw) => {
            let clean = sanitize_prop_line(raw);
            if clean.is_empty() {
                None
            } else {
                Some(clean)
            }
        }
        None => Some(DEFAULT_UPDATE_JSON_URL.to_string()),
    };

    let zip_slug = sanitize_zip_slug(&version);
    let zip_filename = format!("{}-{}.zip", module_id, zip_slug);

    (
        module_id,
        module_name,
        version,
        version_code,
        author,
        description,
        zip_filename,
        update_json_url,
    )
}

const SHELL_SHARED_DB_HELPERS: &str = r#"find_sqlite3_bin() {
  for CAND in "$MODPATH/bin/sqlite3" "$(command -v sqlite3 2>/dev/null || true)" /data/adb/modules/*/system/bin/sqlite3 /data/adb/modules/*/bin/sqlite3 /data/data/com.termux/files/usr/bin/sqlite3 /system/bin/sqlite3 /system/xbin/sqlite3 /vendor/bin/sqlite3; do
    if [ -n "$CAND" ] && [ -x "$CAND" ]; then
      printf '%s\n' "$CAND"
      return 0
    fi
  done
  return 1
}

find_vending_db_dirs() {
  if [ -d /data/data/com.android.vending/databases ]; then
    printf '%s\n' "/data/data/com.android.vending/databases"
  elif [ -d /data/user/0/com.android.vending/databases ]; then
    printf '%s\n' "/data/user/0/com.android.vending/databases"
  fi
  for SEC_DB in /data/user/[1-9]*/com.android.vending/databases; do
    [ -d "$SEC_DB" ] && printf '%s\n' "$SEC_DB"
  done
}"#;

fn playstore_guard_shell_block(
    targets: &[ModuleAppTarget],
    cfg: &ModuleMakerConfig,
    for_customize: bool,
) -> String {
    let mode = normalized_exclude_mode(cfg);
    if mode == "off" {
        return "apply_playstore_guard() { :; }\n".to_string();
    }

    let mut pkg_set = BTreeSet::new();
    for t in targets {
        if is_safe_module_token(&t.package_name, false) {
            pkg_set.insert(t.package_name.clone());
        }
    }
    for extra in &cfg.extra_exclude_packages {
        let trimmed = extra.trim();
        if is_safe_module_token(trimmed, false) {
            pkg_set.insert(trimmed.to_string());
        }
    }
    let packages_joined: String = pkg_set.into_iter().collect::<Vec<_>>().join(" ");
    let print_fn = if for_customize { "ui_print" } else { "log_msg" };

    format!(
        r#"EXCLUDE_APPS="{packages}"
PLAYSTORE_MODE="{mode}"

{shared_helpers}

apply_playstore_guard() {{
  [ -n "$EXCLUDE_APPS" ] || return 0
  [ "$PLAYSTORE_MODE" = "off" ] && return 0

  ZYGISK_OK=0
  if [ "$PLAYSTORE_MODE" = "auto" ]; then
    DETACH_CLI=$(command -v detach 2>/dev/null || true)
    if [ -n "$DETACH_CLI" ] && [ -x "$DETACH_CLI" ]; then
      for APP in $EXCLUDE_APPS; do
        "$DETACH_CLI" "$APP" >/dev/null 2>&1 || true
      done
      ZYGISK_OK=1
      {print_fn} "- Play Store Guard (Layer 1): Zygisk-Detach CLI synced."
    else
      for DET_MOD in /data/adb/modules/zygisk_detach /data/adb/modules/zygisk-detach; do
        if [ -d "$DET_MOD" ] && [ ! -f "$DET_MOD/disable" ] && [ ! -f "$DET_MOD/remove" ]; then
          DETACH_DIR="/data/adb/zygisk-detach"
          DETACH_TXT="$DETACH_DIR/detach.txt"
          mkdir -p "$DETACH_DIR" 2>/dev/null || true
          if [ -d "$DETACH_DIR" ]; then
            touch "$DETACH_TXT" 2>/dev/null || true
            for APP in $EXCLUDE_APPS; do
              grep -qxF "$APP" "$DETACH_TXT" 2>/dev/null || printf '%s\n' "$APP" >> "$DETACH_TXT"
            done
            ZYGISK_OK=1
            {print_fn} "- Play Store Guard (Layer 1): packages added to $DETACH_TXT"
          fi
          break
        fi
      done
    fi
  fi

  DB_DIRS=$(find_vending_db_dirs || true)
  [ -n "$DB_DIRS" ] || return 0

  SQLITE_BIN=$(find_sqlite3_bin || true)
  if [ -z "$SQLITE_BIN" ]; then
    {print_fn} "- Play Store Guard Warning: sqlite3 binary not found; falling back to base APK (ori/) protection."
    return 0
  fi

  am force-stop com.android.vending 2>/dev/null || true

  NEED_LIBRARY=0
  if [ "$PLAYSTORE_MODE" = "sqlite_library" ]; then
    NEED_LIBRARY=1
  elif [ "$PLAYSTORE_MODE" = "auto" ] && [ "$ZYGISK_OK" -eq 0 ]; then
    NEED_LIBRARY=1
    {print_fn} "- Play Store Guard: Zygisk-Detach inactive; automatically falling through to Layers 2 & 3 (appstate + library.db)."
  fi

  for DB_DIR in $DB_DIRS; do
    APPSTATE_DB="$DB_DIR/localappstate.db"
    if [ -f "$APPSTATE_DB" ]; then
      TBL=$("$SQLITE_BIN" "$APPSTATE_DB" "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('appstate','app_state') LIMIT 1;" 2>/dev/null | head -n 1)
      [ -n "$TBL" ] || TBL="appstate"
      for APP in $EXCLUDE_APPS; do
        OUT=$("$SQLITE_BIN" "$APPSTATE_DB" "UPDATE $TBL SET auto_update=2, desired_version=-1, update_discovered_version_code=0, last_notified_version=-1 WHERE package_name='$APP';" 2>&1) || true
        if [ -n "$OUT" ]; then
          OUT=$("$SQLITE_BIN" "$APPSTATE_DB" "UPDATE $TBL SET auto_update=2, desired_version=-1, update_discovered_version_code=0 WHERE package_name='$APP';" 2>&1) || true
        fi
        if [ -n "$OUT" ]; then
          OUT=$("$SQLITE_BIN" "$APPSTATE_DB" "UPDATE $TBL SET auto_update=2 WHERE package_name='$APP';" 2>&1) || true
        fi
        if [ -n "$OUT" ]; then
          {print_fn} "- Play Store DB ($APP): $OUT"
        else
          {print_fn} "- Play Store Guard (Layer 2): auto-update disabled in $TBL for $APP"
        fi
      done
      "$SQLITE_BIN" "$APPSTATE_DB" "PRAGMA wal_checkpoint(TRUNCATE);" >/dev/null 2>&1 || true
    fi

    LIB_DB="$DB_DIR/library.db"
    if [ "$NEED_LIBRARY" -eq 1 ] && [ -f "$LIB_DB" ]; then
      mkdir -p "$MODPATH/.rvx-backup" 2>/dev/null || true
      [ -f "$MODPATH/.rvx-backup/library.db.bak" ] || cp -p "$LIB_DB" "$MODPATH/.rvx-backup/library.db.bak" 2>/dev/null || true
      for APP in $EXCLUDE_APPS; do
        BK_SQL="$MODPATH/.rvx-backup/ownership-$APP.sql"
        if [ ! -s "$BK_SQL" ]; then
          "$SQLITE_BIN" "$LIB_DB" ".mode insert ownership" "SELECT * FROM ownership WHERE doc_id='$APP';" > "$BK_SQL" 2>/dev/null || true
        fi
        LIB_OUT=$("$SQLITE_BIN" "$LIB_DB" "DELETE FROM ownership WHERE doc_id='$APP';" 2>&1) || true
        if [ -n "$LIB_OUT" ]; then
          {print_fn} "- Play Store Library ($APP): $LIB_OUT"
        else
          {print_fn} "- Play Store Guard (Layer 3): Play Store ownership detached for $APP"
        fi
      done
      "$SQLITE_BIN" "$LIB_DB" "PRAGMA wal_checkpoint(TRUNCATE);" >/dev/null 2>&1 || true
    fi
  done
  sync
}}
"#,
        packages = packages_joined,
        mode = mode,
        shared_helpers = SHELL_SHARED_DB_HELPERS,
        print_fn = print_fn
    )
}

pub fn build_module_scripts(
    targets: &[ModuleAppTarget],
    cfg: &ModuleMakerConfig,
) -> ModuleZipScripts {
    assert!(!targets.is_empty(), "Module targets cannot be empty");
    let update_binary = "#!/sbin/sh\numask 022\nui_print() { echo \"$1\"; }\nrequire_new_magisk() {\n  ui_print \"*******************************\"\n  ui_print \" Please install Magisk v20.4+! \"\n  ui_print \"*******************************\"\n  exit 1\n}\nOUTFD=$2\nZIPFILE=$3\nmount /data 2>/dev/null\n[ -f /data/adb/magisk/util_functions.sh ] || require_new_magisk\n. /data/adb/magisk/util_functions.sh\n[ \"${MAGISK_VER_CODE:-0}\" -lt 20400 ] && require_new_magisk\ninstall_module\nexit 0\n";

    let (
        module_id,
        module_name,
        version,
        version_code,
        author,
        description,
        _zip_filename,
        update_json_url,
    ) = resolve_effective_prop_and_zip_name(targets, cfg);

    let mut module_prop = format!(
        "id={}\nname={}\nversion={}\nversionCode={}\nauthor={}\ndescription={}\n",
        module_id, module_name, version, version_code, author, description
    );
    if let Some(url) = update_json_url {
        module_prop.push_str(&format!("updateJson={}\n", url));
    }

    let mut manifest_lines = Vec::new();
    let mut legacy_cleanup_dirs = BTreeSet::new();
    let mut legacy_service_files = BTreeSet::new();

    for t in targets {
        let id = module_identity_for_package(&t.package_name, &t.version);
        let stock_rel = if t.stock_apk_path.is_some() && cfg.include_stock_apk.unwrap_or(true) {
            format!("ori/{}-{}.apk", t.package_name, sanitize_zip_slug(&t.version))
        } else {
            String::new()
        };
        manifest_lines.push(format!(
            "{}|{}|app/{}|{}",
            t.package_name, t.version, id.patched_apk_filename, stock_rel
        ));
        for old_id in legacy_module_ids_for_package(&t.package_name) {
            if old_id != module_id {
                legacy_cleanup_dirs.insert(old_id);
            }
        }
        legacy_service_files.insert(format!("/data/adb/service.d/mount_{}.sh", t.package_name));
    }
    let app_manifest_tsv = manifest_lines.join("\n") + "\n";

    let legacy_rm_block: String = legacy_cleanup_dirs
        .iter()
        .map(|old| {
            format!(
                "for LEG in \"/data/adb/modules/{old}\" \"/data/adb/modules_update/{old}\"; do\n  if [ -d \"$LEG\" ] && [ \"$LEG\" != \"$MODPATH\" ] && [ ! -f \"$LEG/.daemon_token\" ] && [ ! -f \"$LEG/bin/rvx-daemon\" ]; then\n    rm -rf \"$LEG\" 2>/dev/null || true\n  fi\ndone",
                old = old
            )
        })
        .collect::<Vec<_>>()
        .join("\n");
    let legacy_svc_rm_block: String = legacy_service_files
        .iter()
        .map(|path| format!("rm -rf \"{}\" 2>/dev/null || true", path))
        .collect::<Vec<_>>()
        .join("\n");

    let has_youtube = targets
        .iter()
        .any(|t| t.package_name == "com.google.android.youtube");
    let extra_yt_cleanup = if has_youtube {
        "rm -rf /data/adb/revanced /data/adb/service.d/*revanced*.sh /data/adb/service.d/*youtube*.sh /data/adb/post-fs-data.d/*revanced*.sh /data/adb/post-fs-data.d/*youtube*.sh 2>/dev/null || true"
    } else {
        ":"
    };

    let auto_launch_flag = if cfg.auto_launch_after_flash.unwrap_or(true) {
        "1"
    } else {
        "0"
    };
    let notify_boot_flag = if cfg.notify_on_boot.unwrap_or(true) {
        "1"
    } else {
        "0"
    };

    let ps_customize = playstore_guard_shell_block(targets, cfg, true);
    let ps_service = playstore_guard_shell_block(targets, cfg, false);

    let customize_sh = format!(
        r#"#!/system/bin/sh
SKIPUNZIP=0

if [ "${{BOOTMODE:-false}}" = "false" ]; then
  ui_print "- Installing via TWRP is not supported"
  ui_print "- Flash this module using Magisk / KernelSU / APatch Manager"
  abort "- Aborting installation !!"
fi

MANIFEST="$MODPATH/app_manifest.tsv"
[ -f "$MANIFEST" ] || abort "- app_manifest.tsv not found in module!"
AUTO_LAUNCH="{auto_launch}"

unmount_pkg() {{
  TARGET_PKG="$1"
  grep -F "/$TARGET_PKG" /proc/mounts 2>/dev/null | while read -r LINE; do
    MP=$(printf '%s\n' "$LINE" | awk '{{print $2}}')
    [ -n "$MP" ] && (umount "$MP" 2>/dev/null || umount -l "$MP" 2>/dev/null || true)
  done
  CUR_PATH=$(pm path "$TARGET_PKG" 2>/dev/null | sed -n 's/^package://p' | head -n 1)
  [ -n "$CUR_PATH" ] && (umount "$CUR_PATH" 2>/dev/null || umount -l "$CUR_PATH" 2>/dev/null || true)
}}

install_base_apk_for() {{
  TARGET_PKG="$1"
  TARGET_VER="$2"
  STOCK_REL="$3"
  BASE_APK=""
  if [ -n "$STOCK_REL" ] && [ -f "$MODPATH/$STOCK_REL" ]; then
    BASE_APK="$MODPATH/$STOCK_REL"
  else
    for CAND in "$MODPATH"/ori/"$TARGET_PKG"-*.apk "$MODPATH"/youtube/*.apk; do
      if [ -f "$CAND" ]; then
        BASE_APK="$CAND"
        break
      fi
    done
  fi
  [ -n "$BASE_APK" ] || return 1
  ui_print "- Installing base APK $TARGET_PKG v$TARGET_VER..."
  SESSION=$(pm install-create -r -d 2>/dev/null | grep -oE '[0-9]+' | head -n 1 || true)
  if [ -n "$SESSION" ]; then
    SIZE=$(stat -c '%s' "$BASE_APK" 2>/dev/null || wc -c < "$BASE_APK" 2>/dev/null | tr -d ' \n')
    if pm install-write -S "$SIZE" "$SESSION" base.apk "$BASE_APK" >/dev/null 2>&1 || pm install-write "$SESSION" base.apk "$BASE_APK" >/dev/null 2>&1; then
      if pm install-commit "$SESSION" >/dev/null 2>&1; then
        return 0
      fi
    fi
    pm install-abandon "$SESSION" >/dev/null 2>&1 || true
  fi
  TMP_BASE="/data/local/tmp/rvx-base-$TARGET_PKG.apk"
  cp "$BASE_APK" "$TMP_BASE"
  chmod 644 "$TMP_BASE"
  OUT=$(pm install -r -d "$TMP_BASE" 2>&1) || true
  rm -f "$TMP_BASE"
  printf '%s\n' "$OUT" | grep -qx 'Success'
}}

{ps_customize}

if [ -d "$MODPATH/youtube" ]; then
  mkdir -p "$MODPATH/ori"
  for OLD in "$MODPATH"/youtube/*.apk; do
    [ -f "$OLD" ] && mv "$OLD" "$MODPATH/ori/" 2>/dev/null || true
  done
  rmdir "$MODPATH/youtube" 2>/dev/null || true
fi

FIRST_PKG=""
MOUNTED_COUNT=0
while IFS='|' read -r PKGNAME RVAPPVER RVREL STOCKREL; do
  [ -n "$PKGNAME" ] || continue
  RVAPK="$MODPATH/$RVREL"
  ui_print "- Installing $PKGNAME v$RVAPPVER (via bind-mount)..."
  unmount_pkg "$PKGNAME"

  STOCKAPPVER=$(dumpsys package "$PKGNAME" 2>/dev/null | sed -n 's/^[[:space:]]*versionName=//p' | head -n 1)
  PKGCOUNT=$(pm path "$PKGNAME" 2>/dev/null | grep -c '^package:' || true)

  if [ -z "$STOCKAPPVER" ] || [ "$STOCKAPPVER" != "$RVAPPVER" ] || [ "$PKGCOUNT" != "1" ]; then
    if ! install_base_apk_for "$PKGNAME" "$RVAPPVER" "$STOCKREL"; then
      ui_print "- Base APK $PKGNAME v$RVAPPVER is not installed yet (installed: ${{STOCKAPPVER:-none}}, split count: $PKGCOUNT)"
      abort "- Install stock APK v$RVAPPVER first or re-export the module with Base APK included!"
    fi
    STOCKAPPVER=$(dumpsys package "$PKGNAME" 2>/dev/null | sed -n 's/^[[:space:]]*versionName=//p' | head -n 1)
    PKGCOUNT=$(pm path "$PKGNAME" 2>/dev/null | grep -c '^package:' || true)
  fi

  if [ "$STOCKAPPVER" != "$RVAPPVER" ] || [ "$PKGCOUNT" != "1" ]; then
    ui_print "- APK version or type mismatch for $PKGNAME: installed=$STOCKAPPVER (count=$PKGCOUNT), target=$RVAPPVER"
    abort "- Aborting installation to prevent app crashes !!"
  fi

  [ -f "$RVAPK" ] || abort "- Patched APK not found: $RVAPK"
  STOCKAPK=$(pm path "$PKGNAME" 2>/dev/null | sed -n 's/^package://p' | head -n 1)
  [ -n "$STOCKAPK" ] && [ -f "$STOCKAPK" ] || abort "- Target base.apk path for $PKGNAME not found!"

  unmount_pkg "$PKGNAME"
  chmod 644 "$RVAPK"
  chown system:system "$RVAPK" 2>/dev/null || true
  chcon u:object_r:apk_data_file:s0 "$RVAPK" 2>/dev/null || true
  mount -o bind "$RVAPK" "$STOCKAPK" || abort "- Failed to bind-mount onto $STOCKAPK"
  [ "$(stat -c '%d:%i' "$RVAPK")" = "$(stat -c '%d:%i' "$STOCKAPK")" ] || abort "- Bind-mount inode verification failed for $PKGNAME!"
  am force-stop "$PKGNAME" 2>/dev/null || true
  MOUNTED_COUNT=$((MOUNTED_COUNT + 1))
  [ -n "$FIRST_PKG" ] || FIRST_PKG="$PKGNAME"
done < "$MANIFEST"

touch "$MODPATH/skip_mount"
if [ -e /data/local/tmp/magisk ]; then
  ui_print "- TempRoot detected; wait_until_login enabled on boot."
  touch "$MODPATH/.temproot"
fi

{legacy_rm}
{legacy_svc_rm}
{extra_yt_cleanup}
apply_playstore_guard

chmod 755 "$MODPATH/service.sh" "$MODPATH/action.sh" "$MODPATH/uninstall.sh" 2>/dev/null || true
ui_print "- Bind-mount active and verified ($MOUNTED_COUNT app(s))!"
if [ "$AUTO_LAUNCH" = "1" ] && [ -n "$FIRST_PKG" ]; then
  ui_print "- Opening $FIRST_PKG in 2 seconds..."
  sleep 2
  monkey -p "$FIRST_PKG" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1 || true
fi
"#,
        auto_launch = auto_launch_flag,
        ps_customize = ps_customize,
        legacy_rm = legacy_rm_block,
        legacy_svc_rm = legacy_svc_rm_block,
        extra_yt_cleanup = extra_yt_cleanup
    );

    let safe_notify_title = {
        let s = sanitize_notify_title(&module_name);
        if s.is_empty() {
            "RVext Module".to_string()
        } else {
            s
        }
    };
    let service_sh = format!(
        r#"#!/system/bin/sh
MODPATH=${{0%/*}}
MANIFEST="$MODPATH/app_manifest.tsv"
LOG_FILE="$MODPATH/module.log"
NOTIFY_BOOT="{notify_boot}"
MODULE_TITLE={module_title_quoted}

log_msg() {{
  printf '%s %s\n' "$(date '+%H:%M:%S' 2>/dev/null || echo boot)" "$1" >> "$LOG_FILE" 2>/dev/null || true
}}

{ps_service}

(
  flock -x 9 2>/dev/null || true
  : > "$LOG_FILE" 2>/dev/null || true
  log_msg "[Boot] Starting $MODULE_TITLE"

  N=0
  until [ "$(getprop sys.boot_completed)" = "1" ]; do
    N=$((N + 1)); [ "$N" -lt 120 ] || exit 1
    sleep 2
  done

  if [ -e /data/local/tmp/magisk ] || [ -f "$MODPATH/.temproot" ]; then
    while [ -n "$(dumpsys window policy 2>/dev/null | grep mInputRestricted=true)" ]; do sleep 2; done
    while [ ! -d "/sdcard/Android" ]; do sleep 2; done
    sleep 60
  else
    sleep 3
  fi

  [ -f "$MANIFEST" ] || {{ log_msg "[Error] app_manifest.tsv not found"; exit 1; }}

  MOUNTED=0
  while IFS='|' read -r PKGNAME RVAPPVER RVREL STOCKREL; do
    [ -n "$PKGNAME" ] || continue
    RVAPK="$MODPATH/$RVREL"
    [ -f "$RVAPK" ] || {{ log_msg "[Skip] $RVAPK does not exist"; continue; }}

    STOCKAPPVER=$(dumpsys package "$PKGNAME" 2>/dev/null | sed -n 's/^[[:space:]]*versionName=//p' | head -n 1)
    PKGCOUNT=$(pm path "$PKGNAME" 2>/dev/null | grep -c '^package:' || true)

    if [ "$STOCKAPPVER" != "$RVAPPVER" ] || [ "$PKGCOUNT" != "1" ]; then
      BASE_APK=""
      if [ -n "$STOCKREL" ] && [ -f "$MODPATH/$STOCKREL" ]; then
        BASE_APK="$MODPATH/$STOCKREL"
      else
        for CAND in "$MODPATH"/ori/"$PKGNAME"-*.apk "$MODPATH"/youtube/*.apk; do
          [ -f "$CAND" ] && {{ BASE_APK="$CAND"; break; }}
        done
      fi
      if [ -n "$BASE_APK" ]; then
        TMP_BASE="/data/local/tmp/rvx-boot-$PKGNAME.apk"
        cp "$BASE_APK" "$TMP_BASE"
        chmod 644 "$TMP_BASE"
        pm install -r -d "$TMP_BASE" >/dev/null 2>&1 || true
        rm -f "$TMP_BASE"
        STOCKAPPVER=$(dumpsys package "$PKGNAME" 2>/dev/null | sed -n 's/^[[:space:]]*versionName=//p' | head -n 1)
        PKGCOUNT=$(pm path "$PKGNAME" 2>/dev/null | grep -c '^package:' || true)
      fi
    fi

    if [ "$STOCKAPPVER" != "$RVAPPVER" ] || [ "$PKGCOUNT" != "1" ]; then
      log_msg "[Error] Version mismatch for $PKGNAME (installed=$STOCKAPPVER, module=$RVAPPVER, split=$PKGCOUNT)"
      continue
    fi

    STOCKAPK=$(pm path "$PKGNAME" 2>/dev/null | sed -n 's/^package://p' | head -n 1)
    [ -n "$STOCKAPK" ] && [ -f "$STOCKAPK" ] || {{ log_msg "[Error] APK path for $PKGNAME not found"; continue; }}

    if [ "$(stat -c '%d:%i' "$RVAPK" 2>/dev/null)" != "$(stat -c '%d:%i' "$STOCKAPK" 2>/dev/null)" ]; then
      while grep -Fq " $STOCKAPK " /proc/mounts 2>/dev/null; do
        umount "$STOCKAPK" 2>/dev/null || umount -l "$STOCKAPK" 2>/dev/null || break
      done
      chmod 644 "$RVAPK"
      chown system:system "$RVAPK" 2>/dev/null || true
      chcon u:object_r:apk_data_file:s0 "$RVAPK" 2>/dev/null || true
      mount -o bind "$RVAPK" "$STOCKAPK" || {{ log_msg "[Error] mount failed for $PKGNAME"; continue; }}
    fi

    if [ "$(stat -c '%d:%i' "$RVAPK" 2>/dev/null)" = "$(stat -c '%d:%i' "$STOCKAPK" 2>/dev/null)" ]; then
      am force-stop "$PKGNAME" 2>/dev/null || true
      MOUNTED=$((MOUNTED + 1))
      log_msg "[OK] $PKGNAME v$RVAPPVER mounted ($STOCKAPK)"
    fi
  done < "$MANIFEST"

  apply_playstore_guard

  if [ "$NOTIFY_BOOT" = "1" ] && [ "$MOUNTED" -gt 0 ]; then
    su -lp 2000 -c "cmd notification post -S bigtext -t '{notify_title}' tag '✅ $MOUNTED RVext app(s) active & ready'" >/dev/null 2>&1 || true
  fi
) 9>"$MODPATH/.rvx-mount.lock"
"#,
        notify_boot = notify_boot_flag,
        module_title_quoted = shell_single_quote(&safe_notify_title),
        notify_title = safe_notify_title,
        ps_service = ps_service
    );

    let ps_action = playstore_guard_shell_block(targets, cfg, false);
    let action_sh = format!(
        r#"#!/system/bin/sh
MODPATH=${{0%/*}}
MANIFEST="$MODPATH/app_manifest.tsv"
LOG_FILE="$MODPATH/module.log"

log_msg() {{
  echo "$1"
  printf '%s %s\n' "$(date '+%H:%M:%S' 2>/dev/null || echo action)" "$1" >> "$LOG_FILE" 2>/dev/null || true
}}

{ps_action}

[ -f "$MANIFEST" ] || {{ echo "ERROR: app_manifest.tsv not found ($MANIFEST)"; exit 1; }}

FIRST_PKG=""
MOUNTED=0
while IFS='|' read -r PKGNAME RVAPPVER RVREL STOCKREL; do
  [ -n "$PKGNAME" ] || continue
  RVAPK="$MODPATH/$RVREL"
  [ -f "$RVAPK" ] || {{ echo "ERROR: Module APK not found ($RVAPK)"; continue; }}

  STOCKAPPVER=$(dumpsys package "$PKGNAME" 2>/dev/null | sed -n 's/^[[:space:]]*versionName=//p' | head -n 1)
  PKGCOUNT=$(pm path "$PKGNAME" 2>/dev/null | grep -c '^package:' || true)

  echo "Package : $PKGNAME"
  echo "Device  : ${{STOCKAPPVER:-Not installed}} (split=$PKGCOUNT)"
  echo "Module  : $RVAPPVER"

  if [ "$STOCKAPPVER" != "$RVAPPVER" ] || [ "$PKGCOUNT" != "1" ]; then
    BASE_APK=""
    if [ -n "$STOCKREL" ] && [ -f "$MODPATH/$STOCKREL" ]; then
      BASE_APK="$MODPATH/$STOCKREL"
    else
      for CAND in "$MODPATH"/ori/"$PKGNAME"-*.apk "$MODPATH"/youtube/*.apk; do
        [ -f "$CAND" ] && {{ BASE_APK="$CAND"; break; }}
      done
    fi
    if [ -n "$BASE_APK" ]; then
      echo "Reinstalling base APK $PKGNAME v$RVAPPVER..."
      TMP_BASE="/data/local/tmp/rvx-action-$PKGNAME.apk"
      cp "$BASE_APK" "$TMP_BASE"
      chmod 644 "$TMP_BASE"
      pm install -r -d "$TMP_BASE" || {{ rm -f "$TMP_BASE"; continue; }}
      rm -f "$TMP_BASE"
    else
      echo "ERROR: Base APK unavailable and device version does not match ($PKGNAME)."
      continue
    fi
  fi

  STOCKAPK=$(pm path "$PKGNAME" 2>/dev/null | sed -n 's/^package://p' | head -n 1)
  [ -n "$STOCKAPK" ] && [ -f "$STOCKAPK" ] || {{ echo "ERROR: Target APK path not found ($PKGNAME)"; continue; }}

  while grep -Fq " $STOCKAPK " /proc/mounts 2>/dev/null; do
    umount "$STOCKAPK" 2>/dev/null || umount -l "$STOCKAPK" 2>/dev/null || break
  done
  chmod 644 "$RVAPK"
  chown system:system "$RVAPK" 2>/dev/null || true
  chcon u:object_r:apk_data_file:s0 "$RVAPK" 2>/dev/null || true
  mount -o bind "$RVAPK" "$STOCKAPK" || {{ echo "ERROR: Bind-mount failed ($PKGNAME)"; continue; }}
  [ "$(stat -c '%d:%i' "$RVAPK")" = "$(stat -c '%d:%i' "$STOCKAPK")" ] || {{ echo "ERROR: Mount inode mismatch ($PKGNAME)"; continue; }}
  am force-stop "$PKGNAME" 2>/dev/null || true
  MOUNTED=$((MOUNTED + 1))
  [ -n "$FIRST_PKG" ] || FIRST_PKG="$PKGNAME"
done < "$MANIFEST"

apply_playstore_guard

if [ "$MOUNTED" -gt 0 ]; then
  echo "SUCCESS: $MOUNTED app(s) mounted successfully!"
  if [ "${{RVX_NO_LAUNCH:-0}}" != "1" ]; then
    echo "Launching $FIRST_PKG..."
    sleep 1
    monkey -p "$FIRST_PKG" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1 || true
  fi
else
  echo "ERROR: No apps were mounted successfully."
  exit 1
fi
"#,
        ps_action = ps_action
    );

    let uninstall_sh = format!(
        r#"#!/system/bin/sh
MODPATH=${{0%/*}}
MANIFEST="$MODPATH/app_manifest.tsv"
{shared_helpers}

if [ -f "$MANIFEST" ]; then
  while IFS='|' read -r PKGNAME _VER _RVREL _STOCKREL; do
    [ -n "$PKGNAME" ] || continue
    grep -F "/$PKGNAME" /proc/mounts 2>/dev/null | while read -r LINE; do
      MP=$(printf '%s\n' "$LINE" | awk '{{print $2}}')
      [ -n "$MP" ] && (umount "$MP" 2>/dev/null || umount -l "$MP" 2>/dev/null || true)
    done
    STOCK_PATH=$(pm path "$PKGNAME" 2>/dev/null | sed -n 's/^package://p' | head -n 1)
    if [ -n "$STOCK_PATH" ]; then
      umount "$STOCK_PATH" 2>/dev/null || umount -l "$STOCK_PATH" 2>/dev/null || true
    fi
    am force-stop "$PKGNAME" 2>/dev/null || true
  done < "$MANIFEST"
fi

if [ -d "$MODPATH/.rvx-backup" ]; then
  SQLITE_BIN=$(find_sqlite3_bin || true)
  DB_DIRS=$(find_vending_db_dirs || true)
  if [ -n "$SQLITE_BIN" ] && [ -n "$DB_DIRS" ]; then
    am force-stop com.android.vending 2>/dev/null || true
    for DB_DIR in $DB_DIRS; do
      LIB_DB="$DB_DIR/library.db"
      if [ -f "$LIB_DB" ]; then
        for SQL_BK in "$MODPATH"/.rvx-backup/ownership-*.sql; do
          [ -s "$SQL_BK" ] || continue
          sed 's/^INSERT INTO /INSERT OR IGNORE INTO /' "$SQL_BK" | "$SQLITE_BIN" "$LIB_DB" >/dev/null 2>&1 || true
        done
        "$SQLITE_BIN" "$LIB_DB" "PRAGMA wal_checkpoint(TRUNCATE);" >/dev/null 2>&1 || true
      fi
    done
  fi
fi
"#,
        shared_helpers = SHELL_SHARED_DB_HELPERS
    );

    ModuleZipScripts {
        update_binary,
        updater_script: "#MAGISK\n",
        app_manifest_tsv,
        module_prop,
        customize_sh,
        service_sh,
        action_sh,
        uninstall_sh,
    }
}

fn profile_config_path(workspace: &Path) -> PathBuf {
    workspace.join("metadata").join("module-maker-profile.json")
}

pub async fn read_module_config(state: &AppState) -> ModuleMakerConfig {
    let selection = read_storage_selection(state).await;
    let workspace = selection
        .as_ref()
        .and_then(|v| v.get("workspacePath").or_else(|| v.get("storagePath")))
        .and_then(Value::as_str)
        .map(PathBuf::from)
        .unwrap_or_else(|| storage_defaults(state).0);
    let path = profile_config_path(&workspace);
    tokio::fs::read(&path)
        .await
        .ok()
        .and_then(|bytes| serde_json::from_slice::<ModuleMakerConfig>(&bytes).ok())
        .unwrap_or_default()
}

pub async fn save_module_config(
    state: &AppState,
    cfg: &ModuleMakerConfig,
) -> Result<(), String> {
    let selection = read_storage_selection(state).await;
    let workspace = selection
        .as_ref()
        .and_then(|v| v.get("workspacePath").or_else(|| v.get("storagePath")))
        .and_then(Value::as_str)
        .map(PathBuf::from)
        .unwrap_or_else(|| storage_defaults(state).0);
    let path = profile_config_path(&workspace);
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|e| format!("Failed to create module profile folder: {}", e))?;
    }
    let bytes = serde_json::to_vec_pretty(cfg)
        .map_err(|e| format!("Failed to serialize module profile: {}", e))?;
    tokio::fs::write(&path, bytes)
        .await
        .map_err(|e| format!("Failed to save module profile: {}", e))
}

pub fn merge_module_config(
    base: &ModuleMakerConfig,
    override_cfg: Option<&ModuleMakerConfig>,
) -> ModuleMakerConfig {
    let Some(ov) = override_cfg else {
        return base.clone();
    };
    ModuleMakerConfig {
        module_id: ov.module_id.clone().or_else(|| base.module_id.clone()),
        module_name: ov.module_name.clone().or_else(|| base.module_name.clone()),
        version: ov.version.clone().or_else(|| base.version.clone()),
        version_suffix: ov.version_suffix.clone().or_else(|| base.version_suffix.clone()),
        version_code: ov.version_code.or(base.version_code),
        author: ov.author.clone().or_else(|| base.author.clone()),
        description: ov.description.clone().or_else(|| base.description.clone()),
        update_json_url: ov.update_json_url.clone().or_else(|| base.update_json_url.clone()),
        include_stock_apk: ov.include_stock_apk.or(base.include_stock_apk),
        play_store_exclude_mode: ov
            .play_store_exclude_mode
            .clone()
            .or_else(|| base.play_store_exclude_mode.clone()),
        extra_exclude_packages: if ov.extra_exclude_packages.is_empty() {
            base.extra_exclude_packages.clone()
        } else {
            ov.extra_exclude_packages.clone()
        },
        notify_on_boot: ov.notify_on_boot.or(base.notify_on_boot),
        auto_launch_after_flash: ov.auto_launch_after_flash.or(base.auto_launch_after_flash),
        generate_update_json: ov.generate_update_json.or(base.generate_update_json),
        zip_base_url: ov.zip_base_url.clone().or_else(|| base.zip_base_url.clone()),
        source: ov.source.clone().or_else(|| base.source.clone()),
        tag: ov.tag.clone().or_else(|| base.tag.clone()),
        engine: ov.engine.clone().or_else(|| base.engine.clone()),
        patch_count: ov.patch_count.or(base.patch_count),
    }
}

pub async fn find_matching_stock_apk(
    state: &AppState,
    workspace_dir: &Path,
    pkg: &str,
    ver: &str,
) -> Option<PathBuf> {
    let cache = workspace_dir.join("cache");
    let mut stock_candidates = vec![
        crate::apk::cache_path(&cache, pkg, ver),
        crate::apk::custom_cache_path_with_ext(&cache, pkg, ver, "apk"),
        cache.join(format!("{}-{}.apk", pkg, ver)),
    ];
    for legacy_dir in [state.modpath.join("ori"), state.modpath.join("youtube")] {
        if let Ok(mut entries) = tokio::fs::read_dir(&legacy_dir).await {
            while let Ok(Some(entry)) = entries.next_entry().await {
                let path = entry.path();
                if path.extension().is_some_and(|e| e == "apk") {
                    stock_candidates.push(path);
                }
            }
        }
    }
    for cand in stock_candidates {
        if !cand.is_file() {
            continue;
        }
        let check_path = cand.clone();
        let expected_pkg = pkg.to_string();
        let expected_ver = ver.to_string();
        let valid = tokio::task::spawn_blocking(move || {
            crate::apk::validate_clean_stock_fast(&check_path, &expected_pkg, &expected_ver).is_ok()
        })
        .await
        .ok()
        .unwrap_or(false);
        if valid {
            return Some(cand);
        }
    }
    None
}

pub async fn list_module_candidates(state: &AppState) -> Vec<Value> {
    let selection = read_storage_selection(state).await;
    let output_dir = selection
        .as_ref()
        .and_then(|v| v.get("outputPath"))
        .and_then(Value::as_str)
        .map(PathBuf::from)
        .unwrap_or_else(|| storage_defaults(state).1);
    let workspace_dir = selection
        .as_ref()
        .and_then(|v| v.get("workspacePath").or_else(|| v.get("storagePath")))
        .and_then(Value::as_str)
        .map(PathBuf::from)
        .unwrap_or_else(|| storage_defaults(state).0);

    let mut apk_paths = Vec::new();
    let mut queue = vec![output_dir.clone()];
    while let Some(dir) = queue.pop() {
        let Ok(mut entries) = tokio::fs::read_dir(&dir).await else {
            continue;
        };
        while let Ok(Some(entry)) = entries.next_entry().await {
            let p = entry.path();
            if p.is_dir() {
                if dir == output_dir {
                    queue.push(p);
                }
            } else if p.extension().is_some_and(|e| e == "apk") {
                apk_paths.push(p);
            }
        }
    }

    let mut items = Vec::new();
    for p in apk_paths {
        let file_name = p
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or_default()
            .to_string();
        let is_nonroot_hint = file_name.to_ascii_lowercase().contains("nonroot");
        let inspect_path = p.clone();
        let Ok(Ok(id)) = tokio::task::spawn_blocking(move || crate::apk::inspect_apk_identity_fast(&inspect_path)).await else {
            continue;
        };
        let has_stock = crate::apk::cache_path(&workspace_dir.join("cache"), &id.package, &id.version).is_file();
        let size = tokio::fs::metadata(&p).await.map(|m| m.len()).unwrap_or(0);
        let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or_default();
        let prov_path = workspace_dir
            .join("metadata")
            .join(format!("{}.provenance.json", stem));
        let prov: Option<Value> = tokio::fs::read(&prov_path)
            .await
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok());

        let is_root = prov
            .as_ref()
            .and_then(|v| {
                v.get("mode")
                    .and_then(Value::as_str)
                    .map(|m| m.eq_ignore_ascii_case("root"))
                    .or_else(|| v.get("is_root").and_then(Value::as_bool))
            })
            .unwrap_or(!is_nonroot_hint);
        let source = prov
            .as_ref()
            .and_then(|v| v.get("patchSource").or_else(|| v.get("patch_source")))
            .and_then(Value::as_str)
            .unwrap_or_default();
        let tag = prov
            .as_ref()
            .and_then(|v| v.get("patchTag").or_else(|| v.get("patch_tag")))
            .and_then(Value::as_str)
            .unwrap_or_default();
        let engine = prov
            .as_ref()
            .and_then(|v| v.get("engine"))
            .and_then(Value::as_str)
            .unwrap_or_default();
        let patch_count = prov
            .as_ref()
            .and_then(|v| v.get("includedPatches").or_else(|| v.get("included_patches")))
            .and_then(Value::as_array)
            .map(|a| a.len());

        items.push(json!({
            "path": p.to_string_lossy(),
            "fileName": file_name,
            "package": id.package,
            "version": id.version,
            "label": short_label_for_package(&id.package),
            "bytes": size,
            "hasStockCache": has_stock,
            "isRoot": is_root,
            "source": source,
            "tag": tag,
            "engine": engine,
            "patchCount": patch_count,
        }));
    }

    items.sort_by(|a, b| {
        let ra = a.get("isRoot").and_then(Value::as_bool).unwrap_or(false);
        let rb = b.get("isRoot").and_then(Value::as_bool).unwrap_or(false);
        rb.cmp(&ra).then_with(|| {
            let la = a.get("label").and_then(Value::as_str).unwrap_or("");
            let lb = b.get("label").and_then(Value::as_str).unwrap_or("");
            la.cmp(lb)
        })
    });
    items
}

pub fn build_update_json_value(
    targets: &[ModuleAppTarget],
    cfg: &ModuleMakerConfig,
    zip_filename: &str,
) -> Value {
    let (_, _, version, version_code, _, _, _, _) =
        resolve_effective_prop_and_zip_name(targets, cfg);
    let release_type = if version.contains("-R") { "beta" } else { "stable" };
    let zip_url = cfg
        .zip_base_url
        .as_deref()
        .map(sanitize_prop_line)
        .filter(|s| !s.is_empty())
        .map(|base| {
            let trimmed = base.trim_end_matches('/');
            format!("{}/{}", trimmed, zip_filename)
        })
        .unwrap_or_else(|| {
            format!(
                "https://github.com/Zy0x/YouTube-Revanced/releases/download/{}/{}",
                version, zip_filename
            )
        });
    json!({
        "version": version,
        "tagName": version,
        "versionCode": version_code,
        "zipUrl": zip_url,
        "changelog": "https://raw.githubusercontent.com/Zy0x/YouTube-Revanced/main/changelog.md",
        "releaseType": release_type
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rvext_naming_applies_to_youtube_and_other_apps() {
        let yt = module_identity_for_package("com.google.android.youtube", "21.45.90");
        assert_eq!(yt.module_id, "YouTube-RVext");
        assert_eq!(yt.module_name, "YouTube RVext");
        assert_eq!(yt.patched_apk_filename, "YouTube-RVext-21.45.90.apk");
        assert_eq!(yt.zip_filename, "YouTube-RVext-v21.45.90.zip");

        let ytm = module_identity_for_package("com.google.android.apps.youtube.music", "8.10.52");
        assert_eq!(ytm.module_id, "YTMusic-RVext");
        assert_eq!(ytm.module_name, "YTMusic RVext");
        assert_eq!(ytm.patched_apk_filename, "YTMusic-RVext-8.10.52.apk");

        let x = module_identity_for_package("com.twitter.android", "10.60.0");
        assert_eq!(x.module_id, "X-RVext");
        assert_eq!(legacy_module_ids_for_package("com.google.android.youtube"), vec![
            "YouTube-RVX".to_string(),
            "rvx_patcher_com_google_android_youtube".to_string(),
        ]);
    }

    #[test]
    fn dynamic_module_prop_and_playstore_appstate_fix_are_generated() {
        let targets = vec![
            ModuleAppTarget {
                package_name: "com.google.android.youtube".into(),
                version: "21.45.90".into(),
                label: "YouTube".into(),
                patched_apk_path: PathBuf::from("/tmp/yt.apk"),
                stock_apk_path: Some(PathBuf::from("/tmp/yt-stock.apk")),
            },
            ModuleAppTarget {
                package_name: "com.google.android.apps.youtube.music".into(),
                version: "8.10.52".into(),
                label: "YTMusic".into(),
                patched_apk_path: PathBuf::from("/tmp/ytm.apk"),
                stock_apk_path: None,
            },
        ];
        let cfg = ModuleMakerConfig {
            version_suffix: Some("R1".into()),
            version_code: Some(20261216),
            author: Some("Zy0x".into()),
            description: Some("Suite {apps} via {engine}\nignored-newline".into()),
            play_store_exclude_mode: Some("auto".into()),
            extra_exclude_packages: vec!["com.reddit.frontpage".into()],
            ..Default::default()
        };
        let scripts = build_module_scripts(&targets, &cfg);
        assert!(scripts.module_prop.contains("id=Suite-RVext\n"));
        assert!(scripts.module_prop.contains("versionCode=20261216\n"));
        assert!(scripts.module_prop.contains("-R1\n"));
        assert!(scripts.module_prop.contains("description=Suite YouTube v21.45.90, YTMusic v8.10.52 via Native ignored-newline\n"));
        assert!(scripts.module_prop.contains("updateJson="));
        assert!(scripts.app_manifest_tsv.contains("com.google.android.youtube|21.45.90|app/YouTube-RVext-21.45.90.apk|ori/com.google.android.youtube-21.45.90.apk"));
        assert!(scripts.app_manifest_tsv.contains("com.google.android.apps.youtube.music|8.10.52|app/YTMusic-RVext-8.10.52.apk|"));
        assert!(scripts.service_sh.contains("UPDATE $TBL SET auto_update=2"));
        assert!(scripts.service_sh.contains("ZYGISK_OK=0"));
        assert!(scripts.service_sh.contains("elif [ \"$PLAYSTORE_MODE\" = \"auto\" ] && [ \"$ZYGISK_OK\" -eq 0 ]; then"));
        assert!(scripts.service_sh.contains("ownership-$APP.sql"));
        assert!(scripts.service_sh.contains("am force-stop com.android.vending"));
        assert!(scripts.service_sh.contains("EXCLUDE_APPS=\"com.google.android.apps.youtube.music com.google.android.youtube com.reddit.frontpage\""));
        assert!(scripts.uninstall_sh.contains("INSERT OR IGNORE INTO"));
        assert!(scripts.customize_sh.contains("/data/adb/modules/YouTube-RVX"));
        assert!(scripts.customize_sh.contains("[ \"$LEG\" != \"$MODPATH\" ]"));
        assert!(scripts.customize_sh.contains("[ ! -f \"$LEG/.daemon_token\" ]"));
        assert!(scripts.customize_sh.contains("[ ! -f \"$LEG/bin/rvx-daemon\" ]"));
        assert!(!scripts.customize_sh.contains("com.example.app2"));
    }

    #[test]
    fn sanitize_notify_title_strips_shell_metacharacters() {
        assert_eq!(sanitize_notify_title("YouTube's \"$(id)`x`;\\n"), "YouTubes (id)xn");
    }
}
