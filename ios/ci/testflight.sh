#!/bin/bash
# Archives the app, then lets Apple sign it (cloud signing with the App Store Connect key) and
# uploads it. Run from ios/ by .github/workflows/ios.yml.
set -euo pipefail
mkdir -p build
xcodegen generate
practice=; [ -n "${ASC_KEY_ID:-}" ] || practice=yes # no key: make the release build, send nothing
APPLE_TEAM_ID="${APPLE_TEAM_ID:-ABCDE12345}"
APPLE_TEAM_ID="$(printf %s "$APPLE_TEAM_ID" | tr -d '[:space:]')" # a pasted secret can carry a line break
if [ -z "$practice" ]; then
  key="$RUNNER_TEMP/AuthKey_$ASC_KEY_ID.p8"
  trap 'rm -f "$key"' EXIT
  (umask 077; printf '%s\n' "$ASC_KEY_P8" > "$key")
fi

xcodebuild -project Plus.xcodeproj -scheme Plus -configuration Release -destination 'generic/platform=iOS' \
  -archivePath build/Plus.xcarchive CURRENT_PROJECT_VERSION="$GITHUB_RUN_NUMBER" DEVELOPMENT_TEAM="$APPLE_TEAM_ID" AppIdentifierPrefix="$APPLE_TEAM_ID." \
  CODE_SIGNING_ALLOWED=NO archive | grep -E "error:|ARCHIVE" 

# Nothing is signed yet. Note on the app what it's allowed to use (Health, notifications), so the
# real signature below includes it.
app=build/Plus.xcarchive/Products/Applications/Plus.app
note() { # <bundle> [entitlements]
  if [ -f "${2:-}" ]; then
    sed "s/\$(AppIdentifierPrefix)/$APPLE_TEAM_ID./g" "$2" > build/now.entitlements
    codesign --force --sign - --entitlements build/now.entitlements "$1"
  else codesign --force --sign - "$1"; fi
}
note "$app/PlugIns/PlusWidgets.appex" build/Widgets.entitlements
watch="$app/Watch/PlusWatch.app"
if [ -d "$watch" ]; then
  if [ -d "$watch/PlugIns/PlusWatchWidgets.appex" ]; then note "$watch/PlugIns/PlusWatchWidgets.appex" build/WatchWidgets.entitlements; fi
  note "$watch" build/Watch.entitlements
fi
note "$app" build/App.entitlements

if [ -n "$practice" ]; then echo "Release build is fine; nothing sent."; exit 0; fi

cat > build/export.plist <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>upload</string>
  <key>signingStyle</key><string>automatic</string>
  <key>teamID</key><string>$APPLE_TEAM_ID</string>
  <key>testFlightInternalTestingOnly</key><false/>
</dict></plist>
PLIST
xcodebuild -exportArchive -archivePath build/Plus.xcarchive -exportOptionsPlist build/export.plist -exportPath build/out \
  -allowProvisioningUpdates -authenticationKeyPath "$key" -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID"
