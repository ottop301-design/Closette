# Closette KI – stable release identity

- Android application ID: `de.closette.app.ki`
- First stable-key release: versionCode 1120, versionName 1.12.0-ki-test
- Signing alias: `closette-ki-release`
- Certificate SHA-256: `e26ea508995306df3f1a47cddc7809d1d54864ea49e2a5ea2108604a33c46829`
- Public certificate: `closette-ki-release-cert.pem`

Every future update of this isolated offline KI app must retain this application ID and this signing certificate, and use an increasing versionCode. The public certificate is NOT a private key. Do not generate another key for an update. The previous `de.closette.app.fashn` test package has a different identity and cannot be updated in place by this package.

The private PKCS12 keystore and recovery password must be maintained outside this public repository by the owner. Never commit them, log them, or upload them to public artifacts. Confirm the owner-authorized recovery location before release. CI builds unsigned APKs, checks package and offline permissions, and runs tests. Release signing uses the owner-authorized key locally and verifies the certificate before and after signing:

```sh
bash android/signing/sign-ki-apk.sh /private/apksigner.jar /path/unsigned.apk /path/Closette-KI.apk /private/closette-ki-release.p12 /private/password.txt
```

Check the CI manifest report for application ID and versionCode before signing, and verify the delivered APK again. Only distribute the signed APK, never the private recovery material.
