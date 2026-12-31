// The TV fork runs as its own application. Only an external signer sees its key.
const { mkdir, writeFile, copyFile } = require('node:fs/promises')
const path = require('node:path')
const {
  AndroidConfig,
  withAndroidManifest,
  withAppBuildGradle,
  withDangerousMod,
  withMainActivity,
  withProjectBuildGradle,
} = require('@expo/config-plugins')

function withTanix(config) {
  config = withProjectBuildGradle(config, (mod) => {
    // RN libraries declare their standalone Android build plugins (AGP 1.5
    // through 9.3). The app already loads one version via the RN root plugin.
    // Reuse it for library build scripts, not the APK's runtime dependencies.
    const marker = '// Tanix: align Android build plugins'
    if (!mod.modResults.contents.includes(marker)) {
      mod.modResults.contents += `
${marker}
def tanixAgp = com.android.Version.ANDROID_GRADLE_PLUGIN_VERSION
subprojects { child ->
  if (child.path == ":app") return
  child.buildscript.repositories.google()
  child.buildscript.configurations.configureEach { cfg ->
    if (cfg.name == "classpath") {
      cfg.resolutionStrategy.eachDependency { dep ->
        if (dep.requested.group == "com.android.tools.build" && dep.requested.name == "gradle") {
          dep.useVersion(tanixAgp)
        }
      }
    }
  }
}
`
    }
    return mod
  })

  config = withAppBuildGradle(config, (mod) => {
    const gradle = mod.modResults.contents
    const release = /(?:^|\n)\s*release\s*\{[^{}]*?\bsigningConfig\s+signingConfigs\.debug\b/
    if (!release.test(gradle)) throw new Error('Review the Expo release signing template')
    const defaults = 'defaultConfig {'
    if (!gradle.includes(defaults)) throw new Error('Review the Expo ABI template')
    const singleAbi = gradle.replace(
      defaults,
      defaults + '\n        ndk { abiFilters "armeabi-v7a" }',
    )
    mod.modResults.contents = singleAbi.replace(release, (block) =>
      block.replace(/signingConfig\s+signingConfigs\.debug/, 'signingConfig = null'),
    )
    return mod
  })

  config = withAndroidManifest(config, (mod) => {
    const xml = mod.modResults
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(xml)
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(xml)
    app.$['android:banner'] = '@drawable/tanix_banner'
    const launcher = activity['intent-filter'].find((filter) =>
      filter.category?.some(({ $ }) => $['android:name'] === 'android.intent.category.LAUNCHER'),
    )
    if (!launcher) throw new Error('Missing standard Android launcher')
    const tv = 'android.intent.category.LEANBACK_LAUNCHER'
    if (!launcher.category.some(({ $ }) => $['android:name'] === tv)) {
      launcher.category.push({ $: { 'android:name': tv } })
    }
    const features = (xml.manifest['uses-feature'] ??= [])
    for (const name of ['android.hardware.touchscreen', 'android.software.leanback']) {
      const current = features.find(({ $ }) => $['android:name'] === name)
      if (current) current.$['android:required'] = 'false'
      else features.push({ $: { 'android:name': name, 'android:required': 'false' } })
    }
    return mod
  })

  config = withMainActivity(config, (mod) => {
    const anchor = 'super.onCreate(null)'
    const activity = mod.modResults.contents
    if (!activity.includes(anchor)) throw new Error('Review the Expo activity template')
    if (!activity.includes('installRemoteFocus(')) {
      mod.modResults.contents = activity.replace(
        anchor,
        anchor + '\n    installRemoteFocus(window.decorView)',
      )
    }
    return mod
  })

  return withDangerousMod(config, [
    'android',
    async (mod) => {
      const { projectRoot, platformProjectRoot } = mod.modRequest
      const root = path.join(platformProjectRoot, 'app/src/main')
      const pkg = config.android.package
      const java = path.join(root, 'java', ...pkg.split('.'))
      const images = path.join(root, 'res/drawable-xhdpi')
      const licenses = path.join(root, 'assets/licenses')
      for (const folder of [java, images, licenses]) await mkdir(folder, { recursive: true })
      await copyFile(path.join(__dirname, 'RemoteFocus.kt'), path.join(java, 'RemoteFocus.kt'))
      await copyFile(path.join(projectRoot, '../../LICENSE'), path.join(licenses, 'SiaStorage.txt'))
      await copyFile(
        path.join(path.dirname(require.resolve('react-native-sia/package.json')), 'LICENSE'),
        path.join(licenses, 'ReactNativeSia.txt'),
      )
      const sharp = require('sharp')
      const logo = await sharp(path.join(projectRoot, 'assets/sia-storage-dark.png'))
        .resize({ width: 224 })
        .toBuffer()
      const label = Buffer.from(
        '<svg width="320" height="180" xmlns="http://www.w3.org/2000/svg"><text x="160" y="139" font-family="sans-serif" font-size="16" fill="#71edd5" text-anchor="middle">TV  /  UNOFFICIAL</text></svg>',
      )
      const banner = await sharp({
        create: { width: 320, height: 180, channels: 3, background: '#10191d' },
      })
        .composite([{ input: logo, top: 43, left: 48 }, { input: label }])
        .png()
        .toBuffer()
      await writeFile(path.join(images, 'tanix_banner.png'), banner)
      return mod
    },
  ])
}

module.exports = withTanix
