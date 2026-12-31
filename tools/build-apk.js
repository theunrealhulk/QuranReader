#!/usr/bin/env node
/**
 * Builds a local standalone APK (no EAS / third-party build service).
 * Mirrors phone-app's local Gradle setup, but builds a release APK so the JS
 * bundle is packaged inside the app (debug APK expects a running Metro server).
 *
 * Ensures android/local.properties points at the local Android SDK, then runs Gradle.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const androidDir = path.join(root, 'android');
const gradlew = path.join(androidDir, 'gradlew');

const resolveSdk = () => {
  const candidates = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    '/home/jc/Android',
    path.join(process.env.HOME || '', 'Android', 'Sdk'),
    path.join(process.env.HOME || '', 'Android'),
  ].filter(Boolean);
  return candidates.find((dir) => fs.existsSync(path.join(dir, 'platform-tools')));
};

if (!fs.existsSync(gradlew)) {
  console.error('Native Android project missing. Run: npx expo prebuild --platform android');
  process.exit(1);
}

const sdkDir = resolveSdk();
if (!sdkDir) {
  console.error(
    'Android SDK not found. Set ANDROID_HOME (or ANDROID_SDK_ROOT) to your SDK folder.',
  );
  process.exit(1);
}

const localProperties = path.join(androidDir, 'local.properties');
fs.writeFileSync(localProperties, `sdk.dir=${sdkDir.replace(/\\/g, '\\\\')}\n`);

const variant = process.env.APK_VARIANT === 'debug' ? 'Debug' : 'Release';
const task = `assemble${variant}`;

const result = spawnSync(gradlew, [task], {
  cwd: androidDir,
  stdio: 'inherit',
  env: { ...process.env, ANDROID_HOME: sdkDir },
});

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

const apkDir = path.join(androidDir, `app/build/outputs/apk/${variant.toLowerCase()}`);
const apk = fs.existsSync(apkDir)
  ? fs.readdirSync(apkDir).find((name) => name.endsWith('.apk'))
  : null;

console.log(`\nAPK built: ${apk ? path.join(apkDir, apk) : apkDir}`);
