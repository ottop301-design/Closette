#!/usr/bin/env bash
# Run only in a private environment, never with the private signing key in Git.
set -euo pipefail
umask 077
if [[ $# != 5 ]]; then
  echo "Usage: bash sign-ki-apk.sh <apksigner.jar> <unsigned-apk> <output-apk> <private-pkcs12> <password-file>" >&2
  exit 2
fi
signer=$1; unsigned=$2; signed=$3; key=$4; password_file=$5
cert="$(dirname "$(realpath "$0")")/closette-ki-release-cert.pem"
expected="$(openssl x509 -in "$cert" -noout -fingerprint -sha256 | cut -d= -f2 | tr -d ':' | tr '[:upper:]' '[:lower:]')"
actual="$(keytool -exportcert -rfc -keystore "$key" -storetype PKCS12 -storepass:file "$password_file" -alias closette-ki-release | openssl x509 -noout -fingerprint -sha256 | cut -d= -f2 | tr -d ':' | tr '[:upper:]' '[:lower:]')"
[[ "$actual" == "$expected" ]] || { echo "Wrong signing key. Refusing to produce an APK." >&2; exit 1; }
[[ ! -e "$signed" ]] || { echo "Output already exists; refusing to overwrite." >&2; exit 1; }
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
java -jar "$signer" sign --ks "$key" --ks-type PKCS12 --ks-pass "file:$password_file" --ks-key-alias closette-ki-release --out "$tmp/signed.apk" "$unsigned"
report="$(java -jar "$signer" verify --verbose --print-certs "$tmp/signed.apk")"
printf '%s\n' "$report"
grep -Fqi "certificate SHA-256 digest: $expected" <<< "$report"
grep -Fq 'Number of signers: 1' <<< "$report"
mv "$tmp/signed.apk" "$signed"
echo "Verified stable Closette KI signing certificate."
