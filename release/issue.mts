// Reads the articles that come with the app again from the site, with the app's own reader.
// Run after a change in how src/model.ts reads an article: npm run issue
import fs from "node:fs/promises";
import { Post, Story, feedURL, story } from "../src/model";

const file = new URL("../src/issue.json", import.meta.url);
const old: Story[] = JSON.parse(await fs.readFile(file, "utf8"));
const fresh: Story[] = [];
for (let i = 0; i < old.length; i += 12) {
  const ids = old.slice(i, i + 12).map((s) => s.id);
  const res = await fetch(feedURL(1, "", ids), {
    headers: { Accept: "application/json", "User-Agent": "DonnaAlxia/1.0 (catalog refresh)" },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw Error("HTTP " + res.status);
  for (const post of (await res.json()) as Post[]) {
    const s = story(post);
    if (s) fresh.push(s);
  }
}
// An article that left the site must be replaced by hand: screens and covers name these numbers.
const missing = old.filter((s) => !fresh.some((f) => f.id === s.id)).map((s) => s.id);
if (missing.length) throw Error("No longer on the site: " + missing.join(", "));
await fs.writeFile(file, JSON.stringify(old.map((s) => fresh.find((f) => f.id === s.id))));
console.log(fresh.length + " articles read again");
