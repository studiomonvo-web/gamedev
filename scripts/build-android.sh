#!/usr/bin/env bash
# Local build: needs Node 20, JDK 17, Android SDK (ANDROID_HOME) and Gradle 8.7.
# Release signing: export NOOK_KEYSTORE, NOOK_KEYSTORE_PASSWORD, NOOK_KEY_ALIAS, NOOK_KEY_PASSWORD first.
set -euo pipefail
cd "$(dirname "$0")/.."
npm ci
npm run build
rm -rf android/app/src/main/assets
mkdir -p android/app/src/main/assets
cp -r dist/* android/app/src/main/assets/
cd android
gradle --no-daemon assembleRelease bundleRelease
echo
echo "APK: android/app/build/outputs/apk/release/"
echo "AAB: android/app/build/outputs/bundle/release/"
