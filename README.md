# Little Chicks: app downloads

Install files for the Little Chicks nursery app, and nothing else. The code is kept elsewhere.

**Newest version:** https://github.com/Afattah2/little-chicks-app/releases/latest/download/little-chicks.apk

The app reads `releases/latest/download/version.json` to find new versions, and Android installs one only if it is signed with the nursery's private key.

## Publishing a version (for whoever maintains the app)

    .\publish.ps1 -Apk <path to the signed APK>

It pushes the APK to a branch named `publish/<version>`. The workflow checks it, makes the release `v<version>` with `little-chicks.apk` and `version.json`, and deletes the branch.
