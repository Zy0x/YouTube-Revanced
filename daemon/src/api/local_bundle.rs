use super::storage::{read_storage_selection, storage_defaults};
use crate::patcher::{sha256_file, validate_downloaded_patch_bundle, LOCAL_BUNDLE_SCHEME};
use crate::patcher_io::{local_bundle_path, local_bundles_dir, parse_local_bundle_id};
use crate::state::AppState;
use crate::utils::get_java_binary_in;
use axum::{
    extract::{Multipart, State},
    http::StatusCode,
    response::{IntoResponse, Json, Response},
};
use serde::Deserialize;
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tokio::io::AsyncWriteExt;

struct PartCleanup(Option<PathBuf>);
impl Drop for PartCleanup {
    fn drop(&mut self) {
        if let Some(path) = self.0.take() {
            let _ = std::fs::remove_file(path);
        }
    }
}

fn sanitize_bundle_stem(raw: &str) -> String {
    let base = raw
        .trim()
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or("bundle");
    let stem = base
        .strip_suffix(".mpp")
        .or_else(|| base.strip_suffix(".MPP"))
        .or_else(|| base.strip_suffix(".reseam"))
        .or_else(|| base.strip_suffix(".RESEAM"))
        .unwrap_or(base);
    let mut cleaned = String::with_capacity(stem.len().min(32));
    for ch in stem.chars() {
        let lower = ch.to_ascii_lowercase();
        if lower.is_ascii_alphanumeric() || lower == '-' || lower == '_' {
            cleaned.push(lower);
        } else if !cleaned.ends_with('-') && !cleaned.is_empty() {
            cleaned.push('-');
        }
        if cleaned.len() >= 28 {
            break;
        }
    }
    let trimmed = cleaned.trim_matches(['-', '_']);
    if trimmed.is_empty() {
        "local-bundle".to_string()
    } else {
        trimmed.to_string()
    }
}

fn detect_bundle_ext(file_name: &str) -> Option<&'static str> {
    let lower = file_name.trim().to_ascii_lowercase();
    if lower.ends_with(".mpp") {
        Some("mpp")
    } else if lower.ends_with(".reseam") {
        Some("reseam")
    } else {
        None
    }
}

fn workspace_cache_dir(selection: Option<&Value>, state: &AppState) -> (PathBuf, PathBuf) {
    let workspace = selection
        .and_then(|v| v.get("workspacePath").or_else(|| v.get("storagePath")))
        .and_then(Value::as_str)
        .map(PathBuf::from)
        .unwrap_or_else(|| storage_defaults(state).0);
    let cache = workspace.join("cache");
    (workspace, cache)
}

fn parse_option_value(raw: &str, opt_type: &str) -> Value {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.eq_ignore_ascii_case("null") {
        return Value::Null;
    }
    let t = opt_type.to_ascii_lowercase();
    if t.contains("bool") {
        if let Ok(b) = trimmed.parse::<bool>() {
            return Value::Bool(b);
        }
    } else if t.contains("int") || t.contains("long") {
        if let Ok(n) = trimmed.parse::<i64>() {
            return json!(n);
        }
    } else if t.contains("float") || t.contains("double") {
        if let Ok(f) = trimmed.parse::<f64>() {
            return json!(f);
        }
    } else if trimmed.starts_with('[') || trimmed.starts_with('{') {
        if let Ok(v) = serde_json::from_str::<Value>(trimmed) {
            return v;
        }
    }
    Value::String(trimmed.to_string())
}

pub(crate) fn parse_morphe_list_patches(output: &str) -> Vec<Value> {
    #[derive(Default)]
    struct DraftOption {
        title: String,
        description: String,
        required: bool,
        key: String,
        default_raw: String,
        opt_type: String,
        values: Vec<(String, String)>,
        in_possible_values: bool,
        in_description: bool,
    }
    #[derive(Default)]
    struct DraftPatch {
        name: String,
        description: String,
        enabled: bool,
        compatible: Vec<(String, Vec<String>)>,
        options: Vec<DraftOption>,
        in_description: bool,
    }

    fn flush_option(patch: &mut DraftPatch, opt: &mut Option<DraftOption>) {
        if let Some(o) = opt.take() {
            if !o.key.is_empty() {
                patch.options.push(o);
            }
        }
    }

    fn flush_patch(out: &mut Vec<Value>, cur: &mut Option<DraftPatch>, opt: &mut Option<DraftOption>) {
        let Some(mut p) = cur.take() else { return };
        flush_option(&mut p, opt);
        if p.name.is_empty() {
            return;
        }
        let compat = if p.compatible.is_empty() {
            Value::Null
        } else {
            Value::Array(
                p.compatible
                    .into_iter()
                    .map(|(pkg, versions)| {
                        json!({
                            "name": pkg,
                            "packageName": pkg,
                            "versions": versions
                        })
                    })
                    .collect(),
            )
        };
        let options: Vec<Value> = p
            .options
            .into_iter()
            .map(|o| {
                let typ = if o.opt_type.is_empty() {
                    "String".to_string()
                } else {
                    o.opt_type
                };
                let default_val = parse_option_value(&o.default_raw, &typ);
                let mut obj = serde_json::Map::new();
                obj.insert("key".into(), json!(o.key));
                obj.insert(
                    "title".into(),
                    json!(if o.title.is_empty() { o.key.clone() } else { o.title }),
                );
                obj.insert("description".into(), json!(o.description));
                obj.insert("required".into(), json!(o.required));
                obj.insert("type".into(), json!(typ));
                obj.insert("default".into(), default_val);
                if !o.values.is_empty() {
                    let mut values_map = serde_json::Map::new();
                    for (label, raw_val) in o.values {
                        values_map.insert(label, parse_option_value(&raw_val, &typ));
                    }
                    obj.insert("values".into(), Value::Object(values_map));
                }
                Value::Object(obj)
            })
            .collect();
        out.push(json!({
            "name": p.name,
            "description": p.description,
            "use": p.enabled,
            "default": p.enabled,
            "excluded": !p.enabled,
            "compatiblePackages": compat,
            "options": options,
        }));
    }

    let mut out = Vec::new();
    let mut current: Option<DraftPatch> = None;
    let mut current_opt: Option<DraftOption> = None;
    let mut section = "";
    let mut compat_sub = "";

    for raw_line in output.lines() {
        let line = raw_line.trim_end_matches('\r');
        let trimmed = line.trim();
        // Morphe CLI v2.8+ prefixes the very first patch line with "INFO: ".
        let header_line = trimmed.strip_prefix("INFO: ").unwrap_or(trimmed);

        if let Some(rest) = header_line.strip_prefix("Name:") {
            let name = rest.trim();
            if !name.is_empty() {
                flush_patch(&mut out, &mut current, &mut current_opt);
                current = Some(DraftPatch {
                    name: name.to_string(),
                    enabled: true,
                    ..Default::default()
                });
                section = "";
                compat_sub = "";
            }
            continue;
        }
        if header_line.starts_with("Index:") {
            flush_patch(&mut out, &mut current, &mut current_opt);
            section = "";
            compat_sub = "";
            continue;
        }

        let Some(patch) = current.as_mut() else {
            continue;
        };

        if let Some(rest) = trimmed.strip_prefix("Description:") {
            let val = rest.trim().to_string();
            if section == "options" {
                if let Some(opt) = current_opt.as_mut() {
                    opt.description = val;
                    opt.in_description = true;
                    opt.in_possible_values = false;
                }
            } else {
                patch.description = val;
                patch.in_description = true;
            }
            continue;
        }
        if let Some(rest) = trimmed.strip_prefix("Enabled:") {
            patch.enabled = rest.trim().eq_ignore_ascii_case("true");
            patch.in_description = false;
            section = "";
            compat_sub = "";
            continue;
        }
        if trimmed == "Compatible packages:" {
            flush_option(patch, &mut current_opt);
            patch.in_description = false;
            section = "compat";
            compat_sub = "";
            continue;
        }
        if trimmed == "Options:" {
            patch.in_description = false;
            section = "options";
            compat_sub = "";
            continue;
        }

        if section == "compat" {
            if let Some(rest) = trimmed.strip_prefix("Package name:") {
                let pkg = rest.trim();
                if !pkg.is_empty() {
                    patch.compatible.push((pkg.to_string(), Vec::new()));
                }
                compat_sub = "";
            } else if trimmed == "Compatible versions:" {
                compat_sub = "versions";
            } else if trimmed == "Version codes:" {
                compat_sub = "version_codes";
            } else if compat_sub == "versions"
                && !trimmed.is_empty()
                && (line.starts_with('\t') || line.starts_with("  "))
                && !trimmed.starts_with("INFO:")
                && !trimmed.contains(':')
            {
                if let Some((_, vers)) = patch.compatible.last_mut() {
                    vers.push(trimmed.to_string());
                }
            }
            continue;
        }

        if section == "options" {
            if let Some(rest) = trimmed.strip_prefix("Title:") {
                flush_option(patch, &mut current_opt);
                current_opt = Some(DraftOption {
                    title: rest.trim().to_string(),
                    ..Default::default()
                });
            } else if let Some(opt) = current_opt.as_mut() {
                if let Some(rest) = trimmed.strip_prefix("Required:") {
                    opt.required = rest.trim().eq_ignore_ascii_case("true");
                    opt.in_description = false;
                    opt.in_possible_values = false;
                } else if let Some(rest) = trimmed.strip_prefix("Key:") {
                    opt.key = rest.trim().to_string();
                    opt.in_description = false;
                    opt.in_possible_values = false;
                } else if let Some(rest) = trimmed.strip_prefix("Default:") {
                    opt.default_raw = rest.trim().to_string();
                    opt.in_description = false;
                    opt.in_possible_values = false;
                } else if trimmed == "Possible values:" {
                    opt.in_description = false;
                    opt.in_possible_values = true;
                } else if let Some(rest) = trimmed.strip_prefix("Type:") {
                    opt.opt_type = rest.trim().to_string();
                    opt.in_description = false;
                    opt.in_possible_values = false;
                } else if opt.in_possible_values && !trimmed.is_empty() {
                    // Format: "automatic (Automatic)" or plain "automatic"
                    if let Some((val_part, rest)) = trimmed.split_once(" (") {
                        if let Some(label) = rest.strip_suffix(')') {
                            let v = val_part.trim();
                            let l = label.trim();
                            if !v.is_empty() {
                                opt.values.push((
                                    if l.is_empty() { v.to_string() } else { l.to_string() },
                                    v.to_string(),
                                ));
                                continue;
                            }
                        }
                    }
                    opt.values.push((trimmed.to_string(), trimmed.to_string()));
                } else if opt.in_description && !trimmed.is_empty() {
                    if !opt.description.is_empty() {
                        opt.description.push('\n');
                    }
                    opt.description.push_str(trimmed);
                }
            }
            continue;
        }

        if patch.in_description && !trimmed.is_empty() && !trimmed.starts_with("INFO:") {
            if !patch.description.is_empty() {
                patch.description.push('\n');
            }
            patch.description.push_str(trimmed);
        }
    }

    flush_patch(&mut out, &mut current, &mut current_opt);
    out
}

struct ParsedReseamList {
    patches: Vec<Value>,
    public_key: String,
    version: String,
}

fn parse_reseam_bundle_list(stdout: &[u8]) -> Option<ParsedReseamList> {
    let val: Value = serde_json::from_slice(stdout).ok()?;
    let bundle0 = val
        .get("bundles")
        .and_then(Value::as_array)
        .and_then(|arr| arr.first());
    let raw_patches = val
        .get("patches")
        .and_then(Value::as_array)
        .or_else(|| bundle0.and_then(|b| b.get("patches")).and_then(Value::as_array))?;
    let patches: Vec<Value> = raw_patches
        .iter()
        .filter(|p| p.get("hidden").and_then(Value::as_bool) != Some(true))
        .cloned()
        .collect();
    let public_key = bundle0
        .and_then(|b| b.get("public_key").or_else(|| b.get("publicKey")))
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim()
        .to_string();
    let version = bundle0
        .and_then(|b| b.get("version"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim()
        .to_string();
    Some(ParsedReseamList {
        patches,
        public_key,
        version,
    })
}

struct InspectResult {
    inspected: bool,
    patches: Vec<Value>,
    public_key: String,
    bundle_version: String,
    message: String,
}

async fn inspect_bundle_file(
    state: &AppState,
    workspace: &Path,
    cache: &Path,
    bundle_path: &Path,
    format: &str,
    ensure_runtime: bool,
) -> InspectResult {
    if format == "reseam" {
        let bin = if ensure_runtime {
            match crate::reseam_runner::ensure_reseam_ready(state).await {
                Ok(b) => Some(b),
                Err(err) => {
                    return InspectResult {
                        inspected: false,
                        patches: Vec::new(),
                        public_key: String::new(),
                        bundle_version: String::new(),
                        message: format!("Reseam engine is not ready yet: {}", err),
                    };
                }
            }
        } else {
            crate::reseam_runner::resolve_reseam_binary(state)
        };
        let Some(reseam_bin) = bin else {
            return InspectResult {
                inspected: false,
                patches: Vec::new(),
                public_key: String::new(),
                bundle_version: String::new(),
                message: "Bundle saved. Prepare the Reseam runtime to load patch metadata.".to_string(),
            };
        };
        let mut cmd = crate::reseam_runner::reseam_command(&reseam_bin);
        cmd.arg("bundle").arg("list").arg("--json").arg(bundle_path);
        match tokio::time::timeout(
            Duration::from_secs(25),
            cmd.stdout(Stdio::piped()).stderr(Stdio::piped()).output(),
        )
        .await
        {
            Ok(Ok(out)) if out.status.success() => {
                if let Some(parsed) = parse_reseam_bundle_list(&out.stdout) {
                    return InspectResult {
                        inspected: true,
                        patches: parsed.patches,
                        public_key: parsed.public_key,
                        bundle_version: parsed.version,
                        message: "Local Reseam bundle metadata loaded.".to_string(),
                    };
                }
                InspectResult {
                    inspected: false,
                    patches: Vec::new(),
                    public_key: String::new(),
                    bundle_version: String::new(),
                    message: "Bundle validated, but patch list metadata could not be parsed.".to_string(),
                }
            }
            Ok(Ok(out)) => InspectResult {
                inspected: false,
                patches: Vec::new(),
                public_key: String::new(),
                bundle_version: String::new(),
                message: format!(
                    "Unable to inspect .reseam bundle: {}",
                    String::from_utf8_lossy(&out.stderr).trim()
                ),
            },
            Ok(Err(err)) => InspectResult {
                inspected: false,
                patches: Vec::new(),
                public_key: String::new(),
                bundle_version: String::new(),
                message: format!("Reseam inspect error: {}", err),
            },
            Err(_) => InspectResult {
                inspected: false,
                patches: Vec::new(),
                public_key: String::new(),
                bundle_version: String::new(),
                message: "Reseam inspect timed out.".to_string(),
            },
        }
    } else {
        let cli_jar = cache.join("morphe-cli.jar");
        let (java_bin, cli_ready) = if ensure_runtime {
            if let Err(err) = crate::jre::ensure_jre_installed(state, None, Some(workspace)).await {
                return InspectResult {
                    inspected: false,
                    patches: Vec::new(),
                    public_key: String::new(),
                    bundle_version: String::new(),
                    message: format!("Java runtime unavailable: {}", err),
                };
            }
            let Some(java) = get_java_binary_in(&state.modpath, Some(workspace)) else {
                return InspectResult {
                    inspected: false,
                    patches: Vec::new(),
                    public_key: String::new(),
                    bundle_version: String::new(),
                    message: "Java runtime not found after setup.".to_string(),
                };
            };
            if let Err(err) = crate::dependencies::ensure_cli(state, &java, &cli_jar).await {
                return InspectResult {
                    inspected: false,
                    patches: Vec::new(),
                    public_key: String::new(),
                    bundle_version: String::new(),
                    message: format!("Morphe CLI unavailable: {}", err),
                };
            }
            (java, true)
        } else {
            let java = get_java_binary_in(&state.modpath, Some(workspace));
            let java_ok = match java.as_ref() {
                Some(p) => {
                    crate::dependencies::last_verified("java", p)
                        || (p.exists() && crate::dependencies::probe_java(p).await.is_ok())
                }
                None => false,
            };
            let cli_ok = crate::dependencies::last_verified("cli", &cli_jar)
                || (cli_jar.exists() && crate::dependencies::cli_valid(&cli_jar).await.is_ok());
            match java {
                Some(j) if java_ok && cli_ok => (j, true),
                _ => {
                    return InspectResult {
                        inspected: false,
                        patches: Vec::new(),
                        public_key: String::new(),
                        bundle_version: String::new(),
                        message: "Bundle saved. Tap \"Load patch list\" to prepare Java & Morphe CLI and inspect patches.".to_string(),
                    };
                }
            }
        };
        if !cli_ready {
            return InspectResult {
                inspected: false,
                patches: Vec::new(),
                public_key: String::new(),
                bundle_version: String::new(),
                message: "Morphe CLI not ready.".to_string(),
            };
        }
        let tmp_dir = cache.join("inspect-tmp");
        let _ = tokio::fs::create_dir_all(&tmp_dir).await;
        let mut cmd = crate::dependencies::java_command(&java_bin);
        cmd.arg(format!("-Djava.io.tmpdir={}", tmp_dir.display()))
            .arg("-Xmx384m")
            .arg("-jar")
            .arg(&cli_jar)
            .arg("list-patches")
            .arg("-d")
            .arg("-i")
            .arg("-p")
            .arg("-v")
            .arg("-x")
            .arg("-o")
            .arg("-u")
            .arg(format!("--patches={}", bundle_path.display()))
            .env("TMPDIR", &tmp_dir)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        match tokio::time::timeout(Duration::from_secs(45), cmd.output()).await {
            Ok(Ok(out)) if out.status.success() => {
                let text = format!(
                    "{}\n{}",
                    String::from_utf8_lossy(&out.stdout),
                    String::from_utf8_lossy(&out.stderr)
                );
                let patches = parse_morphe_list_patches(&text);
                if patches.is_empty() {
                    InspectResult {
                        inspected: false,
                        patches: Vec::new(),
                        public_key: String::new(),
                        bundle_version: String::new(),
                        message: "Bundle validated, but no patches were returned by Morphe CLI.".to_string(),
                    }
                } else {
                    InspectResult {
                        inspected: true,
                        patches,
                        public_key: String::new(),
                        bundle_version: String::new(),
                        message: "Local Morphe bundle metadata loaded.".to_string(),
                    }
                }
            }
            Ok(Ok(out)) => InspectResult {
                inspected: false,
                patches: Vec::new(),
                public_key: String::new(),
                bundle_version: String::new(),
                message: format!(
                    "Morphe CLI failed to inspect bundle: {}",
                    String::from_utf8_lossy(&out.stderr).trim()
                ),
            },
            Ok(Err(err)) => InspectResult {
                inspected: false,
                patches: Vec::new(),
                public_key: String::new(),
                bundle_version: String::new(),
                message: format!("Failed to run Morphe CLI: {}", err),
            },
            Err(_) => InspectResult {
                inspected: false,
                patches: Vec::new(),
                public_key: String::new(),
                bundle_version: String::new(),
                message: "Bundle metadata inspection timed out.".to_string(),
            },
        }
    }
}

fn meta_sidecar_path(bundle_path: &Path) -> PathBuf {
    let mut name = bundle_path
        .file_name()
        .map(|n| n.to_os_string())
        .unwrap_or_default();
    name.push(".meta.json");
    bundle_path.with_file_name(name)
}

pub(crate) async fn import_local_bundle(
    State(state): State<AppState>,
    mut multipart: Multipart,
) -> Response {
    let selection = read_storage_selection(&state).await;
    let (workspace, cache) = workspace_cache_dir(selection.as_ref(), &state);
    let bundles_dir = local_bundles_dir(&cache);
    if let Err(err) = tokio::fs::create_dir_all(&bundles_dir).await {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({"error": format!("Failed to prepare local bundle folder: {}", err)})),
        )
            .into_response();
    }

    let mut custom_name = String::new();
    let mut file_name = String::new();
    let mut saved_part: Option<PathBuf> = None;
    let mut detected_ext: Option<&'static str> = None;
    let mut part_guard = PartCleanup(None);

    loop {
        let mut field = match multipart.next_field().await {
            Ok(Some(f)) => f,
            Ok(None) => break,
            Err(err) => {
                return (
                    StatusCode::BAD_REQUEST,
                    Json(json!({"error": format!("Invalid or oversized bundle upload: {}", err)})),
                )
                    .into_response();
            }
        };
        let field_name = field.name().unwrap_or_default().to_string();
        if field_name == "name" {
            custom_name = field.text().await.unwrap_or_default().trim().to_string();
            continue;
        }
        if field_name != "file" {
            continue;
        }
        let orig_name = field.file_name().unwrap_or_default().trim().to_string();
        let Some(ext) = detect_bundle_ext(&orig_name) else {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({
                    "error": "Unsupported bundle file. Pick a .mpp or .reseam patch bundle."
                })),
            )
                .into_response();
        };
        file_name = orig_name
            .rsplit(['/', '\\'])
            .next()
            .unwrap_or("patches.mpp")
            .to_string();
        detected_ext = Some(ext);
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis();
        let stem = sanitize_bundle_stem(&file_name);
        let part = bundles_dir.join(format!("{stem}-{stamp}.{ext}.part"));
        part_guard.0 = Some(part.clone());
        let mut out = match tokio::fs::File::create(&part).await {
            Ok(f) => f,
            Err(err) => {
                return (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(json!({"error": format!("Failed to save temporary bundle: {}", err)})),
                )
                    .into_response();
            }
        };
        loop {
            match field.chunk().await {
                Ok(Some(chunk)) => {
                    if let Err(err) = out.write_all(&chunk).await {
                        return (
                            StatusCode::INTERNAL_SERVER_ERROR,
                            Json(json!({"error": format!("Failed to write bundle file: {}", err)})),
                        )
                            .into_response();
                    }
                }
                Ok(None) => break,
                Err(err) => {
                    return (
                        StatusCode::BAD_REQUEST,
                        Json(json!({"error": format!("Bundle upload interrupted: {}", err)})),
                    )
                        .into_response();
                }
            }
        }
        if let Err(err) = out.flush().await {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({"error": format!("Failed to finalize bundle file: {}", err)})),
            )
                .into_response();
        }
        saved_part = Some(part);
    }

    let (Some(part_path), Some(ext)) = (saved_part, detected_ext) else {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({"error": "No .mpp or .reseam file found in upload."})),
        )
            .into_response();
    };

    let valid = if ext == "reseam" {
        let bin = crate::reseam_runner::resolve_reseam_binary(&state);
        crate::reseam_runner::validate_reseam_bundle(bin.as_deref(), &part_path, None).await
    } else {
        validate_downloaded_patch_bundle(&part_path).await
    };
    if let Err(reason) = valid {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({"error": format!("Invalid patch bundle: {}", reason)})),
        )
            .into_response();
    }

    let sha256 = match sha256_file(&part_path).await {
        Ok(h) => h,
        Err(err) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({"error": format!("Failed to hash bundle: {}", err)})),
            )
                .into_response();
        }
    };
    let size = tokio::fs::metadata(&part_path)
        .await
        .map(|m| m.len())
        .unwrap_or(0);
    let short_hash = &sha256[..sha256.len().min(12)];
    let stem = sanitize_bundle_stem(&file_name);
    let bundle_id = format!("{stem}-{short_hash}");
    let final_file = format!("{bundle_id}.{ext}");
    let final_path = bundles_dir.join(&final_file);
    #[cfg(windows)]
    if final_path.exists() {
        let _ = tokio::fs::remove_file(&final_path).await;
    }
    if let Err(err) = tokio::fs::rename(&part_path, &final_path).await {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({"error": format!("Failed to save local bundle: {}", err)})),
        )
            .into_response();
    }
    part_guard.0 = None;
    crate::reseam_runner::ensure_world_readable_file(&final_path);

    let display_name = if custom_name.is_empty() {
        file_name
            .strip_suffix(".mpp")
            .or_else(|| file_name.strip_suffix(".MPP"))
            .or_else(|| file_name.strip_suffix(".reseam"))
            .or_else(|| file_name.strip_suffix(".RESEAM"))
            .unwrap_or(&file_name)
            .to_string()
    } else {
        custom_name.chars().take(48).collect()
    };
    let format = if ext == "reseam" { "reseam" } else { "morphe" };
    let bundle_url = format!("{LOCAL_BUNDLE_SCHEME}{final_file}");
    let inspect =
        inspect_bundle_file(&state, &workspace, &cache, &final_path, format, false).await;

    let meta = json!({
        "id": bundle_id,
        "bundleUrl": bundle_url,
        "format": format,
        "name": display_name,
        "fileName": file_name,
        "size": size,
        "sha256": sha256,
        "publicKey": inspect.public_key,
        "bundleVersion": inspect.bundle_version,
        "inspected": inspect.inspected,
        "patches": inspect.patches,
    });
    let _ = tokio::fs::write(
        meta_sidecar_path(&final_path),
        serde_json::to_vec_pretty(&meta).unwrap_or_default(),
    )
    .await;

    (
        StatusCode::OK,
        Json(json!({
            "status": "imported",
            "id": bundle_id,
            "bundleUrl": bundle_url,
            "format": format,
            "name": display_name,
            "fileName": file_name,
            "size": size,
            "sha256": sha256,
            "publicKey": inspect.public_key,
            "bundleVersion": inspect.bundle_version,
            "inspected": inspect.inspected,
            "patchCount": inspect.patches.len(),
            "patches": inspect.patches,
            "message": inspect.message,
        })),
    )
        .into_response()
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct InspectLocalBundleRequest {
    bundle_url: String,
    #[serde(default)]
    ensure_runtime: bool,
    #[serde(default)]
    force: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DeleteLocalBundleRequest {
    bundle_url: String,
}

pub(crate) async fn inspect_local_bundle(
    State(state): State<AppState>,
    Json(req): Json<InspectLocalBundleRequest>,
) -> Response {
    if parse_local_bundle_id(&req.bundle_url).is_none() {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({"error": "Invalid local bundle reference."})),
        )
            .into_response();
    }
    let selection = read_storage_selection(&state).await;
    let (workspace, cache) = workspace_cache_dir(selection.as_ref(), &state);
    let path = match local_bundle_path(&cache, &req.bundle_url) {
        Ok(p) => p,
        Err(err) => return (StatusCode::BAD_REQUEST, Json(json!({"error": err}))).into_response(),
    };
    if !path.is_file() {
        return (
            StatusCode::NOT_FOUND,
            Json(json!({"error": "Local bundle file is missing. Pick the file again."})),
        )
            .into_response();
    }
    let format = if req.bundle_url.to_ascii_lowercase().ends_with(".reseam") {
        "reseam"
    } else {
        "morphe"
    };
    let sidecar = meta_sidecar_path(&path);
    if !req.force && !req.ensure_runtime {
        if let Ok(raw) = tokio::fs::read(&sidecar).await {
            if let Ok(meta) = serde_json::from_slice::<Value>(&raw) {
                let inspected = meta.get("inspected").and_then(Value::as_bool) == Some(true);
                if let Some(patches) = meta.get("patches").and_then(Value::as_array) {
                    if inspected && !patches.is_empty() {
                        let filtered: Vec<Value> = patches
                            .iter()
                            .filter(|p| p.get("hidden").and_then(Value::as_bool) != Some(true))
                            .cloned()
                            .collect();
                        return (
                            StatusCode::OK,
                            Json(json!({
                                "status": "ready",
                                "bundleUrl": req.bundle_url,
                                "format": format,
                                "publicKey": meta.get("publicKey").and_then(Value::as_str).unwrap_or(""),
                                "bundleVersion": meta.get("bundleVersion").and_then(Value::as_str).unwrap_or(""),
                                "inspected": true,
                                "patchCount": filtered.len(),
                                "patches": filtered,
                                "message": "Loaded cached local bundle metadata.",
                            })),
                        )
                            .into_response();
                    }
                }
            }
        }
    }

    let inspect = inspect_bundle_file(
        &state,
        &workspace,
        &cache,
        &path,
        format,
        req.ensure_runtime,
    )
    .await;

    if inspect.inspected {
        let mut meta = tokio::fs::read(&sidecar)
            .await
            .ok()
            .and_then(|raw| serde_json::from_slice::<Value>(&raw).ok())
            .filter(|v| v.is_object())
            .unwrap_or_else(|| json!({
                "bundleUrl": req.bundle_url,
                "format": format,
            }));
        if let Some(obj) = meta.as_object_mut() {
            obj.insert("inspected".into(), json!(true));
            obj.insert("publicKey".into(), json!(inspect.public_key));
            obj.insert("bundleVersion".into(), json!(inspect.bundle_version));
            obj.insert("patches".into(), Value::Array(inspect.patches.clone()));
        }
        let _ = tokio::fs::write(&sidecar, serde_json::to_vec_pretty(&meta).unwrap_or_default()).await;
    }

    (
        StatusCode::OK,
        Json(json!({
            "status": if inspect.inspected { "ready" } else { "runtime_missing" },
            "bundleUrl": req.bundle_url,
            "format": format,
            "publicKey": inspect.public_key,
            "bundleVersion": inspect.bundle_version,
            "inspected": inspect.inspected,
            "patchCount": inspect.patches.len(),
            "patches": inspect.patches,
            "message": inspect.message,
        })),
    )
        .into_response()
}

pub(crate) async fn delete_local_bundle(
    State(state): State<AppState>,
    Json(req): Json<DeleteLocalBundleRequest>,
) -> Response {
    if parse_local_bundle_id(&req.bundle_url).is_none() {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({"error": "Invalid local bundle reference."})),
        )
            .into_response();
    }
    let selection = read_storage_selection(&state).await;
    let (_workspace, cache) = workspace_cache_dir(selection.as_ref(), &state);
    let path = match local_bundle_path(&cache, &req.bundle_url) {
        Ok(p) => p,
        Err(err) => return (StatusCode::BAD_REQUEST, Json(json!({"error": err}))).into_response(),
    };
    let sidecar = meta_sidecar_path(&path);
    let mut removed = false;
    if path.is_file() {
        match tokio::fs::remove_file(&path).await {
            Ok(()) => removed = true,
            Err(err) => {
                return (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(json!({"error": format!("Failed to delete local bundle: {}", err)})),
                )
                    .into_response();
            }
        }
    }
    if sidecar.is_file() {
        let _ = tokio::fs::remove_file(&sidecar).await;
    }
    (
        StatusCode::OK,
        Json(json!({
            "status": "deleted",
            "removed": removed,
            "bundleUrl": req.bundle_url,
        })),
    )
        .into_response()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::patcher_io::validate_patch_bundle_url;

    #[test]
    fn local_bundle_id_rejects_traversal_and_bad_ext() {
        assert_eq!(
            parse_local_bundle_id("rvx-local://patches-3-14-0-255180998631.mpp").as_deref(),
            Some("patches-3-14-0-255180998631.mpp")
        );
        assert_eq!(
            parse_local_bundle_id("rvx-local://anddea-v5-abcdef123456.reseam").as_deref(),
            Some("anddea-v5-abcdef123456.reseam")
        );
        assert!(parse_local_bundle_id("rvx-local://../evil.mpp").is_none());
        assert!(parse_local_bundle_id("rvx-local://sub/evil.mpp").is_none());
        assert!(parse_local_bundle_id("rvx-local://short.mpp").is_none());
        assert!(parse_local_bundle_id("rvx-local://valid-name-123456.apk").is_none());
        assert!(validate_patch_bundle_url("rvx-local://patches-3-14-0-255180998631.mpp").is_ok());
        assert!(validate_patch_bundle_url("rvx-local://../escape-123456.mpp").is_err());
        assert!(validate_patch_bundle_url("file:///sdcard/Download/a.mpp").is_err());
    }

    #[test]
    fn parses_morphe_list_patches_with_packages_and_options() {
        let sample = "\
INFO: Morphe data root: /tmp/morphe
INFO: Index: 78
Name: NewX: Clone
Description: Changes the package name.
Enabled: false
Compatible packages:
\tPackage name: com.twitter.android
\tCompatible versions:
\t\t12.54.3-prod.01
\t\t12.53.0-prod.01
Options:
\tTitle: packageName
\tDescription: A new package name.
\tRequired: true
\tKey: packageName
\tDefault: com.twitter.android.piko
\tType: String

\tTitle: appName
\tDescription: Label.
\tRequired: false
\tKey: appName
\tDefault: X Piko
\tType: String

Index: 128
Name: Disable Play Store updates
Description: Prevents updates.
Enabled: true
";
        let parsed = parse_morphe_list_patches(sample);
        assert_eq!(parsed.len(), 2);
        assert_eq!(parsed[0]["name"], "NewX: Clone");
        assert_eq!(parsed[0]["use"], false);
        assert_eq!(parsed[0]["excluded"], true);
        assert_eq!(parsed[0]["compatiblePackages"][0]["packageName"], "com.twitter.android");
        assert_eq!(parsed[0]["compatiblePackages"][0]["versions"][0], "12.54.3-prod.01");
        assert_eq!(parsed[0]["options"].as_array().unwrap().len(), 2);
        assert_eq!(parsed[0]["options"][0]["key"], "packageName");
        assert_eq!(parsed[0]["options"][0]["default"], "com.twitter.android.piko");
        assert_eq!(parsed[1]["name"], "Disable Play Store updates");
        assert_eq!(parsed[1]["use"], true);
        assert!(parsed[1]["compatiblePackages"].is_null());
    }

    #[test]
    fn parses_real_morphe_v28_info_prefix_possible_values_multiline_desc_and_version_codes() {
        let sample = "\
INFO: Morphe data root: /storage/emulated/0/Rvext/Workspace/cache/morphe-data (JAR-adjacent)
INFO: Name: Disable ads
Enabled: true
Compatible packages:
\tPackage name: com.instagram.android
\tCompatible versions:
\t\t458.0.0.58.163
\tVersion codes:
\t\t458.0.0.58.163: ARM64_V8A=386421780
\t\tlegacy-no-colon-code

Name: Change app icon
Enabled: true
Options:
\tTitle: appIcon
\tDescription: First line.
\tSecond line.
\tRequired: false
\tKey: appIcon
\tDefault: automatic
\tPossible values:
\t\tautomatic (Automatic)
\t\tflame (Fire)
\t\tcustom_only
\tType: File
Compatible packages:
\tPackage name: com.instagram.android
\tCompatible versions:
\t\t458.0.0.58.163
";
        let parsed = parse_morphe_list_patches(sample);
        assert_eq!(parsed.len(), 2);
        assert_eq!(parsed[0]["name"], "Disable ads");
        assert_eq!(parsed[0]["use"], true);
        assert_eq!(
            parsed[0]["compatiblePackages"][0]["versions"],
            json!(["458.0.0.58.163"])
        );
        assert_eq!(parsed[1]["name"], "Change app icon");
        assert_eq!(parsed[1]["options"][0]["description"], "First line.\nSecond line.");
        assert_eq!(parsed[1]["options"][0]["values"]["Automatic"], "automatic");
        assert_eq!(parsed[1]["options"][0]["values"]["Fire"], "flame");
        assert_eq!(parsed[1]["options"][0]["values"]["custom_only"], "custom_only");
        assert_eq!(
            parsed[1]["compatiblePackages"][0]["versions"],
            json!(["458.0.0.58.163"])
        );
    }

    #[test]
    fn parses_real_reseam_top_level_patches_and_filters_hidden() {
        let sample = br#"{
          "apk": null,
          "bundles": [
            {
              "file_name": "patches.reseam",
              "name": "rvx-patches",
              "public_key": "db2e5a51daef4effaae1e8bf487aa7483e56f706f2428f123174f0dea663241e",
              "version": "5.0.0",
              "problem": null
            }
          ],
          "patches": [
            {
              "bundle": "rvx-patches",
              "id": "app.morphe.patches.youtube.ads.hideAds",
              "name": "Hide ads",
              "hidden": false,
              "enabled_by_default": true
            },
            {
              "bundle": "rvx-patches",
              "id": "app.morphe.patches.internal.helper",
              "name": "Hidden helper",
              "hidden": true,
              "enabled_by_default": true
            }
          ]
        }"#;
        let parsed = parse_reseam_bundle_list(sample).expect("parse real reseam json");
        assert_eq!(parsed.public_key, "db2e5a51daef4effaae1e8bf487aa7483e56f706f2428f123174f0dea663241e");
        assert_eq!(parsed.version, "5.0.0");
        assert_eq!(parsed.patches.len(), 1);
        assert_eq!(parsed.patches[0]["name"], "Hide ads");
    }

    #[test]
    #[ignore = "requires RVX_MORPHE_LIST_FILE"]
    fn parses_real_morphe_cli_list_output() {
        let path = std::env::var("RVX_MORPHE_LIST_FILE").unwrap();
        let bytes = std::fs::read(&path).unwrap();
        let text = if bytes.starts_with(&[0xff, 0xfe]) {
            let words: Vec<u16> = bytes[2..]
                .chunks_exact(2)
                .map(|b| u16::from_le_bytes([b[0], b[1]]))
                .collect();
            String::from_utf16(&words).unwrap()
        } else {
            String::from_utf8(bytes).unwrap()
        };
        let parsed = parse_morphe_list_patches(&text);
        println!("PARSED_COUNT={}", parsed.len());
        assert_eq!(parsed.len(), 129);
        assert_eq!(parsed[0]["name"], "Disable ads");
        let icon_patch = parsed.iter().find(|p| p["name"] == "Change app icon").unwrap();
        let app_icon = icon_patch["options"].as_array().unwrap().iter().find(|o| o["key"] == "appIcon").unwrap();
        println!("APP_ICON_OPT={}", app_icon);
        assert!(app_icon["values"].as_object().unwrap().len() >= 16);
        assert_eq!(app_icon["values"]["Fire"], "flame");
        assert!(app_icon["description"].as_str().unwrap().contains('\n'));
    }
}
