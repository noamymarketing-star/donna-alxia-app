#!/usr/bin/env bash
set -euo pipefail
# App Store Connect requires the medium Dynamic Island display.
# Select a Pro Max instead with a donna-preview-large-* tag.
device=$(xcrun simctl list devices available -j | python3 -c '
import sys,json,re,os
ds=json.load(sys.stdin)["devices"]
large=os.environ.get("GITHUB_REF_NAME","").startswith("donna-preview-large-")
names=["iPhone "+str(model)+(" Pro Max" if large else " Pro") for model in (14,15,16,17)]
choices=[(tuple(map(int,re.findall(r"\d+",runtime))), d["name"],d["udid"]) for runtime,devices in ds.items() for d in devices if "iOS" in runtime and d["name"] in names]
if not choices:
    sys.exit("No supported iPhone simulator found")
print("Chosen iPhone:",max(choices)[1],file=sys.stderr)
print(max(choices)[-1])')
echo "Using simulator $device"
derived="$RUNNER_TEMP/donna-derived"
# Build before starting the simulator to leave memory for the compiler.
xcodebuild build -workspace ios/DonnaAlxia.xcworkspace -scheme DonnaAlxia \
  -sdk iphonesimulator -configuration Release -destination "id=$device" \
  -derivedDataPath "$derived" ONLY_ACTIVE_ARCH=YES ARCHS="$(uname -m)" CODE_SIGNING_ALLOWED=NO
# Approve the app's own link scheme in advance, so opening donnaalxia:// links does not stop
# at the system "Open in ...?" dialog and every screenshot shows the screen it names.
prefs="$HOME/Library/Developer/CoreSimulator/Devices/$device/data/Library/Preferences"
mkdir -p "$prefs"
defaults write "$prefs/com.apple.launchservices.schemeapproval.plist" \
  "com.apple.CoreSimulator.CoreSimulatorBridge-->donnaalxia" -string com.donnaalxia.magazine
xcrun simctl bootstatus "$device" -b
trap 'xcrun simctl shutdown "$device" || true' EXIT
xcrun simctl install "$device" "$derived/Build/Products/Release-iphonesimulator/DonnaAlxia.app"
xcrun simctl status_bar "$device" override --time '9:41' --batteryState charged --batteryLevel 100 || true
bundle=com.donnaalxia.magazine
pid=$(xcrun simctl launch "$device" "$bundle" -AppleLanguages '(he)' -AppleLocale he_IL | awk '{print $NF}')
sleep 9
kill -0 "$pid"
mkdir -p screenshots
xcrun simctl io "$device" screenshot screenshots/magazine.png
for screen in discover article/42751 routine; do
  xcrun simctl openurl "$device" "donnaalxia://$screen"
  sleep 6
  kill -0 "$pid"
  xcrun simctl io "$device" screenshot "screenshots/${screen%/*}.png"
done
sips -g pixelHeight -g pixelWidth screenshots/*.png
# Each screen must differ from the others; identical files mean a link did not open.
test "$(shasum screenshots/*.png | awk '{print $1}' | sort -u | wc -l)" -eq 4
# Large text: with the reader's accessibility text size the magazine and an article must still
# open and lay out. These two pictures are checked by eye before a release.
xcrun simctl ui "$device" content_size accessibility-large
xcrun simctl terminate "$device" "$bundle" || true
pid=$(xcrun simctl launch "$device" "$bundle" -AppleLanguages '(he)' -AppleLocale he_IL | awk '{print $NF}')
sleep 9
kill -0 "$pid"
xcrun simctl io "$device" screenshot screenshots/large-magazine.png
xcrun simctl openurl "$device" "donnaalxia://article/42751"
sleep 6
kill -0 "$pid"
xcrun simctl io "$device" screenshot screenshots/large-article.png
xcrun simctl ui "$device" content_size large
