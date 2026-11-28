# Gideon Global Marketing

One connected Cameroon marketplace for land and property, products, services, and business adverts.

## Official website

https://gideon900.github.io/Gideon-Global-Marketing/

The website and the native Android app use the same Firebase project and the same named Firestore database. They share Google accounts, seller profiles, approved listings, pending adverts, and escrow activity. The website reads and writes the same `users`, `listings`, and `escrow_transactions` collections used by the Android app.

## One Android app and one download

The official Android application is the native Jetpack Compose app in `app/` (not a separate WebView wrapper).

- Package ID: `com.gideonglobal.marketing`
- Version: `1.1` (version code `2`)
- The app retains its established Android signing key in the GitHub Actions cache.
- The build workflow verifies the package ID, version and signing certificate before publishing.

The website has one Android APK download button pointing to the single permanent release asset:

https://github.com/Gideon900/Gideon-Global-Marketing/releases/download/android-latest/Gideon-Global-Marketing.apk

Every successful build replaces that same release asset, so users do not need to choose between different APK links.

## One sharing control

The website has one share button and the native Android app has one app-wide share button. Both share the official marketplace website:

https://gideon900.github.io/Gideon-Global-Marketing/

## Business contact

- WhatsApp: +237 676 831 188 and +237 683 480 584
- MTN MoMo payments only: +237 674 813 259
- Email: agchu30@gmail.com

Founder & CEO: LAGCHU LAGCHU III GIDEON
