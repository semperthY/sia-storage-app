const { getDefaultConfig } = require('expo/metro-config')
const path = require('path')

const projectRoot = __dirname
const monorepoRoot = path.resolve(projectRoot, '../..')

const config = getDefaultConfig(projectRoot)

// Bound peak memory while Metro, Hermes and Gradle share a small build host.
if (process.env.APP_VARIANT === 'tanix') config.maxWorkers = 2

config.watchFolders = [monorepoRoot]

config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(monorepoRoot, 'node_modules'),
]

config.resolver.sourceExts = ['mjs', 'js', 'json', 'ts', 'tsx']
config.resolver.requireCycleIgnorePatterns = [/(^|\/|\\)node_modules($|\/|\\)/]

module.exports = config
