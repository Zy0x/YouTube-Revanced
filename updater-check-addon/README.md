# YouTube RVX updater checker addon

This addon adds the `j-hc Update Check` patch to the non-root YouTube build. It checks the GitHub Releases API for `Zy0x/YouTube-Revanced`, selects a compatible non-root RVX APK asset, and opens the matching GitHub release page when the user chooses the action. The APK embeds its RVX release tag so releases such as `v21.39.525-R1` and `v21.39.525-R2` are compared even when both use the same upstream YouTube version. Existing APKs without an embedded tag are compared by YouTube version until upgraded.

The root module uses the repository's separate module update metadata and does not include this addon. The checker does not download or install APKs. Manual checks always contact GitHub; automatic checks are throttled and use an ETag-backed cache with a seven-day stale-data fallback for network or API failures.

## Source and license

The patch implementation is adapted from the GPL-3.0-licensed updater checker in [MANCrimSon/YouTube-ReVanced-Extended](https://github.com/MANCrimSon/YouTube-ReVanced-Extended), principally `JhcUpdateCheckPatch.java` and its `update-check.mpp` template. The upstream license is included in this directory. The fork target, release matching, version comparison, and button behavior are customized for this project.

## Build

`tools/build-module.sh` copies the template to the build directory, compiles the Java source, embeds the selected release tag, and adds its DEX to the copied MPP. It adds and enables the addon only for the non-root CLI invocation. `RVX_RELEASE_TAG` may be supplied to identify a rebuild/revision and must use the selected YouTube base version (for example, `RVX_RELEASE_TAG=v21.39.525-R2` with YouTube `21.39.525`).
