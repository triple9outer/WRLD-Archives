# WRLD Archives mobile

This is the native client for iPhone, iPad and Android. The Recordings screen reads the live public Cloud audio list from WRLD Archives. A guest can search by title, artist, album or version. Selecting a result starts that recording and queues up to 24 following results in display order. The player supports pause, resume, previous, next and background audio. The full archive and guide open in the system browser; sign-in and account features use the web app’s existing session.

The native client streams public recordings over HTTPS. It requires a connection to list and play them. The client does not record audio, request microphone access, or require a publisher token.

The native player’s public [privacy notice](https://wrld-archives.pages.dev/mobile-privacy.html) and [support guide](https://wrld-archives.pages.dev/#guide) can be used in the store listings.

## Local development

Use a current Node.js 22 LTS release or a newer Expo-compatible version. Run commands from the `mobile` directory.

```sh
npm ci
npm test
npm start
```

Use `npm run ios` on a Mac with Xcode, its iOS simulator and CocoaPods installed. Use `npm run android` with JDK 17 and an Android SDK and emulator or connected device. These commands generate the platform projects from `app.json`. Run `npm run export` for the iOS and Android JavaScript bundles. The export does not produce an installable binary.

## Build artifacts

The **Mobile builds** workflow runs on relevant changes to `main` and can be started from the Actions tab. Its Android QA APK includes the JS bundle and is test-signed. Download the `android-qa-apk` artifact and extract the APK to install it on an Android device. Android may require uninstalling an existing build with the same package ID but a different signature; uninstalling removes that app's local data.

The `ios-simulator-app` artifact contains an ARM64 simulator build. On an Apple silicon Mac, unzip it and drag the .app onto a running iOS Simulator. Mobile pushes also generate an unsigned device archive. For a simulator-only manual run, clear **Include the unsigned iOS device archive**. The resulting `ios-device-archive-unsigned` requires the developer’s signing and provisioning for device distribution.

The default Android distribution artifact is `android-release-bundle-unsigned`. To produce `android-release-bundle-signed`, configure all four repository secrets below with the store upload key. The workflow does not submit either platform to a store.

- `ANDROID_UPLOAD_KEYSTORE_BASE64`
- `ANDROID_UPLOAD_STORE_PASSWORD`
- `ANDROID_UPLOAD_KEY_ALIAS`
- `ANDROID_UPLOAD_KEY_PASSWORD`

The iOS bundle identifier and Android package are both `com.wrldarchives.mobile`. Confirm availability in the store accounts before first distribution. Increase `ios.buildNumber` and `android.versionCode` in `app.json` for subsequent store builds; the public version is shared by both platforms.
