# Gideon Global Marketing

One connected Cameroon marketplace for land and property, products, services, and business adverts.

## Website
GitHub Pages: https://gideon900.github.io/Gideon-Global-Marketing/

The website uses the existing Firebase Authentication and Firestore configuration already used by the Android project. Google sign-in is preserved. The Android WebView loads this same website, so the installed app and website share the same listings and approval process. The current advert form accepts a public HTTPS image URL; direct photo upload/storage still needs a configured storage bucket and rules.

## Android APK
The Android WebView project is in `android-marketplace/`. It opens the same live website and supports image selection for advert submissions.

To build an APK:
1. Open the **Actions** tab.
2. Select **Gideon Global Marketing APK Builder**.
3. Select **Run workflow**.
4. Wait for the workflow to finish successfully.
5. Open the completed run and download the artifact named **Gideon-Global-Marketing-APK**.

The generated APK is a debug build for direct installation/testing. A signed Google Play release is a separate publishing step.

## Website installation
On Android Chrome, open the website and choose **Install app** or **Add to Home screen** from the browser menu when available.

## Business contact
- WhatsApp: +237 676 831 188 and +237 683 480 584
- MTN MoMo payments only: +237 674 813 259
- Email: agchu30@gmail.com

Founder & CEO: LAGCHU LAGCHU III GIDEON
