# Artifact integrity and build provenance

The Web registry's `index.json` and `apps/index.json` are accepted only when
their same-origin `.sha256` sidecars match the fetched bytes. Older cached
catalogs are discarded when this check is introduced. Standalone HTML embeds
the checksum sidecars, and Android WebView assets are synchronized from `web/`.

These checks catch stale or corrupted files. They do not prove who published
the registry because the current registry is marked `unsigned-development`.
Publisher authenticity still requires an Ed25519 signing key kept outside the
repository and a pinned public key in the shipped app.

Before patching, the native daemon now binds the reviewed download plan to a
fingerprint of the target app, version, root mode, selected release and bundle
hash, patch selections, options, engine settings, and input APK. A changed
configuration requires a new preflight. If a release supplies a bundle
SHA-256, the daemon verifies it. If it does not, the UI and build log say so;
the daemon still records the actual bundle hash in the build provenance file.
Root outputs must preserve the selected installed package. Non-root outputs
must change the package ID so they can coexist with the stock app; otherwise
the build stops with a message to enable the source's package-rename patch.

Successful builds write a `*.provenance.json` file next to the APK. It records
the mode, target, source and tag, selected patches, input APK hash, bundle hash,
whether the source hash was pinned, and output APK hash. Keystore passwords are
not included.
