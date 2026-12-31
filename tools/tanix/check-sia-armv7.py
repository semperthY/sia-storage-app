#!/usr/bin/env python3
"""Offline check of the shipped Sia Rust input; run after a frozen Bun install.

Pass the directory of the resolved react-native-sia npm package as the only
argument. The final APK must also ship libreact-native-sia.so: the .a checked
here is linked statically into that bridge, not loaded separately at runtime.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess

# Rust archive digests from the npm distributions verified against upstream
# bun.lock at mobile/v1.14.1 and mobile/v1.15.2 respectively.
PINS = {
    "0.15.2": ("0.10.0", 642, "99c78149b32c8a8d889bd35410f7fab9741dfda692117bcb98c4c2ce3983f9eb"),
    "0.16.2": ("0.13.3", 690, "4532ea4584c0e15f05f8b394c00cc9ce9b2dff96e31509abd0c93dda98438952"),
}


def verify(pkg):
    meta = json.loads((pkg / "package.json").read_text())
    version = meta["version"]
    if meta["name"] != "react-native-sia" or version not in PINS:
        raise ValueError("unreviewed SDK: check the new release before changing the pins")
    rust, count, pin = PINS[version]
    android = pkg / "android"
    archive = android / "src/main/jniLibs/armeabi-v7a/libsia_storage_ffi.a"
    with archive.open("rb") as f:
        digest = hashlib.file_digest(f, "sha256").hexdigest()
    if digest != pin:
        raise ValueError("unexpected archive for " + version)
    props = (android / "gradle.properties").read_text()
    if not re.search(r"^Sia_minSdkVersion=24$", props, re.M):
        raise ValueError("unexpected library SDK default")
    if "/jniLibs/${ANDROID_ABI}/libsia_storage_ffi.a" not in (android / "CMakeLists.txt").read_text():
        raise ValueError("unexpected Sia link configuration")
    info = subprocess.check_output(
        ["readelf", "-hA", archive], env={**os.environ, "LC_ALL": "C"}, text=True
    )
    for key, value in (("Class", "ELF32"), ("Machine", "ARM"), ("Tag_CPU_arch", "v7"),
                       ("Flags", "0x5000000, Version5 EABI")):
        fields = re.findall(r"^\s*" + key + r":\s*(.+)$", info, re.M)
        if len(fields) != count or set(fields) != {value}:
            raise ValueError("unexpected ELF " + key)
    print(f"react-native-sia {version}: sia_storage_ffi {rust}, {count} ARMv7 ELF32 objects, SHA256 {digest}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pkg", type=Path)
    try:
        verify(parser.parse_args().pkg)
    except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as e:
        parser.exit(1, f"Sia SDK check failed: {e}\n")
