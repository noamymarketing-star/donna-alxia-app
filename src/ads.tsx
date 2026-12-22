import React, { useEffect, useRef, useState } from "react";
import { View, Text, Platform, useWindowDimensions } from "react-native";
import mobileAds, {
  AdsConsent,
  AdsConsentPrivacyOptionsRequirementStatus,
  BannerAd,
  BannerAdSize,
  MaxAdContentRating,
  TestIds,
} from "react-native-google-mobile-ads";
import config from "./ads.json";
import { adUnit, type Place } from "./adUnit";
import { small, center } from "./ui";

export type { Place };
const ids = Platform.OS === "ios" ? config.ios : config.android;

// Ads start when the first one is about to be needed, never while the app opens. Google's consent
// form comes first where the law asks for one (Europe, the UK); in Israel nothing is shown.
let started: Promise<boolean> | undefined;
function start() {
  started ??= (async () => {
    await AdsConsent.gatherConsent().catch(() => {});
    if (!(await AdsConsent.getConsentInfo()).canRequestAds) return false;
    await mobileAds().setRequestConfiguration({
      maxAdContentRating: MaxAdContentRating.PG,
      publisherPrivacyPersonalizationState: "disabled",
    });
    await mobileAds().initialize();
    return true;
  })()
    .catch(() => false)
    .then((ok) => {
      if (!ok) started = undefined; // Opened offline: the next ad tries again.
      return ok;
    });
  return started;
}

/** Tells the ads on a page that it scrolled. */
export type AdScroll = { watch: (look: () => void) => () => void; moved: () => void };
export function useAdScroll(): AdScroll {
  return useRef(
    (() => {
      const looks = new Set<() => void>();
      return {
        watch: (look: () => void) => {
          looks.add(look);
          return () => void looks.delete(look);
        },
        moved: () => looks.forEach((look) => look()),
      };
    })(),
  ).current;
}

// An ad takes no space until it has loaded, and takes it only while its place is still below the
// screen. So the text never jumps under the reader's eyes, and with no network or no ad to show
// the page looks as if there were no ad at all.
export function Ad({ place, scroll }: { place: Place; scroll: AdScroll }) {
  const box = useRef<React.ComponentRef<typeof View>>(null);
  const screen = useWindowDimensions().height;
  const [step, setStep] = useState<"far" | "loading" | "loaded" | "shown" | "none">("far");
  const look = () =>
    box.current?.measureInWindow((_x, y) => {
      // A page hidden behind an article measures as zero.
      if (!y) return;
      if (step === "far" && y > 0 && y < screen * 2.5) setStep("loading");
      if (step === "loaded" && y > screen) setStep("shown");
    });
  useEffect(() => {
    if (step !== "far" && step !== "loaded") return;
    look();
    return scroll.watch(look);
  }, [step, screen]);
  const [allowed, allow] = useState(false);
  useEffect(() => {
    if (step !== "loading" || allowed) return;
    let live = true;
    start().then((ok) => {
      if (live) ok ? allow(true) : setStep("none");
    });
    return () => {
      live = false;
    };
  }, [step, allowed]);
  if (step === "none") return null;
  const shown = step === "shown";
  return (
    <View
      ref={box}
      collapsable={false}
      onLayout={look}
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? "auto" : "no-hide-descendants"}
      style={
        shown
          ? { ...center, gap: 6, marginVertical: 22 }
          : { height: 0, overflow: "hidden", alignItems: "center" }
      }
    >
      <Text style={small}>פרסומת</Text>
      {allowed && (
        <View style={{ width: 300, height: 250 }}>
          <BannerAd
            unitId={adUnit(place, ids, TestIds.BANNER, __DEV__)}
            size={BannerAdSize.MEDIUM_RECTANGLE}
            requestOptions={{ requestNonPersonalizedAdsOnly: true }}
            onAdLoaded={() => setStep((now) => (now === "loading" ? "loaded" : now))}
            // A failed later refresh keeps the ad that is already on screen.
            onAdFailedToLoad={() => setStep((now) => (now === "loading" ? "none" : now))}
          />
        </View>
      )}
    </View>
  );
}

/** The action that reopens the consent form, only where the reader was asked for consent. */
export function useAdChoices() {
  const [required, setRequired] = useState(false);
  useEffect(() => {
    let live = true;
    AdsConsent.getConsentInfo()
      .then((info) => {
        if (live)
          setRequired(
            info.privacyOptionsRequirementStatus ===
              AdsConsentPrivacyOptionsRequirementStatus.REQUIRED,
          );
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return required ? () => void AdsConsent.showPrivacyOptionsForm().catch(() => {}) : undefined;
}
