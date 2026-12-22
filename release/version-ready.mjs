// Fails when the generated Android project carries another version than app.json. A folder left
// from an earlier prebuild keeps its old numbers: run `expo prebuild --platform android --clean`
// before a release build. Without an android/ folder there is nothing to compare.
import { existsSync, readFileSync } from "node:fs";

const file = (name) => new URL("../" + name, import.meta.url);
const { version, android } = JSON.parse(readFileSync(file("app.json"), "utf8")).expo;
const gradle = file("android/app/build.gradle");
const wanted = { versionCode: String(android.versionCode), versionName: version };

if (!existsSync(gradle)) {
  console.log(
    `app.json: ${version} (${android.versionCode}); no generated Android project to compare`,
  );
} else {
  const text = readFileSync(gradle, "utf8");
  const wrong = Object.entries(wanted).filter(([name, value]) => {
    const found = text.match(new RegExp(`^\\s*${name}\\s+"?([^"\\s]+)"?\\s*$`, "m"))?.[1];
    if (found !== value)
      console.error(`${name}: app.json has ${value}, android/app/build.gradle has ${found ?? "none"}`);
    return found !== value;
  });
  if (wrong.length) process.exit(1);
  console.log(`Android project matches app.json: ${version} (${android.versionCode})`);
}
