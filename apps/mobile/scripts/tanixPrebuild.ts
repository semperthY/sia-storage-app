// Check the regenerated Android project before compilation. A changed Expo
// template can otherwise silently sign the release variant with a debug key.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { $ } from 'bun'
import { resolveVariant } from '../variants'

const mobile = path.resolve(import.meta.dir, '..')
const android = path.join(mobile, 'android')
const variant = resolveVariant()
assert.equal(variant.key, 'tanix', 'Export APP_VARIANT=tanix for prebuild and Gradle')
assert.equal(process.env.NODE_ENV, 'production')
assert.equal(variant.bundleId, 'com.semperthy.siastorage.tanix')
assert.equal(variant.isReleaseVariant, true)

if (process.argv[2] !== '--check') {
  assert(!existsSync(android), 'Use a clean checkout. Existing native files will not be deleted.')
  await $`../../node_modules/.bin/expo prebuild --no-install --platform android`.cwd(mobile)
}

function read(file: string) {
  return readFileSync(path.join(android, file), 'utf8')
}

const properties = read('gradle.properties')
assert.match(properties, /^reactNativeArchitectures=armeabi-v7a$/m)
assert.equal(properties.match(/^reactNativeArchitectures=/gm)?.length, 1)
assert.doesNotMatch(properties, /SIA_RELEASE|android\.minSdkVersion/)
assert.match(read('build.gradle'), /dep\.useVersion\(tanixAgp\)/)
const gradle = read('app/build.gradle')
assert(gradle.includes(`applicationId '${variant.bundleId}'`))
assert.match(gradle, /release\s*\{[^{}]*signingConfig\s*=\s*null/)
assert.doesNotMatch(gradle, /SIA_RELEASE|signingConfigs\.release/)
assert(gradle.includes('ndk { abiFilters "armeabi-v7a" }'))
assert.match(gradle, /minSdkVersion rootProject.ext.minSdkVersion/)
const manifest = read('app/src/main/AndroidManifest.xml')
for (const name of ['LAUNCHER', 'LEANBACK_LAUNCHER']) {
  assert(manifest.includes(`android.intent.category.${name}"`))
}
for (const name of ['hardware.touchscreen', 'software.leanback']) {
  assert(manifest.includes(`android.${name}" android:required="false"`))
}
assert.match(manifest, /android:banner="@drawable\/tanix_banner"/)
assert.match(manifest, /android:allowBackup="false"/)
assert.match(manifest, /updates.ENABLED" android:value="false"/)
assert.match(manifest, /android.permission.SYSTEM_ALERT_WINDOW" tools:node="remove"/)
assert.match(manifest, /android:scheme="sia"/)
assert.doesNotMatch(manifest, /overrideLibrary|com.google.android.geo.API_KEY/)
const java = 'app/src/main/java/' + variant.bundleId.replaceAll('.', '/')
assert.match(read(java + '/MainActivity.kt'), /installRemoteFocus\(window.decorView\)/)
assert.match(read(java + '/RemoteFocus.kt'), /addOnGlobalFocusChangeListener/)
assert.match(read('app/src/main/res/values/strings.xml'), /Unofficial/)
for (const file of ['SiaStorage', 'ReactNativeSia']) {
  assert.match(
    read('app/src/main/assets/licenses/' + file + '.txt'),
    /Permission is hereby granted/,
  )
}
console.log('Tanix prebuild checked: unsigned release, armeabi-v7a, TV launcher, local assets')
