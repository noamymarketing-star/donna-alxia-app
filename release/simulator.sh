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
if [ "$(uname -m)" = x86_64 ]; then
  # Current idb is built for arm Macs only; this older one also runs on the Intel machines.
  mkdir -p "$RUNNER_TEMP/idb" && curl -fsSL https://github.com/facebook/idb/releases/download/v1.1.8/idb-companion.universal.tar.gz \
    | tar xz -C "$RUNNER_TEMP/idb" || true
  companion=$(find "$RUNNER_TEMP/idb" -type f -name idb_companion | head -1)
  { pipx install fb-idb==1.1.7 || python3 -m pip install --user --break-system-packages fb-idb==1.1.7; } >/dev/null 2>&1 || true
  export PATH="$(dirname "${companion:-/none}"):$HOME/.local/bin:$(python3 -c 'import site; print(site.USER_BASE)')/bin:$PATH"
  # That idb expects Python to open an event loop by itself, which Python 3.14 no longer does.
  if [ -n "$companion" ] && command -v idb >/dev/null; then
    python=$(head -1 "$(command -v idb)" | sed -E 's/^#! *//; s/ .*//')
    printf '#!/usr/bin/env bash\nexec "%s" -c "import asyncio,sys; asyncio.set_event_loop(asyncio.new_event_loop()); from idb.cli.main import main; sys.exit(main())" "$@"\n' \
      "$python" > "$RUNNER_TEMP/idb/idb"
    chmod +x "$RUNNER_TEMP/idb/idb"
    export PATH="$RUNNER_TEMP/idb:$PATH"
    ax=true
  fi
elif brew tap facebook/fb >/dev/null 2>&1 && brew install facebook/fb/idb-companion >/dev/null 2>&1 \
  && { pipx install fb-idb >/dev/null 2>&1 || python3 -m pip install --user --break-system-packages fb-idb >/dev/null 2>&1; }; then
  export PATH="$HOME/.local/bin:$(python3 -c 'import site; print(site.USER_BASE)')/bin:$PATH"
  command -v idb >/dev/null && ax=true
fi
echo "Accessibility tree dump: $ax"
derived="$RUNNER_TEMP/donna-derived"
built="simulator-app/DonnaAlxia.app"
# Build before starting the simulator to leave memory for the compiler. The workflow keeps the
# finished app, so repeating the checks on the same source skips the build.
if [ ! -d "$built" ]; then
xcodebuild build -workspace ios/DonnaAlxia.xcworkspace -scheme DonnaAlxia \
  -sdk iphonesimulator -configuration Release -destination "id=$device" \
  -derivedDataPath "$derived" ONLY_ACTIVE_ARCH=YES ARCHS="$(uname -m)" CODE_SIGNING_ALLOWED=NO
mkdir -p simulator-app
ditto "$derived/Build/Products/Release-iphonesimulator/DonnaAlxia.app" "$built"
fi
xcrun simctl bootstatus "$device" -b
trap 'xcrun simctl shutdown "$device" || true' EXIT
# Say at once when idb cannot reach the simulator, instead of failing at every touch.
if $ax && ! idb ui describe-all --udid "$device" --json > /dev/null 2> screenshots-idb.err; then
  sleep 10
  idb ui describe-all --udid "$device" --json > /dev/null 2> screenshots-idb.err || {
    ax=false; echo "::warning::No touch checks: $(tail -1 screenshots-idb.err)"; }
fi
xcrun simctl install "$device" "$built"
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
# A -sample- tag looks only at how ads and drawings stand on the page, so it ends much sooner.
sample=false
case "${GITHUB_REF_NAME:-}" in *-sample-*) sample=true ;; esac
if ! $sample; then
shoot magazine donnaalxia://magazine
shoot discover donnaalxia://discover
shoot article donnaalxia://article/42751
shoot routine donnaalxia://routine
fi
# Touch checks: the reader's own steps on a real iPhone, with an English keyboard. These pictures
# are checked by eye before a release. The two key positions fit the 402x874 iPhone 17 Pro.
globe="42 833"; letter_g="201 664"
xcrun simctl spawn "$device" defaults write com.apple.keyboard.preferences \
  DidShowContinuousPathIntroduction -bool true || true
find_label() { # find_label <label> <type or any> <lowest y allowed>: prints the center of the element
  idb ui describe-all --udid "$device" --json 2>/dev/null | python3 -c '
import json,sys
label,kind,low=sys.argv[1],sys.argv[2],float(sys.argv[3])
for e in json.load(sys.stdin):
    f=e.get("frame") or {}
    if e.get("AXLabel")==label and kind in ("any",e.get("type")) and 60<f["y"] and f["y"]+f["height"]<low:
        print(round(f["x"]+f["width"]/2),round(f["y"]+f["height"]/2)); break
else: sys.exit(1)' "$@"
}
tap() { # tap <label> <type> [lowest y]
  local at
  for try in 1 2 3 4; do
    if at=$(find_label "$1" "$2" "${3:-874}"); then
      idb ui tap --udid "$device" $at
      return 0
    fi
    sleep 2
  done
  echo "Not on screen: $1"
  return 1
}
snap() { xcrun simctl io "$device" screenshot "screenshots/touch-$1.png"; }
open_app() {
  xcrun simctl terminate "$device" "$bundle" >/dev/null 2>&1 || true
  xcrun simctl launch "$device" "$bundle" -AppleLanguages '(he)' -AppleLocale he_IL -DonnaLink "$1" >/dev/null
  sleep 10
}
touch_checks() {
  # The chosen topic must be fully visible in the bar: the fourth, the last and the first one.
  open_app donnaalxia://discover
  tap "ציפורניים" Button; sleep 4; snap topic-nails
  tap "מגזין" Button; sleep 1; snap back-to-magazine
  # A film of leaving the magazine and coming back: its pictures must not blink on the return.
  sleep 3
  xcrun simctl io "$device" recordVideo --codec h264 --force screenshots/touch-return.mp4 &
  local film=$!
  sleep 3; tap "גילוי" Button; sleep 3; tap "מגזין" Button; sleep 3
  kill -INT "$film"; wait "$film" || true
  open_app donnaalxia://discover
  tap "לייף סטייל" Button; sleep 4; snap topic-last
  # An empty focused field keeps its cursor and placeholder on the right.
  open_app donnaalxia://magazine
  tap "חיפוש" Button; sleep 4; snap search-focus
  idb ui tap --udid "$device" $globe; sleep 2; snap search-english
  open_app donnaalxia://routine
  tap "שם השלב" TextField; sleep 4; snap routine-field
  # Adding a step from an article: the message must not hide behind the keyboard.
  open_app donnaalxia://article/42751
  for swipe in $(seq 1 40); do
    find_label "הוספה לשגרה" Button 860 >/dev/null && break
    idb ui swipe --udid "$device" --duration 0.12 200 700 200 180
    sleep 1
  done
  sleep 2; snap article-end
  tap "הוספה לשגרה" Button; snap article-empty
  tap "שלב מהכתבה" TextField; sleep 3; snap article-field
  tap "הוספה לשגרה" Button 560; snap article-empty-keyboard
  sleep 3
  idb ui tap --udid "$device" $letter_g; sleep 2; snap article-typed
  tap "הוספה לשגרה" Button 560; sleep 1; snap article-added
}
# Ads: the simulator is a test device, so Google serves it marked test ads only.
ad_checks() { # ad_checks [prefix of the pictures]
  local page
  for page in "article donnaalxia://article/42751" "list donnaalxia://magazine"; do
    open_app "${page#* }"
    for step in $(seq 1 60); do
      find_label "פרסומת" StaticText 560 >/dev/null && break
      idb ui swipe --udid "$device" --duration 0.5 200 640 200 330
      sleep 2
    done
    sleep 2; snap "${1:-}ad-${page%% *}"
  done
}
# The drawings inside an article that comes with the app.
drawing_check() {
  open_app donnaalxia://article/42751
  for step in $(seq 1 40); do
    find_label "משיכות עיפרון עולות בתחילת הגבה, נוטות הצדה במרכז ומתקצרות לאורך הזנב" Image 700 >/dev/null && break
    idb ui swipe --udid "$device" --duration 0.5 200 640 200 330
    sleep 1
  done
  sleep 1; snap drawing
}
# Reading: the cards of a table, a link to another article and back to the same place, and the same
# paragraph on top after the text grows. The first link comes from the site, the second is bundled.
reading_checks() { # reading_checks [prefix of the pictures]
  open_app donnaalxia://article/42906
  local step
  for step in $(seq 1 60); do
    find_label "לק רגיל מול לק ג'ל" Heading 420 >/dev/null && break
    idb ui swipe --udid "$device" --duration 0.5 200 640 200 330
    sleep 1
  done
  sleep 1; snap "${1:-}table"
  find_label "לק רגיל מול לק ג'ל" Heading 874 >/dev/null || return 1
  for step in $(seq 1 20); do
    find_label "למה לק ג'ל מתקלף" any 700 >/dev/null && break
    idb ui swipe --udid "$device" --duration 0.5 200 640 200 330
    sleep 1
  done
  sleep 1; snap "${1:-}links"
  # What VoiceOver receives for the cards and the links.
  idb ui describe-all --udid "$device" --json > "screenshots/ax-${1:-}reading.json" 2>/dev/null || true
  tap "איך להסיר לק ג׳ל בבית" any; sleep 6; snap "${1:-}linked"
  tap "חזרה" Button; sleep 3; snap "${1:-}links-back"
  tap "למה לק ג'ל מתקלף" any; sleep 3; snap "${1:-}linked-bundled"
  tap "חזרה" Button; sleep 3
  tap "גודל הכתב" Button; sleep 1; snap "${1:-}size-before"
  tap "הגדלה" Button; tap "הגדלה" Button; tap "הגדלה" Button; sleep 2; snap "${1:-}size-after"
  tap "הקטנה" Button; tap "הקטנה" Button; tap "הקטנה" Button; sleep 2; snap "${1:-}size-again"
}
# A film of choosing a topic: its cover story must not change after it appears.
topic_film() {
  open_app donnaalxia://magazine
  xcrun simctl io "$device" recordVideo --codec h264 --force screenshots/touch-topic.mp4 &
  local film=$!
  sleep 3; tap "איפור" Button; sleep 5
  kill -INT "$film"; wait "$film" || true
}
if $ax; then drawing_check || echo "::warning::The drawing check stopped early"; fi
if $sample; then
  $ax || { echo "No touches on this machine"; exit 1; }
  reading_checks || echo "::warning::The reading check stopped early"
  ad_checks || echo "::warning::The ad check stopped early"
  topic_film || echo "::warning::The topic film stopped early"
  xcrun simctl ui "$device" appearance dark
  reading_checks dark- || echo "::warning::The dark reading check stopped early"
  ad_checks dark- || echo "::warning::The dark ad check stopped early"
  xcrun simctl ui "$device" appearance light
  touch_checks || echo "::warning::A touch check stopped early"
  exit 0
fi
if $ax; then touch_checks || echo "::warning::A touch check stopped early"; fi
if $ax; then reading_checks || echo "::warning::The reading check stopped early"; fi
if $ax; then ad_checks || echo "::warning::The ad check stopped early"; fi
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
