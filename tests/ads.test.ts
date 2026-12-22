import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { adUnit, places } from "../src/adUnit";
import config from "../src/ads.json";

// TestIds itself imports react-native, so its banner units are read from the installed library.
const testIds = readFileSync(
  new URL("../node_modules/react-native-google-mobile-ads/src/TestIds.ts", import.meta.url),
  "utf8",
);
const sample = {
  android: testIds.match(/android: \{[^}]*?\bBANNER: '([^']+)'/)![1],
  ios: testIds.match(/ios: \{[^}]*?\bBANNER: '([^']+)'/)![1],
};
const systems = ["android", "ios"] as const;

test("a development build asks for Google's test unit in every place", () => {
  for (const os of systems)
    for (const place of places) {
      const unit = adUnit(place, config[os], sample[os], true);
      assert.equal(unit, sample[os]);
      assert.match(unit, /^ca-app-pub-3940256099942544\//);
      assert.notEqual(unit, config[os][place]);
    }
});

test("a release build asks for the unit of the place in ads.json", () => {
  for (const os of systems)
    for (const place of places)
      assert.equal(adUnit(place, config[os], sample[os], false), config[os][place]);
});

test("every place used on a page has a unit on both systems", () => {
  for (const os of systems)
    assert.deepEqual(Object.keys(config[os]).filter((k) => k !== "app").sort(), [...places].sort());
  const source = new URL("../src/", import.meta.url);
  // Named on the tag, or passed to the reader's adBox().
  const used = new Set(
    readdirSync(source)
      .filter((file) => file.endsWith(".tsx"))
      .flatMap((file) => [
        ...readFileSync(new URL(file, source), "utf8").matchAll(/(?:<Ad\b[^>]*?\bplace=|\badBox\()"(\w+)"/g),
      ])
      .map((found) => found[1]),
  );
  assert.deepEqual([...used].sort(), [...places].sort());
});

test("the banner on the page takes its unit from this choice", () => {
  const ads = readFileSync(new URL("../src/ads.tsx", import.meta.url), "utf8");
  assert.ok(ads.includes("unitId={adUnit(place, ids, TestIds.BANNER, __DEV__)}"));
});
