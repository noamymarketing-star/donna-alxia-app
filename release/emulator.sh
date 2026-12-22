#!/usr/bin/env bash
set -euo pipefail
# Runs the release build on an Android emulator, repeats the steps readers take and photographs
# every screen. The pictures are checked by eye before a release.
sdk="${ANDROID_HOME:?}"
tools="$sdk/cmdline-tools/latest/bin"
image="system-images;android-35;google_apis;x86_64"
app=com.donnaalxia.magazine
mkdir -p screenshots
sudo chmod 666 /dev/kvm
yes | "$tools/sdkmanager" --licenses >/dev/null 2>&1 || true
"$tools/sdkmanager" "emulator" "platform-tools" "$image" >/dev/null
# avdmanager and the emulator look for devices in different folders unless told where.
export ANDROID_AVD_HOME="$HOME/.android/avd"
mkdir -p "$ANDROID_AVD_HOME"
echo no | "$tools/avdmanager" create avd --force --name donna --package "$image" --device pixel_7
# A soft keyboard on screen, as on a phone.
sed -i '/^hw.keyboard/d' "$ANDROID_AVD_HOME/donna.avd/config.ini"
echo 'hw.keyboard = no' >> "$ANDROID_AVD_HOME/donna.avd/config.ini"
export PATH="$sdk/platform-tools:$sdk/emulator:$PATH"
emulator -avd donna -no-window -no-audio -no-boot-anim -no-snapshot -memory 3072 -gpu swiftshader_indirect \
  > screenshots/emulator.log 2>&1 &
# The log is kept also when a check fails: it says why the app stopped.
trap 'adb logcat -d > screenshots/logcat.txt 2>/dev/null || true; adb logcat -b crash -d > screenshots/crash.txt 2>/dev/null || true; tail -60 screenshots/crash.txt; adb emu kill >/dev/null 2>&1 || true' EXIT
timeout 120 adb wait-for-device || { tail -20 screenshots/emulator.log; exit 1; }
timeout 300 bash -c 'until [ "$(adb shell getprop sys.boot_completed | tr -d "\r")" = 1 ]; do sleep 3; done'
adb shell input keyevent 82
adb shell settings put global window_animation_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put secure show_ime_with_hard_keyboard 1
# On a slow machine the emulator's own home screen can stop responding, and its message covers
# the app. The app does not need that home screen, so it is switched off.
adb shell settings put global hide_error_dialogs 1
adb shell pm disable-user --user 0 com.google.android.apps.nexuslauncher || true
# The development certificate signs this test package only.
signer=$(ls -d "$sdk"/build-tools/* | sort -V | tail -1)/apksigner
"$signer" sign --ks android/app/debug.keystore --ks-pass pass:android --out test.apk \
  android/app/build/outputs/apk/release/app-release-unsigned.apk
adb install -r test.apk
adb logcat -c
snap() { adb exec-out screencap -p > "screenshots/$1.png"; }
open() { # open <link>: a cold start on that screen
  adb shell am force-stop $app
  adb shell am start -W -a android.intent.action.VIEW -d "$1" $app >/dev/null
  sleep "${2:-8}"
  clear_message
  adb shell pidof $app >/dev/null || { echo "The app is not running after $1"; return 1; }
}
find_text() { # find_text <label> [class]: the center of the element with that text or description
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 || true
  adb exec-out cat /sdcard/ui.xml > ui.xml
  python3 - "$@" <<'PY'
import re,sys
import xml.etree.ElementTree as T
want,kind=sys.argv[1],(sys.argv[2] if len(sys.argv)>2 else "")
try: root=T.parse("ui.xml")
except Exception: sys.exit(1)
for n in root.iter("node"):
    if want in (n.get("text"),n.get("content-desc"),n.get("hint")) and kind in n.get("class",""):
        a,b,c,d=map(int,re.findall(r"\d+",n.get("bounds")))
        if c>a and d-b>20: print((a+c)//2,(b+d)//2); break
else: sys.exit(1)
PY
}
clear_message() { # closes a system message that covers the app; stops the check if it stays
  local message at
  for try in 1 2 3 4 5; do
    message=$(adb shell dumpsys window windows | grep -oE "Application (Not Responding|Error): [A-Za-z0-9._]+" | head -1 || true)
    [ -n "$message" ] || return 0
    echo "On screen: $message"
    case "$message" in *"$app"*) return 1 ;; esac
    if at=$(find_text "Close app"); then adb shell input tap $at; fi
    sleep 3
  done
  echo "A system message still covers the app"
  return 1
}
tap() {
  local at
  for try in 1 2 3; do
    if at=$(find_text "$@"); then adb shell input tap $at; return 0; fi
    sleep 2
  done
  echo "::warning::Not on screen: $1"
  cp ui.xml "screenshots/missing-$(date +%s).xml" || true
}
screens() { # screens <prefix>
  open donnaalxia://magazine; snap "$1magazine"
  open donnaalxia://discover; snap "$1discover"
  open donnaalxia://article/42751; snap "$1article"
  open donnaalxia://routine; snap "$1routine"
  open donnaalxia://saved; snap "$1saved"
}
# Ads: an emulator is a test device, so Google serves it marked test ads only.
to_ad() { # to_ad <picture> [label]: scrolls down until an ad's label is on the upper half of the screen
  local at
  for step in $(seq 1 60); do
    if at=$(find_text "${2:-פרסומת}") && [ "${at#* }" -lt 1300 ]; then sleep 1; snap "$1"; return 0; fi
    adb shell input swipe 540 1700 540 1000 500; sleep 1
  done
  echo "::warning::Did not appear: $1"; snap "$1-missing"
}
ads_and_drawings() {
# The drawings inside an article that comes with the app.
open donnaalxia://article/42751; to_ad drawing "משיכות עיפרון עולות בתחילת הגבה, נוטות הצדה במרכז ומתקצרות לאורך הזנב"
open donnaalxia://article/42751; to_ad ad-article
for step in 1 2 3; do adb shell input swipe 540 1900 540 500 300; sleep 1; done
to_ad ad-article-end
open donnaalxia://magazine; to_ad ad-list
adb logcat -d | grep -iE " Ads +:|UserMessagingPlatform|GoogleMobileAds" | tail -60 > screenshots/ads-log.txt || true
}
# Reading: the cards of a table, a link to another article and back to the same place, and the same
# paragraph on top after the text grows. The first link comes from the site, the second is bundled.
reading_checks() {
  local step
  open donnaalxia://article/42906
  to_ad table "לק רגיל מול לק ג'ל"
  to_ad links "למה לק ג'ל מתקלף"
  tap "איך להסיר לק ג׳ל בבית"; sleep 6; snap linked
  tap "חזרה"; sleep 3; snap links-back
  tap "למה לק ג'ל מתקלף"; sleep 3; snap linked-bundled
  adb shell input keyevent 4; sleep 3; snap links-back-system
  tap "גודל הכתב"; sleep 1; snap size-before
  for step in 1 2 3; do tap "הגדלה"; done; sleep 2; snap size-after
  for step in 1 2 3; do tap "הקטנה"; done; sleep 2; snap size-again
  # A topic opens with its newest article: the picture right after the touch and the one seconds
  # later show the same cover story.
  open donnaalxia://magazine; tap "שיער"; snap topic-now; sleep 5; snap topic-later
}
# The form at the end of an article: with the keyboard open its button must stay above it, every time.
form_checks() { # form_checks <times>
  local time swipe covered=0
  for time in $(seq 1 "$1"); do
    open donnaalxia://article/42751
    for swipe in $(seq 1 40); do
      find_text "הוספה לשגרה" >/dev/null && break
      adb shell input swipe 540 1900 540 500 120; sleep 1
    done
    adb shell input swipe 540 1900 540 500 120; sleep 2
    tap "שלב מהכתבה" EditText; sleep 4
    if find_text "הוספה לשגרה" >/dev/null; then echo "Form $time: the button is above the keyboard"
    else echo "::warning::Form $time: the keyboard covers the button"; covered=1; snap "form-covered-$time"; fi
  done
  return $covered
}
# Android asks for 48 dp on each side of what a finger presses. Each "Target" line must say OK.
big() { # big <label>: the first element whose description starts with the label is 48 dp or more
  local density
  density=$(adb shell wm density | grep -oE "[0-9]+" | tail -1)
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 || true
  adb exec-out cat /sdcard/ui.xml > ui.xml
  python3 - "$1" "$density" <<'PY'
import re,sys
import xml.etree.ElementTree as T
want,density=sys.argv[1],int(sys.argv[2])
for n in T.parse("ui.xml").iter("node"):
    if n.get("content-desc","").startswith(want):
        a,b,c,d=map(int,re.findall(r"\d+",n.get("bounds")))
        w,h=(c-a)*160/density,(d-b)*160/density
        ok=min(w,h)>=47.5
        print(f"Target {'OK' if ok else 'TOO SMALL'}: {want} is {w:.0f}x{h:.0f} dp")
        sys.exit(0 if ok else 1)
print(f"Target MISSING: {want}"); sys.exit(1)
PY
}
touch_sizes() {
  local small=0 label
  open donnaalxia://magazine
  for label in "חיפוש" "מידע והגדרות" "הכול" "שמירת הכתבה" "לכל הנושאים"; do big "$label" || small=1; done
  open donnaalxia://article/42751
  for label in "חזרה" "גודל הכתב" "שיתוף כתבה"; do big "$label" || small=1; done
  open donnaalxia://routine
  # The evening step is on the evening list, which opens by itself only from 17:00.
  tap "ערב"; sleep 1
  for label in "בוקר" "ערב" "עריכה" "הסרת איפור"; do big "$label" || small=1; done
  return $small
}
# Reset, late in the run because it empties the app. The network is cut before the reset, so the app
# cannot fetch the site again: reset-magazine must show the cover that comes with the app, and
# reset-saved and reset-routine nothing saved and no step marked. These pictures are judged by eye.
reset_check() {
  open donnaalxia://magazine; tap "מידע והגדרות"; sleep 2
  for swipe in 1 2 3 4 5 6 7 8; do
    find_text "איפוס הנתונים האישיים" >/dev/null && break
    adb shell input swipe 540 1900 540 600 300; sleep 1
  done
  tap "איפוס הנתונים האישיים"; sleep 1; adb shell input swipe 540 1900 540 600 300; sleep 1
  adb shell cmd connectivity airplane-mode enable; sleep 3
  tap "מחיקה ואיפוס"; sleep 1; snap reset-done
  open donnaalxia://saved; snap reset-saved
  open donnaalxia://routine; snap reset-routine
  open donnaalxia://magazine; snap reset-magazine
  adb shell cmd connectivity airplane-mode disable
}
errors() { # the check fails if the app crashed or stopped responding
  adb logcat -d > screenshots/logcat.txt
  if grep -E "FATAL EXCEPTION|ANR in $app|ReactNativeJS.*(Error|Exception)" screenshots/logcat.txt; then
    echo "The app reported an error"; exit 1
  fi
}
# A -sample- tag looks only at how ads and drawings stand on the page, so it ends much sooner.
case "${GITHUB_REF_NAME:-}" in *-sample-*)
  adb shell cmd locale set-app-locales $app --user 0 --locales he-IL
  reading_checks; ads_and_drawings; errors; exit 0 ;;
# A -form- tag looks only at the form and the keyboard.
*-form-*)
  adb shell cmd locale set-app-locales $app --user 0 --locales he-IL
  form_checks 5; errors; exit 0 ;;
esac
# Most readers have a phone in Hebrew; the layout must be the same on a phone in English.
screens en-
adb shell cmd locale set-app-locales $app --user 0 --locales he-IL
screens he-
# A small or missing target fails the run at its end, so that the other checks still run.
small=0; touch_sizes || small=1
open donnaalxia://discover
tap "ציפורניים"; sleep 4; snap touch-topic-nails
open donnaalxia://discover
tap "לייף סטייל"; sleep 4; snap touch-topic-last
tap "הכול"; sleep 3; snap touch-topic-first
tap "מגזין"; sleep 3; snap touch-back-to-magazine
open donnaalxia://magazine
tap "חיפוש"; sleep 4; snap touch-search-focus
adb shell input text "a"; sleep 3; snap touch-search-typed
open donnaalxia://routine
tap "ערב"; sleep 1; tap "הסרת איפור"; sleep 1; snap touch-routine-done
tap "שם השלב" EditText; sleep 4; snap touch-routine-field
tap "הוספת שלב"; sleep 1; snap touch-routine-empty-keyboard
# From an article: scroll to its end, add a step, and return with the system back button.
open donnaalxia://article/42751
for swipe in $(seq 1 40); do
  find_text "הוספה לשגרה" >/dev/null && break
  adb shell input swipe 540 1900 540 500 120; sleep 1
done
adb shell input swipe 540 1900 540 500 120; sleep 2; snap touch-article-end
tap "שלב מהכתבה" EditText; sleep 4; snap touch-article-field
tap "הוספה לשגרה"; sleep 1; snap touch-article-empty-keyboard
sleep 3; adb shell input text "G"; sleep 2; snap touch-article-typed
tap "הוספה לשגרה"; sleep 1; snap touch-article-added
sleep 3; snap touch-article-after
adb shell input keyevent 4; sleep 3; snap touch-back
open donnaalxia://saved; snap touch-saved-by-step
tap "איך לצייר גבות בעיפרון שייראו טבעיות: שלב אחר שלב"; sleep 4; snap touch-article-resumed
reading_checks
ads_and_drawings
# Saved data survives a restart, and the app opens with no network.
adb shell cmd connectivity airplane-mode enable; sleep 3
open donnaalxia://magazine; snap offline-magazine
open donnaalxia://saved; snap offline-saved
open donnaalxia://routine; snap offline-routine
adb shell cmd connectivity airplane-mode disable
# A phone in dark mode, and large text.
adb shell cmd uimode night yes; sleep 2; screens dark-
adb shell cmd uimode night no
adb shell settings put system font_scale 1.5; sleep 2; screens large-
adb shell settings put system font_scale 1.0
reset_check
errors
form_checks 3
exit $small
