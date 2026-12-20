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
# idb dumps the accessibility tree the way VoiceOver sees it. Optional: without it the
# screenshots still run.
ax=false
if brew tap facebook/fb >/dev/null 2>&1 && brew install facebook/fb/idb-companion >/dev/null 2>&1 \
  && { pipx install fb-idb >/dev/null 2>&1 || python3 -m pip install --user --break-system-packages fb-idb >/dev/null 2>&1; }; then
  export PATH="$HOME/.local/bin:$(python3 -c 'import site; print(site.USER_BASE)')/bin:$PATH"
  command -v idb >/dev/null && ax=true
fi
echo "Accessibility tree dump: $ax"
derived="$RUNNER_TEMP/donna-derived"
# Build before starting the simulator to leave memory for the compiler.
xcodebuild build -workspace ios/DonnaAlxia.xcworkspace -scheme DonnaAlxia \
  -sdk iphonesimulator -configuration Release -destination "id=$device" \
  -derivedDataPath "$derived" ONLY_ACTIVE_ARCH=YES ARCHS="$(uname -m)" CODE_SIGNING_ALLOWED=NO
xcrun simctl bootstatus "$device" -b
trap 'xcrun simctl shutdown "$device" || true' EXIT
xcrun simctl install "$device" "$derived/Build/Products/Release-iphonesimulator/DonnaAlxia.app"
xcrun simctl status_bar "$device" override --time '9:41' --batteryState charged --batteryLevel 100 || true
bundle=com.donnaalxia.magazine
# Each screen is opened by launching the app with -DonnaLink, which App.tsx reads at start.
# Opening a link with simctl openurl would stop at the system "Open in ...?" prompt.
shoot() { # shoot <file> <link>
  xcrun simctl terminate "$device" "$bundle" >/dev/null 2>&1 || true
  pid=$(xcrun simctl launch "$device" "$bundle" -AppleLanguages '(he)' -AppleLocale he_IL \
    -DonnaLink "$2" | awk '{print $NF}')
  start=$(date +%s)
  sleep 10
  kill -0 "$pid"
  xcrun simctl io "$device" screenshot "screenshots/$1.png"
  # A second picture ten seconds later tells a slow start from a screen that never draws.
  sleep 10
  kill -0 "$pid"
  xcrun simctl io "$device" screenshot "screenshots/late-$1.png"
  if $ax && $dump; then
    for try in 1 2 3; do
      idb ui describe-all --udid "$device" --json > "screenshots/ax-$1.json" 2> "screenshots/ax-$1.err" || true
      test "$(wc -c < "screenshots/ax-$1.json")" -gt 2000 && break
      sleep 3
    done
  fi
  xcrun simctl spawn "$device" log show --start "$(date -r "$start" '+%Y-%m-%d %H:%M:%S')" --style compact \
    --predicate 'process == "DonnaAlxia"' > "screenshots/log-$1.txt" 2>&1 || true
}
mkdir -p screenshots
dump=true
shoot magazine donnaalxia://magazine
shoot discover donnaalxia://discover
shoot article donnaalxia://article/42751
shoot routine donnaalxia://routine
sips -g pixelHeight -g pixelWidth screenshots/*.png
# Each screen must differ from the others; identical files mean a screen did not open.
test "$(shasum screenshots/magazine.png screenshots/discover.png screenshots/article.png screenshots/routine.png | awk '{print $1}' | sort -u | wc -l)" -eq 4
# Large text: with the reader's accessibility text size the magazine and an article must still
# open and lay out. These pictures are checked by eye before a release.
dump=false
xcrun simctl ui "$device" content_size accessibility-large
shoot large-magazine donnaalxia://magazine
shoot large-discover donnaalxia://discover
shoot large-article donnaalxia://article/42751
shoot large-routine donnaalxia://routine
xcrun simctl ui "$device" content_size large
# Dark appearance: every screen must stay readable with the system set to dark.
xcrun simctl ui "$device" appearance dark
shoot dark-magazine donnaalxia://magazine
shoot dark-discover donnaalxia://discover
shoot dark-article donnaalxia://article/42751
shoot dark-routine donnaalxia://routine
shoot dark-saved donnaalxia://saved
xcrun simctl ui "$device" appearance light
