# Gideon Global Marketing

One connected Cameroon marketplace for land and property, products, services, and business adverts.

## Official website

https://gideon900.github.io/Gideon-Global-Marketing/

The website and Android app open the same marketplace and use the same Firebase authentication, listings, and administrator approval process. Google sign-in remains in the website code. The Android app is a WebView client of this same website; it is not a second marketplace.

## One Android download

The website has one Android APK download button. It points to the single stable release asset:

https://github.com/Gideon900/Gideon-Global-Marketing/releases/download/android-latest/Gideon-Global-Marketing.apk

The release workflow builds the release APK, verifies its signature and package ID, and replaces that same release asset when a new build is published.

**Package ID:** `com.gideonglobal.marketing`

**Release signing:** The workflow requires the original app keystore. Configure these GitHub Actions repository secrets before a signed release can be published:

- `ANDROID_KEYSTORE_BASE64` — Base64-encoded original .jks/.keystore file
- `ANDROID_KEY_ALIAS` — key alias
- `ANDROID_KEYSTORE_PASSWORD` — keystore password
- `ANDROID_KEY_PASSWORD` — key password

Do not commit the keystore or passwords into the repository. A different signing key may prevent the APK from updating an existing installation.

## One sharing control

The website has one share button. In the Android app it opens the phone's native share sheet; on supported browsers it uses the browser share sheet, with a copy-link fallback.

## Business contact

- WhatsApp: +237 676 831 188 and +237 683 480 584
- MTN MoMo payments only: +237 674 813 259
- Email: agchu30@gmail.com

Founder & CEO: LAGCHU LAGCHU III GIDEON
