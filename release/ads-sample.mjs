// For a check build only: puts Google's public sample AdMob ids in src/ads.json, so marked test ads
// always load and their place on the page can be seen. A new AdMob account can return no ad at all,
// also to test devices. release/ads-ready.mjs refuses these ids in a store build.
import { readFileSync, writeFileSync } from "node:fs";
const file = new URL("../src/ads.json", import.meta.url);
const ads = JSON.parse(readFileSync(file, "utf8"));
const google = "ca-app-pub-3940256099942544";
for (const [os, app, banner] of [
  ["android", "3347511713", "6300978111"],
  ["ios", "1458002511", "2934735716"],
])
  ads[os] = {
    app: `${google}~${app}`,
    article: `${google}/${banner}`,
    articleEnd: `${google}/${banner}`,
    list: `${google}/${banner}`,
  };
writeFileSync(file, JSON.stringify(ads, null, 2) + "\n");
console.log("Google's sample ads are in use: a check build only");
