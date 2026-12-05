# NookPlay Android shell

A full-screen landscape WebView that serves the Vite build from the app's own
assets (virtual origin `appassets.androidplatform.net`). No network needed.

Build (APK + AAB): run `scripts/build-android.sh`, or run the **Android APK + AAB**
GitHub Actions workflow. Outputs land in `android/app/build/outputs/`.

Play Store: sign with your own upload key (secrets `NOOK_KEYSTORE_B64`,
`NOOK_KEYSTORE_PASSWORD`, `NOOK_KEY_ALIAS`, `NOOK_KEY_PASSWORD`). Without them the
workflow signs with a throwaway test key, which Play will not accept.
Before submitting: set a real `applicationId`, bump `versionCode`, add a privacy
policy URL, screenshots and a 512x512 icon in the Play Console.

Not yet verified: this project was written without an Android SDK available, so
it has not been compiled. Expect to fix small Gradle/SDK-version details on the
first build.
