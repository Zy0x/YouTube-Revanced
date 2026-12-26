use crate::state::AppState;
use std::collections::HashMap;
use std::path::Path;
use std::process::Stdio;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;
use tokio::process::Command;

type Fingerprint = Vec<Option<(u64, std::time::SystemTime)>>;
type Verified = HashMap<String, (Fingerprint, bool)>;
static VERIFIED: OnceLock<Mutex<Verified>> = OnceLock::new();
fn fingerprint(kind: &str, path: &Path) -> Fingerprint {
    let mut paths = vec![path.to_path_buf()];
    if kind == "java" {
        if let Some(home) = path.parent().and_then(Path::parent) {
            paths.push(home.join("lib/server/libjvm.so"));
        }
    }
    paths
        .iter()
        .map(|path| {
            std::fs::metadata(path)
                .ok()
                .and_then(|m| Some((m.len(), m.modified().ok()?)))
        })
        .collect()
}
pub(crate) fn remember(kind: &str, path: &Path, valid: bool) {
    if let Ok(mut cache) = VERIFIED.get_or_init(|| Mutex::new(HashMap::new())).lock() {
        if cache.len() > 128 {
            cache.clear();
        }
        cache.insert(
            format!("{}:{}", kind, path.display()),
            (fingerprint(kind, path), valid),
        );
    }
}
pub fn last_verified(kind: &str, path: &Path) -> bool {
    VERIFIED
        .get_or_init(|| Mutex::new(HashMap::new()))
        .lock()
        .ok()
        .and_then(|cache| cache.get(&format!("{}:{}", kind, path.display())).cloned())
        .is_some_and(|(before, valid)| valid && before == fingerprint(kind, path))
}

pub const CLI_SHA256: &str = "7d6a28a58bd772f80646f6c4aa3bf5fae7836ded0702705750a5bd5d6144b583";
pub const JRE_SHA256: &str = "e9e711abfc5008e2eee316e8f1002cf2eb4d3aa40be348befb28e36405b2efd2";

pub fn error(dependency: &str, code: &str, message: impl AsRef<str>) -> String {
    format!(
        "DEPENDENCY_ERROR|{}",
        serde_json::json!({ "dependency": dependency, "code": code, "message": message.as_ref(), "retryable": true })
    )
}

pub fn apk_unavailable_error(message: impl AsRef<str>, manual_download_url: &str) -> String {
    format!(
        "DEPENDENCY_ERROR|{}",
        serde_json::json!({
            "dependency": "apk",
            "code": "apk_unavailable",
            "message": message.as_ref(),
            "manualDownloadUrl": manual_download_url,
            "retryable": true
        })
    )
}

pub fn status(state: &AppState, dependency: &str, phase: &str, message: &str) {
    state.log(format!(
        "DEPENDENCY_STATUS|{}|{}|{}",
        dependency,
        phase,
        message.replace('|', " ")
    ));
}

#[cfg(target_os = "android")]
fn resolve_android_bind_alias(path: &Path) -> std::path::PathBuf {
    use std::os::unix::fs::MetadataExt;
    path.strip_prefix("/data/user/0")
        .ok()
        .map(|suffix| Path::new("/data/data").join(suffix))
        .filter(|alias| {
            std::fs::metadata(path)
                .ok()
                .zip(std::fs::metadata(alias).ok())
                .is_some_and(|(left, right)| {
                    left.dev() == right.dev() && left.ino() == right.ino()
                })
        })
        .unwrap_or_else(|| path.to_path_buf())
}

#[cfg(target_os = "android")]
pub fn try_run_android_java_from_env() -> Option<i32> {
    use std::ffi::{c_char, c_int, c_void, CString};
    use std::os::unix::ffi::OsStrExt;

    let java_bin_os = std::env::var_os("RVX_JAVA_EXEC")?;
    let java_bin = Path::new(&java_bin_os);
    let home = java_bin.parent().and_then(Path::parent)?;
    let libjli = home.join("lib/libjli.so");
    let libjli_c = CString::new(libjli.as_os_str().as_bytes()).ok()?;

    extern "C" {
        fn dlopen(filename: *const c_char, flags: c_int) -> *mut c_void;
        fn dlsym(handle: *mut c_void, symbol: *const c_char) -> *mut c_void;
        fn dlerror() -> *const c_char;
    }

    type JliLaunchFn = unsafe extern "C" fn(
        argc: c_int,
        argv: *mut *mut c_char,
        jargc: c_int,
        jargv: *const *const c_char,
        appclassc: c_int,
        appclassv: *const *const c_char,
        fullversion: *const c_char,
        dotversion: *const c_char,
        pname: *const c_char,
        lname: *const c_char,
        javaargs: u8,
        cpwildcard: u8,
        javaw: u8,
        ergo_class: c_int,
    ) -> c_int;

    const RTLD_NOW: c_int = 2;
    const RTLD_GLOBAL: c_int = 0x100;

    unsafe {
        let handle = dlopen(libjli_c.as_ptr(), RTLD_NOW | RTLD_GLOBAL);
        if handle.is_null() {
            let err = dlerror();
            let msg = if err.is_null() {
                "unknown dlopen error".to_string()
            } else {
                std::ffi::CStr::from_ptr(err).to_string_lossy().into_owned()
            };
            eprintln!("Failed to load {}: {}", libjli.display(), msg);
            return Some(1);
        }
        let sym = dlsym(handle, c"JLI_Launch".as_ptr());
        if sym.is_null() {
            eprintln!("JLI_Launch symbol missing in {}", libjli.display());
            return Some(1);
        }
        let jli_launch: JliLaunchFn = std::mem::transmute(sym);

        let mut c_args: Vec<CString> = Vec::new();
        let argv0 = CString::new(java_bin.as_os_str().as_bytes()).unwrap_or_default();
        c_args.push(argv0);
        for arg in std::env::args_os().skip(1) {
            if let Ok(c) = CString::new(arg.as_bytes()) {
                c_args.push(c);
            }
        }
        let mut ptrs: Vec<*mut c_char> = c_args.iter().map(|s| s.as_ptr() as *mut c_char).collect();
        ptrs.push(std::ptr::null_mut());
        let argc = c_args.len() as c_int;

        let rc = jli_launch(
            argc,
            ptrs.as_mut_ptr(),
            0,
            std::ptr::null(),
            0,
            std::ptr::null(),
            c"21".as_ptr(),
            c"21".as_ptr(),
            c"java".as_ptr(),
            c"openjdk".as_ptr(),
            0,
            1,
            0,
            0,
        );
        Some(rc)
    }
}

#[cfg(not(target_os = "android"))]
pub fn try_run_android_java_from_env() -> Option<i32> {
    None
}

/// Build an executable `Command` that resolves `/data/data` bind aliases and
/// invokes `/system/bin/linker64` on non-root Android when running under `/data`.
pub fn android_exec_command(binary: &Path) -> Command {
    #[cfg(target_os = "android")]
    let alias_path = resolve_android_bind_alias(binary);
    #[cfg(target_os = "android")]
    let binary = alias_path.as_path();
    #[cfg(target_os = "android")]
    let mut command = if !crate::utils::is_root_available() && binary.starts_with("/data") {
        let mut command = Command::new(if cfg!(target_pointer_width = "64") {
            "/system/bin/linker64"
        } else {
            "/system/bin/linker"
        });
        command.arg(binary);
        command
    } else {
        Command::new(binary)
    };
    #[cfg(not(target_os = "android"))]
    let mut command = Command::new(binary);
    command.kill_on_drop(true);
    command
}

/// Use the same environment and launcher for probes and the actual patch process.
pub fn java_command(java: &Path) -> Command {
    #[cfg(target_os = "android")]
    let mut command = {
        let resolved_java = resolve_android_bind_alias(java);
        if !crate::utils::is_root_available() && resolved_java.starts_with("/data") {
            if let Ok(self_exe) = std::env::current_exe() {
                if self_exe.is_file() {
                    let mut cmd = Command::new(self_exe);
                    cmd.env("RVX_JAVA_EXEC", &resolved_java);
                    cmd.kill_on_drop(true);
                    cmd
                } else {
                    android_exec_command(java)
                }
            } else {
                android_exec_command(java)
            }
        } else {
            android_exec_command(java)
        }
    };
    #[cfg(not(target_os = "android"))]
    let mut command = android_exec_command(java);

    if let Some(home) = java.parent().and_then(Path::parent) {
        #[cfg(target_os = "android")]
        let alias_home = resolve_android_bind_alias(home);
        #[cfg(not(target_os = "android"))]
        let alias_home = home.to_path_buf();

        command.env("JAVA_HOME", &alias_home);
        #[cfg(unix)]
        {
            let mut libraries = vec![
                alias_home.join("lib/server"),
                alias_home.join("lib"),
            ];
            if alias_home != home {
                libraries.push(home.join("lib/server"));
                libraries.push(home.join("lib"));
            }
            if let Some(native) = std::env::var_os("RVX_NATIVE_LIBDIR") {
                libraries.push(native.into());
            }
            if let Some(existing) = std::env::var_os("LD_LIBRARY_PATH") {
                libraries.extend(std::env::split_paths(&existing));
            }
            if let Ok(paths) = std::env::join_paths(libraries) {
                command.env("LD_LIBRARY_PATH", paths);
            }
        }
    }
    command
}

pub fn java_major(text: &str) -> Option<u32> {
    let version = text
        .lines()
        .filter_map(|line| line.split_once("version \"").map(|(_, value)| value))
        .next()?
        .split('"')
        .next()?;
    let mut parts = version.split(['.', '-', '+']);
    let major = parts.next()?.parse().ok()?;
    if major == 1 {
        parts.next()?.parse().ok()
    } else {
        Some(major)
    }
}

pub async fn probe_java(java: &Path) -> Result<(), String> {
    let result = probe_java_uncached(java).await;
    remember("java", java, result.is_ok());
    result
}

async fn probe_java_uncached(java: &Path) -> Result<(), String> {
    let mut command = java_command(java);
    let launch = format!("{:?}", command);
    let output = tokio::time::timeout(
        Duration::from_secs(12),
        command
            .arg("-version")
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .output(),
    )
    .await
    .map_err(|_| "Java check timed out (12s)".to_string())?
    .map_err(|e| format!("Failed to run Java: {}", e))?;
    let text = format!(
        "{}\n{}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    );
    if !output.status.success() {
        return Err(format!(
            "Java failed to run: {}\nLauncher: {}",
            text.chars().take(2600).collect::<String>(),
            launch
        ));
    }
    match java_major(&text) {
        Some(major) if major >= 21 => Ok(()),
        Some(major) => Err(format!(
            "Java {} detected; Morphe requires Java 21 or newer",
            major
        )),
        None => Err("Java version could not be verified".into()),
    }
}

pub fn validate_zip(path: &Path, required: Option<&str>) -> Result<(), String> {
    let file = std::fs::File::open(path).map_err(|e| e.to_string())?;
    let mut zip =
        zip::ZipArchive::new(file).map_err(|e| format!("Archive is corrupted or incomplete: {}", e))?;
    if zip.is_empty() {
        return Err("Archive is empty".into());
    }
    if let Some(name) = required {
        zip.by_name(name)
            .map_err(|_| format!("Archive is missing {}", name))?;
    }
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(|e| e.to_string())?;
        if !entry.is_dir() {
            std::io::copy(&mut entry, &mut std::io::sink())
                .map_err(|e| format!("Invalid archive contents or CRC: {}", e))?;
        }
    }
    Ok(())
}

pub async fn cli_valid(path: &Path) -> Result<(), String> {
    let result = async {
        crate::patcher::verify_file_sha256(path, Some(CLI_SHA256)).await?;
        let owned = path.to_path_buf();
        tokio::task::spawn_blocking(move || validate_zip(&owned, Some("META-INF/MANIFEST.MF")))
            .await
            .map_err(|e| format!("CLI archive check failed: {}", e))?
    }
    .await;
    remember("cli", path, result.is_ok());
    result
}

pub async fn ensure_cli(state: &AppState, java: &Path, jar: &Path) -> Result<(), String> {
    status(
        state,
        "cli",
        "checking",
        "Verifying Morphe engine SHA-256 and archive",
    );
    for attempt in 0..2 {
        if cli_valid(jar).await.is_err() {
            status(
                state,
                "cli",
                if attempt == 0 {
                    "downloading"
                } else {
                    "retrying"
                },
                "Engine missing or corrupted; re-downloading verified build",
            );
            crate::patcher::download_file(
                &state.client,
                crate::patcher::MORPHE_CLI_URL,
                jar,
                state,
                "cli",
            )
            .await?;
        }
        if let Err(error) = cli_valid(jar).await {
            if attempt == 1 {
                return Err(error);
            }
            let _ = tokio::fs::remove_file(jar).await;
            continue;
        }
        let output = tokio::time::timeout(
            Duration::from_secs(30),
            java_command(java)
                .args(["-jar", &jar.to_string_lossy(), "--version"])
                .stdout(Stdio::piped())
                .stderr(Stdio::piped())
                .output(),
        )
        .await
        .map_err(|_| "Morphe engine check timed out".to_string())?
        .map_err(|e| format!("Failed to run Morphe engine: {}", e))?;
        if !output.status.success() {
            return Err(format!(
                "Morphe dry run failed: {}",
                String::from_utf8_lossy(&output.stderr)
                    .chars()
                    .take(1600)
                    .collect::<String>()
            ));
        }
        status(
            state,
            "cli",
            "ready",
            "Morphe engine verified and ready",
        );
        return Ok(());
    }
    Err("Morphe engine is not ready".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn java_versions_are_checked_instead_of_binary_presence() {
        assert_eq!(
            java_major("openjdk version \"21.0.7\" 2025-04-15"),
            Some(21)
        );
        assert_eq!(java_major("openjdk version \"17.0.12\""), Some(17));
        assert_eq!(java_major("java version \"1.8.0_121\""), Some(8));
        assert_eq!(java_major("Permission denied"), None);
        assert_eq!(
            java_major("launcher version 99\nopenjdk version \"21.0.12\""),
            Some(21)
        );
    }
    #[test]
    fn rejects_html_and_truncated_jar_as_cache() {
        let path = std::env::temp_dir().join(format!("rvx-jar-test-{}.jar", std::process::id()));
        std::fs::write(&path, b"<html>download error</html>").unwrap();
        assert!(validate_zip(&path, Some("META-INF/MANIFEST.MF")).is_err());
        std::fs::remove_file(path).unwrap();
    }
}
