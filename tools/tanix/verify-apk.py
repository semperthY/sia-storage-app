#!/usr/bin/env python3
"""Check Tanix Sia Storage (mobile/v1.15.2) before signing and again before publishing.

Python 3.11+, GNU readelf, apkanalyzer and the Android NDK are required.
This checks static ELF dependency closure, not dlopen, the identity of the
signer, or runtime behavior. Also use github-android-release on signed bytes.
"""

import argparse
import hashlib
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import xml.etree.ElementTree as ET
import zipfile

ABI = "armeabi-v7a"
API = 30
NS = "{http://schemas.android.com/apk/res/android}"
PACKAGE = "com.semperthy.siastorage.tanix"

# Java/System.loadLibrary and SoLoader can load modules outside DT_NEEDED.
# QuickBase64 and the Rust Sia archive link statically into the native bridges.
REQUIRED = {
    f"lib{name}.so" for name in (
        "appmodules", "reactnative", "hermesvm", "hermestooling", "fbjni", "jsi",
        "c++_shared", "react-native-sia", "expo-modules-core", "expo-modules-jsi",
        "expo-sqlite", "expo-updates", "NitroModules", "QuickCrypto", "PerformanceToolkit",
        "worklets", "reanimated", "gesturehandler", "rnscreens", "pdfium", "pdfiumandroid",
    )
}
NOTICES = {
    "SiaStorage.txt": "2b2dc0f7383f8202c1af2d3a1791066830e2ac86f59d714f99882bc5f8653e89",
    "ReactNativeSia.txt": "555f44218163790943a0ce6588165c97863f6bdf18eb35f2d5d92b0ad7343d90",
}


def check(condition, reason):
    if not condition:
        raise ValueError(reason)


def run(*cmd):
    return subprocess.check_output(cmd, env={**os.environ, "LC_ALL": "C"}, text=True)


def manifest(root):
    check(root.tag == "manifest" and root.get("package") == PACKAGE, "wrong application ID")
    check(not any(k.rsplit("}", 1)[-1] in {"split", "configForSplit", "requiredSplitTypes"}
                  and v for k, v in root.attrib.items()), "split manifest")
    check(root.find("uses-split") is None, "requires other splits")
    sdk = root.find("uses-sdk")
    check(sdk is not None, "missing uses-sdk")
    minimum = int(sdk.get(NS + "minSdkVersion", "0"))
    maximum = int(sdk.get(NS + "maxSdkVersion", str(API)))
    check(0 < minimum <= API <= maximum, f"SDK interval excludes {API}")
    app = root.find("application")
    check(app is not None and app.get(NS + "banner"), "missing app or TV banner")
    for flag in ("debuggable", "testOnly", "isSplitRequired"):
        check(app.get(NS + flag, "false") == "false", flag)
    check(app.get(NS + "enabled", "true") == "true", "app disabled")
    check(app.get(NS + "allowBackup") == "false", "unexpected backup policy")
    restricted = {"android.permission.SYSTEM_ALERT_WINDOW", "android.permission.WRITE_SETTINGS"}
    permissions = {node.get(NS + "name") for node in root if node.tag.startswith("uses-permission")}
    check(not restricted.intersection(permissions), "unnecessary special permission")
    check("android.permission.INTERNET" in permissions, "no network permission")
    check([node.get(NS + "value") for node in app.findall("meta-data")
           if node.get(NS + "name") == "expo.modules.updates.ENABLED"] == ["false"], "OTA not disabled")
    check(any(node.get(NS + "name") == "android.support.customtabs.action.CustomTabsService"
              for node in root.findall("queries/intent/action")), "missing Custom Tabs query")
    check(any(node.get(NS + "scheme") == "https"
              for node in root.findall("queries/intent/data")), "missing browser query")
    check(any(activity.get(NS + "exported") == "true" and
              activity.get(NS + "name", "").endswith(".MainActivity") and
              any(any(a.get(NS + "name") == "android.intent.action.VIEW" for a in intent.findall("action"))
                  and any(c.get(NS + "name") == "android.intent.category.BROWSABLE"
                          for c in intent.findall("category"))
                  and any(n.get(NS + "scheme") == "sia" for n in intent.findall("data"))
                  for intent in activity.findall("intent-filter"))
              for activity in app.findall("activity")), "missing Sia auth callback")
    for meta in app.findall("meta-data"):
        if meta.get(NS + "name") == "com.android.vending.splits.required":
            check(meta.get(NS + "value") == "false", "requires Play splits")
    for feature in ("android.hardware.touchscreen", "android.software.leanback"):
        flags = [node.get(NS + "required") for node in root.findall("uses-feature")
                 if node.get(NS + "name") == feature]
        check(flags == ["false"], f"{feature} must be optional")
    launchers = set()
    for activity in app.findall("activity") + app.findall("activity-alias"):
        if activity.get(NS + "enabled", "true") != "true" or activity.get(NS + "exported") != "true":
            continue
        for intent in activity.findall("intent-filter"):
            if any(a.get(NS + "name") == "android.intent.action.MAIN" for a in intent.findall("action")):
                launchers.update(c.get(NS + "name") for c in intent.findall("category"))
    for category in ("LAUNCHER", "LEANBACK_LAUNCHER"):
        check("android.intent.category." + category in launchers, "missing " + category)
    print(f"{PACKAGE}: minSdk {minimum}, standalone release manifest, phone + TV launchers")


def library(path, system=False):
    output = run("readelf", "--wide", "-h", "-A", "-d", "--dyn-syms", path)
    for field, regex in (
        ("Class", "ELF32"), ("Data", ".*little endian"), ("Machine", "ARM"),
        ("Type", r"DYN\b.*"), ("Flags", ".*Version5 EABI.*"),
    ):
        check(re.search(rf"^\s*{field}:\s*{regex}$", output, re.M), f"{path.name}: bad {field}")
    check("hard-float ABI" not in output, f"{path.name}: incompatible ARM float ABI")
    arch = re.findall(r"Tag_CPU_arch:\s*(\S+)", output)
    check(all(v in ("v5TE", "v6", "v6K", "v6T2", "v7") for v in arch), f"{path.name}: {arch}")
    soname = re.findall(r"\(SONAME\).*?\[(.*?)\]", output)
    check(not soname or soname == [path.name], f"{path.name}: SONAME {soname}")
    needed = set(re.findall(r"\(NEEDED\).*?\[(.*?)\]", output))
    check("Symbol table '.dynsym'" in output, f"{path.name}: no dynamic symbol table")
    exports, imports, weak = set(), set(), set()
    for line in output.splitlines():
        # Num Value Size Type Bind Vis Ndx Name [version index]
        parts = line.split()
        if len(parts) < 8 or not parts[0].endswith(":") or parts[4] not in ("GLOBAL", "WEAK", "UNIQUE"):
            continue
        name = parts[7]
        if parts[6] == "UND":
            (weak if parts[4] == "WEAK" else imports).add(name)
        elif parts[5] in ("DEFAULT", "PROTECTED"):
            exports.add(name.replace("@@", "@"))
            if "@@" in name:
                exports.add(name.partition("@@")[0])
    check(exports or system or imports, f"{path.name}: no readable symbols")
    return needed, exports, imports, weak


def native(folder, ndk):
    paths = list(ndk.glob(f"toolchains/llvm/prebuilt/*/sysroot/usr/lib/arm-linux-androideabi/{API}"))
    check(len(paths) == 1, "expected one Android NDK ARM API 30 sysroot")
    platform = {p.name: p for p in paths[0].glob("*.so") if p.name != "libc++.so"}
    apps = {p.name: library(p) for p in sorted(folder.glob("*.so"))}
    check(not platform.keys() & apps.keys(), "APK shadows a platform library")
    known = apps.copy()
    total = 0
    for name, (needed, _, imports, weak) in apps.items():
        seen = set()
        pending = set(needed)
        symbols = set()
        while pending:
            dep = pending.pop()
            if dep in seen:
                continue
            seen.add(dep)
            if dep not in known:
                check(dep in platform, f"{name}: missing DT_NEEDED {dep}")
                known[dep] = library(platform[dep], system=True)
            dependencies, defined, _, _ = known[dep]
            symbols.update(defined)
            pending.update(dependencies - seen)
        missing = sorted(imports - symbols)
        check(not missing, f"{name}: {len(missing)} unresolved imports: {missing[:8]}")
        # Android allows absent weak symbols. Whether a guarded call uses them
        # correctly still requires a runtime test.
        optional = sorted(weak - symbols)
        if optional:
            print(f"{name}: optional weak imports absent on API {API}: {optional}")
        total += len(imports)
    print(f"{len(apps)} ARM libraries, {total} strong imports resolved against bundled libs + API {API} stubs")


def verify(apk, ndk):
    manifest(ET.fromstring(run("apkanalyzer", "manifest", "print", apk)))
    with zipfile.ZipFile(apk) as archive, tempfile.TemporaryDirectory() as tmp:
        names = set(archive.namelist())
        check(len(names) == len(archive.infolist()), "duplicate ZIP members")
        check(archive.testzip() is None, "ZIP CRC error")
        check(archive.read("classes.dex").startswith(b"dex\n"), "invalid classes.dex")
        bundle = "assets/index.android.bundle"
        with archive.open(bundle) as js:
            check(js.read(8) == bytes.fromhex("c61fbc03c103191f"), "missing Hermes bytecode")
        check(archive.getinfo(bundle).file_size > 1024, "incomplete JS bundle")
        for filename, digest in NOTICES.items():
            check(hashlib.sha256(archive.read("assets/licenses/" + filename)).hexdigest() == digest,
                  "missing or altered MIT notice: " + filename)
        folder = Path(tmp)
        found = set()
        for name in sorted(names):
            if name.endswith("/") or not (name.startswith("lib/") or name.endswith(".so")):
                continue
            check(re.fullmatch(rf"lib/{ABI}/lib[A-Za-z0-9._+-]+\.so", name),
                  "unexpected ABI or library location: " + name)
            lib = name.rsplit("/", 1)[-1]
            found.add(lib)
            with archive.open(name) as src, (folder / lib).open("xb") as dst:
                shutil.copyfileobj(src, dst)
        check(not REQUIRED - found, f"missing modules: {sorted(REQUIRED - found)}")
        print("MIT notices, Hermes bundle, DEX and ARMv7 modules:", ", ".join(sorted(found)))
        native(folder, ndk)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("apk", type=Path)
    cli.add_argument("--ndk", required=True, type=Path)
    args = cli.parse_args()
    try:
        verify(args.apk.resolve(), args.ndk)
    except (OSError, KeyError, ValueError, ET.ParseError, subprocess.CalledProcessError, zipfile.BadZipFile) as e:
        cli.exit(1, f"Tanix APK check failed: {e}\n")
