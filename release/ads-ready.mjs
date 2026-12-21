// Stops a store build that still carries Google's sample AdMob ids: it would never earn or show
// real ads. Run it before a TestFlight upload and before signing an Android bundle.
import { readFileSync } from "node:fs";
const ads = JSON.parse(readFileSync(new URL("../src/ads.json", import.meta.url), "utf8"));
const bad = ["android", "ios"].flatMap((os) =>
  Object.entries(ads[os])
    .filter(([key, id]) =>
      id.includes("3940256099942544") ||
      !(key === "app" ? /^ca-app-pub-\d{16}~\d{10}$/ : /^ca-app-pub-\d{16}\/\d{10}$/).test(id))
    .map(([key]) => `${os}.${key}`));
if (bad.length) {
  console.error("AdMob ids still missing in src/ads.json: " + bad.join(", "));
  process.exit(1);
}
console.log("AdMob ids are set");
