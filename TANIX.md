# Sia Storage TV (Unofficial)

This branch targets a **32-bit Tanix W2 running Android 11**. It is an independent
build of [mobile/v1.15.2](https://github.com/SiaFoundation/sia-storage-app/releases/tag/mobile/v1.15.2)
from commit `2c8cca345c49bf04395d0dceea71e3464c11a7b7`. The release and its RC
point to the same commit. The resulting app is **not** an official Sia release.
The original [MIT license](LICENSE) remains intact.

## Install and test

Use only the single signed `armeabi-v7a` APK in this fork's GitHub Releases.
Check the published SHA-256 and signer. Select the APK in Tellyscope. No split
installer, APK expansion, developer app, Metro server or external APK pack is required.
The package `com.semperthy.siastorage.tanix` has a separate signing identity
and data directory. It does **not** update or import another app's private data.
Do not uninstall another copy or discard its backups.

- Start the app from the normal launcher or Android TV. Look for the unofficial label.
  Check directional focus, OK, Back and text entry. Keep an air mouse available
  for touch-oriented areas, system pickers and browser dialogs.
- Stock sign-in uses an Android browser supporting Custom Tabs and the
  `sia://callback` redirect. If Android asks, return to **Sia Storage TV (Unofficial)**.
  Use an isolated test account first. Never send anyone a recovery phrase.
- Test one small non-sensitive file: upload, wait for the remote status, download to
  another location, compare bytes, relaunch, and check that the user session persists.
  Review the host locations. The TV version draws the host map using offline
  [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) coastlines
  with pan, zoom and host selection, not Google street-level tiles.
- Check low storage and background/resume behavior before relying on regular sync.
  The original service and its account/storage terms still apply. No device test
  should be inferred from a build or an emulator result.

## Build from a clean checkout

Use Node 24, Bun 1.4.4, Python 3.11+, GNU binutils, JDK 21 with the Java 17
toolchain, Android SDK 37.0, build-tools 37.0.0, NDK 27.1.12297006 and CMake
3.22.1. Put SDK build tools and cmdline-tools on PATH. Use the reviewed sources
and a clean workspace without release credentials. Never commit generated native trees.

```bash
bun install --ignore-scripts --frozen-lockfile --filter @siastorage/mobile
python3 -B tools/tanix/check-sia-armv7.py node_modules/react-native-sia
export APP_VARIANT=tanix NODE_ENV=production EXPO_OFFLINE=1 EXPO_NO_TELEMETRY=1 CI=1
bun run mobile:tanix:prebuild
(cd apps/mobile/android && ./gradlew :app:processReleaseMainManifest :app:assembleRelease \
  -PreactNativeArchitectures=armeabi-v7a)
APK=apps/mobile/android/app/build/outputs/apk/release/app-release-unsigned.apk
python3 -B tools/tanix/verify-apk.py "$APK" --ndk "$ANDROID_HOME/ndk/27.1.12297006"
```

Do not set the Studio-only android.injected.build.abi property: AGP marks that output testOnly, which breaks a normal sideload.
The target ABI is set before native compilation. The bundled Rust archive is
linked into the Sia JNI bridge. No ABI renaming, manifest overrideLibrary,
forced minSdk downgrade, changes to encryption or replacement of authentication
are part of this port. Keep the React Native and Expo versions in the lockfile.
The generated manifest, packaged JS and actual ELF dependencies must all pass;
a folder named armeabi-v7a is not evidence of binary compatibility.

## Release boundary

This variant deliberately produces an **unsigned** intermediate. The independent
Tanix signer operates outside the source tree on the checked bytes. Do not pass keys
to Gradle, Expo or third-party workflows. Verify alignment before signing, sign with
apksigner including v2 and v3, then repeat the Tanix checks and the pinned
[release checks](.agents/skills/github-android-release/SKILL.md) on the final APK.
The public certificate digest is in [the project config](.agents/github-android-release.json).
Re-verify the downloaded bytes after publication. No store, OTA or upstream release.
The repository's inherited workflows are unrelated to this local target and stay off.
