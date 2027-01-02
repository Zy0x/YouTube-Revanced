use axum::{routing::get, Router};
use clap::{Parser, Subcommand};
use std::io::Write;
use std::net::SocketAddr;
use std::path::PathBuf;
use tower_http::compression::CompressionLayer;
use tower_http::cors::{AllowOrigin, CorsLayer};
use tower_http::trace::TraceLayer;
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

mod api;
mod apk;
mod apkmirror;
mod axml_compat;
mod cli;
mod dependencies;
mod embedded;
mod jre;
mod module_maker;
mod patcher;
mod patcher_io;
mod reseam_runner;
mod root_install;
mod state;
mod utils;

use embedded::static_handler;
use state::AppState;

#[derive(Parser, Debug)]
#[command(
    name = "rvx-daemon",
    version = env!("CARGO_PKG_VERSION"),
    about = "YouTube RVX High-Performance Native Core & On-Device Daemon"
)]
struct CliArgs {
    #[command(subcommand)]
    command: Option<Commands>,

    /// IP address to bind to for server mode. Default: 127.0.0.1
    #[arg(short, long, default_value = "127.0.0.1")]
    bind: String,

    /// Port to listen on for server mode. Default: 8088
    #[arg(short, long, default_value_t = 8088)]
    port: u16,

    /// Root path of the Magisk/KernelSU/APatch module
    #[arg(short, long)]
    modpath: Option<PathBuf>,
}

#[derive(Subcommand, Debug)]
enum Commands {
    /// Run WebUI HTTP & SSE API server (default)
    Server {
        #[arg(short, long, default_value = "127.0.0.1")]
        bind: String,
        #[arg(short, long, default_value_t = 8088)]
        port: u16,
    },
    /// Run boot service (replaces service.sh in native Rust)
    Service {
        #[arg(short, long)]
        modpath: Option<PathBuf>,
    },
    /// Run manager action button (replaces action.sh in native Rust)
    Action {
        #[arg(short, long)]
        modpath: Option<PathBuf>,
    },
    /// Run module installer (replaces customize.sh in native Rust)
    Install {
        #[arg(short, long)]
        modpath: Option<PathBuf>,
        #[arg(long)]
        bootmode: Option<String>,
    },
    /// Run module uninstaller (replaces uninstall.sh in native Rust)
    Uninstall {
        #[arg(short, long)]
        modpath: Option<PathBuf>,
    },
    /// High-speed native ZIP module packager
    Pack {
        #[arg(short, long)]
        modpath: Option<PathBuf>,
        #[arg(short, long)]
        output: Option<PathBuf>,
    },
}

fn main() -> anyhow::Result<()> {
    if let Some(code) = crate::dependencies::try_run_android_java_from_env() {
        std::process::exit(code);
    }

    tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()?
        .block_on(async_main())
}

async fn async_main() -> anyhow::Result<()> {
    tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "rvx_daemon=info,tower_http=info".into()),
        )
        .with(tracing_subscriber::fmt::layer())
        .init();

    let args = CliArgs::parse();

    let modpath = args.modpath.clone().unwrap_or_else(|| {
        let default_android = PathBuf::from("/data/adb/modules/YouTube-RVX");
        if default_android.exists() {
            default_android
        } else {
            std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."))
        }
    });

    std::env::set_var("MODPATH", &modpath);

    match args.command {
        Some(Commands::Service { modpath: m }) => {
            cli::run_service(m.unwrap_or(modpath)).await?;
        }
        Some(Commands::Action { modpath: m }) => {
            cli::run_action(m.unwrap_or(modpath)).await?;
        }
        Some(Commands::Install {
            modpath: m,
            bootmode,
        }) => {
            cli::run_install(m.unwrap_or(modpath), bootmode).await?;
        }
        Some(Commands::Uninstall { modpath: m }) => {
            cli::run_uninstall(m.unwrap_or(modpath)).await?;
        }
        Some(Commands::Pack { modpath: m, output }) => {
            cli::run_pack(m.unwrap_or(modpath), output).await?;
        }
        Some(Commands::Server { bind, port }) => {
            run_server(&bind, port, modpath).await?;
        }
        None => {
            run_server(&args.bind, args.port, modpath).await?;
        }
    }

    Ok(())
}

async fn run_server(bind_addr_str: &str, port: u16, modpath: PathBuf) -> anyhow::Result<()> {
    let bind_addr = match bind_addr_str {
        "127.0.0.1" | "localhost" => bind_addr_str.to_string(),
        "0.0.0.0" => {
            tracing::warn!("⚠️  Binding to 0.0.0.0 — LAN access enabled.");
            bind_addr_str.to_string()
        }
        other => {
            tracing::warn!(
                "Unknown bind address '{}'. Falling back to '127.0.0.1'.",
                other
            );
            "127.0.0.1".to_string()
        }
    };

    tracing::info!(
        "Starting YouTube RVX Native Core & WebUI Daemon v{}",
        env!("CARGO_PKG_VERSION")
    );
    tracing::info!("Module Path: {}", modpath.display());

    let token_file = modpath.join(".daemon_token");
    let token = load_or_create_token(&token_file)?;

    let state = AppState::new(modpath.clone(), token);
    tracing::info!("Local WebUI uses an automatic same-origin device session.");
    let cors = CorsLayer::new()
        .allow_origin(AllowOrigin::predicate(
            move |origin: &axum::http::HeaderValue, _| {
                let value = origin.to_str().unwrap_or_default();
                let local = reqwest::Url::parse(value)
                    .ok()
                    .and_then(|url| {
                        url.host_str().map(|host| {
                            host.eq_ignore_ascii_case("localhost")
                                || host == "127.0.0.1"
                                || host == "::1"
                        })
                    })
                    .unwrap_or(false);
                local
            },
        ))
        .allow_methods([
            axum::http::Method::GET,
            axum::http::Method::POST,
            axum::http::Method::PUT,
        ])
        .allow_headers([
            axum::http::header::CONTENT_TYPE,
            axum::http::HeaderName::from_static("x-rvx-token"),
        ]);

    let app = Router::new()
        .nest("/api/v1", api::router(state.clone()))
        .fallback(get(static_handler))
        .layer(cors)
        .layer(CompressionLayer::new())
        .layer(TraceLayer::new_for_http());

    let mut listener_opt = None;
    let mut bound_port = port;

    for offset in 0..15 {
        let test_port = port + offset;
        let addr: SocketAddr = match format!("{}:{}", bind_addr, test_port).parse() {
            Ok(a) => a,
            Err(_) => continue,
        };
        match tokio::net::TcpListener::bind(addr).await {
            Ok(listener) => {
                bound_port = test_port;
                listener_opt = Some((listener, addr));
                break;
            }
            Err(err) if err.kind() == std::io::ErrorKind::AddrInUse => {
                tracing::warn!(
                    "⚠️ Port {} is already in use (e.g. by Lynx Kernel Manager). Hunting for next port {}...",
                    test_port,
                    test_port + 1
                );
            }
            Err(err) => return Err(err.into()),
        }
    }

    let (listener, addr) = match listener_opt {
        Some(val) => val,
        None => anyhow::bail!("Could not find an available port starting from {}", port),
    };

    // Save active port to module dir and current dir for WebUI / am start launchers
    let port_file = modpath.join(".daemon_port");
    let _ = std::fs::write(&port_file, bound_port.to_string());
    crate::reseam_runner::ensure_app_owned_path(&port_file, &modpath, 0o600);
    let _ = std::fs::write(".daemon_port", bound_port.to_string());

    tracing::info!("🚀 Server running at http://{}", addr);

    axum::serve(listener, app).await?;

    Ok(())
}

fn load_or_create_token(path: &std::path::Path) -> anyhow::Result<String> {
    if let Ok(existing) = std::fs::read_to_string(path) {
        let existing = existing.trim();
        if existing.len() == 64 && existing.bytes().all(|byte| byte.is_ascii_hexdigit()) {
            restrict_token_permissions(path)?;
            return Ok(existing.to_ascii_lowercase());
        }
    }

    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let mut entropy = [0_u8; 32];
    getrandom::fill(&mut entropy)
        .map_err(|_| anyhow::anyhow!("secure random source unavailable"))?;
    let token = entropy
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect::<String>();

    let mut options = std::fs::OpenOptions::new();
    options.create(true).truncate(true).write(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options.open(path)?;
    file.write_all(token.as_bytes())?;
    file.sync_all()?;
    restrict_token_permissions(path)?;
    Ok(token)
}

fn restrict_token_permissions(path: &std::path::Path) -> anyhow::Result<()> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600))?;
        if let Some(parent) = path.parent() {
            crate::reseam_runner::ensure_app_owned_path(path, parent, 0o600);
        }
    }
    #[cfg(not(unix))]
    let _ = path;
    Ok(())
}

#[cfg(test)]
mod token_tests {
    use super::load_or_create_token;

    #[test]
    fn daemon_token_is_strongly_sized_persisted_and_replaces_legacy_value() {
        let path = std::env::temp_dir().join(format!(
            "rvx-daemon-token-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::write(&path, "legacy-clock-token").unwrap();

        let token = load_or_create_token(&path).unwrap();
        assert_eq!(token.len(), 64);
        assert!(token.bytes().all(|byte| byte.is_ascii_hexdigit()));
        assert_ne!(token, "legacy-clock-token");
        assert_eq!(load_or_create_token(&path).unwrap(), token);

        let _ = std::fs::remove_file(path);
    }
}
