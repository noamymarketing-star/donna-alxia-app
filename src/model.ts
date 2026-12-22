import { parseDocument } from "htmlparser2";
import { decodeHTML } from "entities";
import catalog from "./catalog.json";
import catalogInfo from "./catalog-date.json";

export const site = "https://blogs.donnaalxia.com";
// Newest publish date and newest edit time (site time) in the bundled catalog. The app asks the
// site only for posts published or changed after them, so new articles become searchable alone.
export const catalogAsOf: { date: string; modified: string } = catalogInfo;
export const topics = [
  {
    name: "טיפוח פנים",
    ids: [458, 459, 460, 461, 462, 487, 488, 474, 475],
    cover: 42822,
  },
  {
    name: "איפור",
    ids: [451, 452, 453, 454, 455, 456, 457, 481, 491],
    cover: 42627,
  },
  { name: "שיער", ids: [463, 465, 466, 467, 480, 486], cover: 42741 },
  { name: "ציפורניים", ids: [472, 473], cover: 42906 },
  { name: "טיפוח הגוף", ids: [468, 469, 471, 482, 508], cover: 40741 },
  { name: "לייף סטייל", ids: [476, 477, 478, 479, 485], cover: 40723 },
];
// Category id -> parent id, learned from the site. A category the editors add later is
// filed under the topic of its nearest known ancestor, with no app update.
const parents = new Map<number, number>();
export function learnParents(rows: { id: number; parent: number }[]) {
  for (const { id, parent } of rows)
    if (Number.isInteger(id) && Number.isInteger(parent) && id !== parent)
      parents.set(id, parent);
}
function knownTopic(category: number) {
  let id: number | undefined = category;
  for (let depth = 0; id && depth < 8; depth++) {
    const hit = topics.find((t) => t.ids.includes(id!));
    if (hit) return hit.name;
    id = parents.get(id);
  }
}
export function topicOf(categories: number[] = []) {
  for (const id of categories) {
    const name = knownTopic(id);
    if (name) return name;
  }
  return "לייף סטייל";
}
export function topicIds(name: string) {
  const group = topics.find((t) => t.name === name);
  if (!group) return [];
  const ids = new Set(group.ids);
  for (const id of parents.keys()) if (knownTopic(id) === name) ids.add(id);
  return [...ids].sort((a, b) => a - b);
}
// Words of the text that lead somewhere: from the character `at` up to `to`.
export type Link = { at: number; to: number; url: string };
export type Words = { text: string; links?: Link[] };
export type Block = Words & {
  kind: "title" | "para" | "item" | "table" | "photo" | "drawing";
  // One row of a table: its cells, and the names of the columns.
  cells?: Words[];
  heads?: string[];
  src?: string;
  // A drawing from the article itself: its SVG, width / height, and the names under its parts.
  svg?: string;
  ratio?: number;
  labels?: string[];
};
// Where an ad may stand inside an article: before the heading nearest to its middle, so it never
// splits a thought, a list or a table. Short articles, and articles without a heading there, get none.
export function adSpot(blocks: Block[]): number {
  const total = blocks.reduce((sum, b) => sum + b.text.length, 0);
  if (total < 2000) return -1;
  let best = -1,
    distance = 0.2,
    before = 0;
  blocks.forEach((b, i) => {
    const away = Math.abs(before / total - 0.5);
    if (b.kind === "title" && blocks[i - 1]?.kind !== "title" && away < distance) {
      best = i;
      distance = away;
    }
    before += b.text.length;
  });
  return best;
}
// How far the reader is in an article, from 0 to 1, without counting the ads. An ad may be there on
// one visit and missing on the next, so a place that counted it would lead to another paragraph.
// `room` is the height that can be scrolled, `ads` are the places the ads take on the page.
export type Box = { y: number; height: number };
export function placeOf(offset: number, room: number, ads: Box[]) {
  const all = ads.reduce((sum, a) => sum + a.height, 0);
  const above = ads.reduce((sum, a) => sum + Math.min(a.height, Math.max(0, offset - a.y)), 0);
  return room > all ? Math.min(1, Math.max(0, (offset - above) / (room - all))) : 0;
}
export function offsetOf(place: number, room: number, ads: Box[]) {
  let y = place * (room - ads.reduce((sum, a) => sum + a.height, 0));
  for (const a of [...ads].sort((a, b) => a.y - b.y)) if (a.height && a.y < y) y += a.height;
  return Math.max(0, Math.min(room, y));
}
export type Story = {
  id: number;
  title: string;
  url: string;
  topic: string;
  date: string;
  author: string;
  image?: string;
  // Smaller copies WordPress already keeps of the cover: ~300px for list rows, 768px for cards.
  thumb?: string;
  wide?: string;
  blocks: Block[];
  minutes: number;
};
export type Post = {
  id: number;
  title: { rendered: string };
  link: string;
  categories: number[];
  date: string;
  content: { rendered: string; protected?: boolean };
  yoast_head_json?: {
    author?: string;
    og_image?: { url: string; width?: number; height?: number }[];
  };
};
// WordPress names a resized copy file-WxH.ext, scaled to fit the box and never enlarged.
export function resized(
  url: string | undefined,
  width: number | undefined,
  height: number | undefined,
  maxW: number,
  maxH = 0,
) {
  if (!url || !width || !height || /-\d+x\d+\.[a-z0-9]+$/i.test(url)) return;
  const ratio = Math.min(maxW / width, maxH ? maxH / height : Infinity);
  if (!(ratio < 1)) return;
  const w = Math.round(width * ratio),
    h = Math.round(height * ratio);
  return url.replace(/(\.[a-z0-9]+)$/i, `-${w}x${h}$1`);
}
// The same picture in any of its sizes: photo-768x512.webp and photo.webp are one image.
export const original = (url: string) => url.replace(/-\d+x\d+(\.[a-z0-9]+)$/i, "$1");
// From a srcset, the smallest copy that still fills a phone-width column (>= 700px).
export function fromSrcset(srcset?: string) {
  const options = (srcset || "")
    .split(",")
    .map((part) => part.trim().split(/\s+/))
    .map(([url, w]) => ({ url, w: Number(w?.replace(/w$/, "")) }))
    .filter((o) => o.url && o.w > 0)
    .sort((a, b) => a.w - b.w);
  return (options.find((o) => o.w >= 700) ?? options[options.length - 1])?.url;
}
function clean(s: string) {
  return s.replace(/[\s\u200b]+/g, " ").trim();
}
function allowed(s?: string) {
  return s?.startsWith(site + "/") ? s : undefined;
}
// Where a link in an article may lead: secure pages only. Paid links stay plain words, because
// Amazon allows them only on the sites that were registered with it.
export function address(href = "", rel = "") {
  const url = href.trim().replace(/^\/(?!\/)/, site + "/");
  const host = /^https:\/\/([^/?#:@\s]+)(?:[/?#]|$)/i.exec(url)?.[1].toLowerCase();
  if (!host || /\s/.test(url) || /\bsponsored\b/i.test(rel)) return;
  return /(^|\.)(amzn\.\w+|amazon\.[\w.]+)$/.test(host) ? undefined : url;
}
// A link to the shop says it came from the app, so the shop's own statistics can tell. Only the
// shop's host is tagged. The blog's articles already name the blog as the source of their shop
// links, so that value is replaced. A link that names any other source is left as it is.
export function fromApp(url: string) {
  const parts = /^(https?:\/\/www\.donnaalxia\.com(?![^/?#])[^?#\s]*)(\?[^#\s]*)?(#\S*)?$/i.exec(url);
  if (!parts) return url;
  const [, page, query = "", fragment = ""] = parts;
  const pairs = query.slice(1).split("&");
  // A name may come percent-encoded ("utm%5Fsource"); the shop's server reads it as the same name.
  const is = (name: string) => (pair: string) => {
    let key = pair.split("=")[0];
    try {
      key = decodeURIComponent(key);
    } catch {
      // a broken escape: the name is compared as it is written
    }
    return key.toLowerCase() === name;
  };
  const sources = pairs.filter(is("utm_source"));
  const hasMedium = pairs.some(is("utm_medium"));
  const add = (to: string, tag: string) =>
    `${to}${!to ? "?" : /[?&]$/.test(to) ? "" : "&"}${tag}`;
  if (!sources.length) {
    const tag = hasMedium ? "utm_source=donna-app" : "utm_source=donna-app&utm_medium=app";
    return page + add(query, tag) + fragment;
  }
  if (sources.length > 1 || sources[0] !== "utm_source=blogs.donnaalxia.com") return url;
  const swapped = `?${pairs
    .map((pair) =>
      is("utm_source")(pair)
        ? "utm_source=donna-app"
        : is("utm_medium")(pair)
          ? "utm_medium=app"
          : pair,
    )
    .join("&")}`;
  return page + (hasMedium ? swapped : add(swapped, "utm_medium=app")) + fragment;
}
// While a text is put together, two private characters mark where each link starts and ends.
const OPEN = "\ue000",
  CLOSE = "\ue001";
function unmark(marked: string, urls: string[]): Words {
  const links: Link[] = [];
  let text = "",
    space = false,
    at = -1,
    next = 0;
  // Some articles have a stray space before a comma or a full stop.
  const tidy = marked.replace(/[\s\u200b]+(?=\ue001?[,.;:!?](?:[\s\ue001]|$))/g, "");
  for (const c of tidy) {
    if (c === OPEN) at = -2;
    else if (c === CLOSE) {
      if (at >= 0) links.push({ at, to: text.length, url: urls[next] });
      at = -1;
      next++;
    } else if (/[\s\u200b]/.test(c)) space = text !== "";
    else {
      if (space) text += " ";
      space = false;
      if (at === -2) at = text.length;
      text += c;
    }
  }
  return links.length ? { text, links } : { text };
}
function photo(s?: string) {
  return s?.startsWith(site + "/wp-content/uploads/") && !s.includes("cropped-")
    ? s
    : undefined;
}
// Only plain shapes and words are drawn. Anything else in an SVG (scripts, links, pictures from
// elsewhere, style sheets) and small icons leave the drawing out.
const shapes =
  /^(svg|g|path|circle|ellipse|rect|line|polyline|polygon|text|tspan|defs|stop|linearGradient|radialGradient|clipPath)$/;
export function drawing(source: string, label: string): Block | undefined {
  // Words in a drawing use the app's own font.
  const svg = source
    .replace(/<!--[\s\S]*?-->|<(title|desc)\b[^>]*>[\s\S]*?<\/\1>/g, "")
    .replace(/\sfont-family="[^"]*"/g, "");
  const open = /^<svg\b[^>]*>/.exec(svg)?.[0];
  const box = /\sviewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*"/.exec(open ?? "");
  const width = Number(box?.[1]),
    height = Number(box?.[2]);
  if (!open || !label || !(width >= 200) || !(height > 0) || svg.length > 40000) return;
  if (!(width / height > 0.4 && width / height < 8) || !svg.endsWith("</svg>")) return;
  if ([...svg.matchAll(/<([a-zA-Z][\w:-]*)/g)].some((m) => !shapes.test(m[1]))) return;
  if (/\son\w+=|href=|url\((?!["']?#)/i.test(svg)) return;
  // The page sizes the drawing itself; the app does it here.
  const root = open.replace(
    /\s(?:width|height|style|class|id|role|focusable|tabindex|direction|dir|xmlns(?::\w+)?|aria-[\w-]+)="[^"]*"/g,
    "",
  );
  return {
    kind: "drawing",
    text: label,
    svg: root + svg.slice(open.length),
    ratio: Math.round((width / height) * 1000) / 1000,
  };
}
export function story(raw: Post): Story | null {
  if (
    !Number.isInteger(raw?.id) ||
    !raw.title?.rendered ||
    !allowed(raw.link) ||
    raw.content?.protected ||
    !raw.content?.rendered ||
    raw.content.rendered.length > 500000
  )
    return null;
  const title = clean(decodeHTML(raw.title.rendered.replace(/<[^>]+>/g, "")));
  const blocks: Block[] = [];
  const root = parseDocument(raw.content.rendered, {
    withStartIndices: true,
    withEndIndices: true,
  });
  type Child = (typeof root.children)[number];
  const ignore =
    /^(script|style|iframe|noscript|nav|button|form|input|svg|audio|video|figcaption|template)$/;
  const inline =
    /^(a|abbr|b|bdi|bdo|br|cite|code|del|em|font|i|ins|mark|q|s|small|span|strong|sub|sup|time|u)$/;
  // Words and links that stand side by side are one sentence, also when no <p> holds them.
  const flows = (n: Child): boolean =>
    n.type === "text" ||
    n.type === "comment" ||
    ("attribs" in n &&
      (/^(script|style|noscript|template)$/.test(n.name) ||
        (inline.test(n.name) && n.children.every(flows))));
  // The words of an element. With `urls` its links are marked too, and their addresses kept there.
  function plain(n: Child, urls?: string[]): string {
    if (n.type === "text") return n.data.replace(/[\ue000\ue001]/g, "");
    if (!("attribs" in n) || ignore.test(n.name)) return "";
    if (n.name === "br") return " ";
    const url = urls && n.name === "a" ? address(n.attribs.href, n.attribs.rel) : undefined;
    if (url) urls!.push(url);
    const t = n.children.map((c) => plain(c, url ? undefined : urls)).join("");
    if (url) return OPEN + t + CLOSE;
    // Only a paragraph, a cell or another box parts words; bold text and links do not.
    return inline.test(n.name) ? t : " " + t + " ";
  }
  function said(nodes: Child[]): Words {
    const urls: string[] = [];
    return unmark(nodes.map((n) => plain(n, urls)).join(""), urls);
  }
  function tableRows(n: Child): Child[] {
    if (!("attribs" in n)) return [];
    if (n.name === "tr") return [n];
    return n.children.filter((c) => !("attribs" in c && c.name === "table")).flatMap(tableRows);
  }
  // Every row stands alone on a phone, so it carries the names of the columns with it.
  function table(rows: Child[]) {
    const cells = rows.map((r) =>
      "attribs" in r ? r.children.filter((c) => "attribs" in c && /^t[dh]$/.test(c.name)) : [],
    );
    const top = cells.length > 1 && cells[0].every((c) => "attribs" in c && c.name === "th");
    const heads = top ? cells[0].map((c) => clean(plain(c))) : undefined;
    for (const line of top ? cells.slice(1) : cells) {
      const parts = line.map((c) => said([c]));
      const text = parts.map((c) => c.text).filter(Boolean).join("  ·  ");
      if (text) blocks.push({ kind: "table", text, cells: parts, ...(heads && { heads }) });
    }
  }
  const og = raw.yoast_head_json?.og_image?.[0];
  let image = photo(og?.url);
  const thumb = photo(resized(image, og?.width, og?.height, 300, 300));
  const wide = photo(resized(image, og?.width, og?.height, 768));
  function walkAll(nodes: Child[]) {
    let words: Child[] = [];
    const end = () => {
      const t = said(words);
      if (t.text) blocks.push({ kind: "para", ...t });
      words = [];
    };
    for (const n of nodes) {
      const element = "attribs" in n ? n : undefined;
      if (element?.name === "br") end();
      else if (!flows(n)) {
        end();
        walk(n);
      } else if (element?.attribs["aria-hidden"] !== "true") words.push(n);
    }
    end();
  }
  // The row of short names under a drawing, one under each of its parts.
  function labels(n: Child) {
    const last = blocks[blocks.length - 1];
    if (!("attribs" in n) || last?.kind !== "drawing" || last.labels) return false;
    if (!/display:\s*(flex|grid)/.test(n.attribs.style || "") || !n.children.every(flows)) return false;
    const names = n.children.map((c) => clean(plain(c))).filter(Boolean);
    if (names.length < 2 || names.length > 5 || names.some((name) => name.length > 40)) return false;
    last.labels = names;
    return true;
  }
  function walk(n: Child) {
    if (!("attribs" in n) || labels(n)) return;
    if (n.name === "svg" && n.attribs["aria-hidden"] !== "true") {
      const source = raw.content.rendered.slice(n.startIndex!, n.endIndex! + 1);
      const art = drawing(source, clean(n.attribs["aria-label"] || ""));
      if (art) blocks.push(art);
      return;
    }
    if (n.name === "figcaption" && blocks[blocks.length - 1]?.kind === "drawing") {
      const t = said(n.children);
      if (t.text) blocks.push({ kind: "para", ...t });
      return;
    }
    if (ignore.test(n.name) || n.attribs["aria-hidden"] === "true") return;
    if (n.name === "img") {
      const src = photo(fromSrcset(n.attribs.srcset)) ?? photo(n.attribs.src);
      if (!image) image = src;
      else if (
        src &&
        original(src) !== original(image) &&
        !blocks.some((b) => b.src && original(b.src) === original(src)) &&
        blocks.length > 0
      )
        blocks.push({ kind: "photo", text: clean(n.attribs.alt || ""), src });
      return;
    }
    if (/^(table|tbody|tr)$/.test(n.name)) {
      n.children.forEach((c) => "attribs" in c && c.name === "caption" && walkAll(c.children));
      table(tableRows(n));
      // A line that was written between the rows, outside any cell.
      for (const c of n.children)
        if ("attribs" in c && !/^(t\w+|caption|col(group)?)$/.test(c.name)) walk(c);
      return;
    }
    if (/^(p|li|h[1-6]|summary|dt|dd|blockquote|pre|address)$/.test(n.name)) {
      const t = said(n.children);
      if (t.text && !(blocks.length === 0 && t.text === title)) {
        if (/^h|^summary|^dt/.test(n.name)) blocks.push({ kind: "title", text: t.text });
        else blocks.push({ kind: n.name === "li" ? "item" : "para", ...t });
      }
      if (!t.text) walkAll(n.children);
      return;
    }
    // Guides inside an article write their headings as a large bold line.
    const look = n.attribs.style || "";
    const px = Number(/font-size:\s*([\d.]+)px/.exec(look)?.[1]);
    if (n.name === "div" && px >= 19 && /font-weight:\s*(bold|[7-9]00)/.test(look) && n.children.every(flows)) {
      const t = clean(plain(n));
      if (t && t.length <= 120) {
        blocks.push({ kind: "title", text: t });
        return;
      }
    }
    walkAll(n.children);
  }
  walkAll(root.children);
  const words = blocks.reduce(
    (total, b) => total + b.text.split(/\s+/).length,
    0,
  );
  if (words < 20) return null;
  return {
    id: raw.id,
    title,
    url: raw.link,
    date: raw.date.slice(0, 10),
    author: raw.yoast_head_json?.author || "מערכת דונה אלקסיה",
    topic: topicOf(raw.categories),
    image,
    ...(thumb && { thumb }),
    ...(wide && { wide }),
    blocks,
    minutes: Math.max(1, Math.ceil(words / 195)),
  };
}
export function unique(...sets: Story[][]) {
  const ids = new Set<number>();
  return sets.flat().filter((s) => !ids.has(s.id) && ids.add(s.id));
}
export const normalized = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\u0591-\u05c7'"״׳]/g, "")
    .replace(/[-–,.:?!]+/g, " ")
    .trim();
export function filterStories(stories: Story[], topic: string, query: string) {
  const words = normalized(query).split(/\s+/);
  return stories.filter((s) => {
    if (topic && topic !== s.topic) return false;
    const text = normalized(s.title + " " + s.topic);
    return words.every((w) => text.includes(w));
  });
}
// Article IDs can reveal the topic of a result. Never put the user's search string into a URL.
// One searchable entry per article: the bundled catalog plus whatever the site published since.
export type Entry = {
  id: number;
  title: string;
  categories: number[];
  date?: string;
  slug?: string;
};
type IndexItem = Pick<Story, "id" | "title"> & { categories: number[] };
const index = new Map<number, IndexItem>(
  catalog.map(({ id, title, categories }) => [id, { id, title, categories }]),
);
// The last part of an article's address, to recognise a link that leads to another article.
const readable = (slug: string) => {
  try {
    return decodeURIComponent(slug).toLowerCase();
  } catch {
    return slug;
  }
};
const slugs = new Map<string, number>(catalog.map(({ id, slug }) => [slug, id]));
export function articleAt(url: string) {
  if (!allowed(url)) return;
  return slugs.get(readable(url.slice(site.length + 1).replace(/[?#].*$/, "").replace(/\/$/, "")));
}
export function addToIndex(entries: Entry[]) {
  let added = 0;
  for (const { id, title, categories, slug } of entries) {
    if (!Number.isInteger(id) || typeof title !== "string" || !title) continue;
    if (typeof slug === "string" && slug) slugs.set(readable(slug), id);
    if (!index.has(id)) added++;
    index.set(id, { id, title, categories: Array.isArray(categories) ? categories : [] });
  }
  return added;
}
export const indexSize = () => index.size;
export function findIds(query: string, topic: string) {
  const words = normalized(query).split(/\s+/);
  return Array.from(index.values())
    .filter((item) => {
      const name = topicOf(item.categories);
      if (topic && name !== topic) return false;
      const text = normalized(item.title + " " + name);
      return words.every((w) => text.includes(w));
    })
    .map((item) => item.id)
    .sort((a, b) => b - a);
}
export function feedURL(page: number, topic = "", ids?: number[]) {
  const group = topicIds(topic);
  return (
    site +
    "/wp-json/wp/v2/posts?per_page=12&page=" +
    (ids ? 1 : page) +
    "&_fields=id,link,date,title,categories,content,yoast_head_json.og_image,yoast_head_json.author" +
    (group.length && !ids ? "&categories=" + group.join(",") : "") +
    (ids ? "&include=" + ids.join(",") + "&orderby=include" : "")
  );
}
// Titles and categories of posts published (`after`) or changed (`modified_after`) after a
// time (site time, no timezone). Both are needed here: a scheduled post goes live after its
// last edit, and editors often publish with an earlier date. Only a time is sent, no words.
export type Cursor = { date: string; modified: string };
export function indexURL(field: "after" | "modified_after", time: string, page: number) {
  return (
    site +
    "/wp-json/wp/v2/posts?per_page=100&order=desc&orderby=" +
    (field === "after" ? "date" : "modified") +
    "&page=" +
    page +
    "&" +
    field +
    "=" +
    encodeURIComponent(time) +
    "&_fields=id,slug,title,categories,date,modified"
  );
}
export const categoriesURL =
  site + "/wp-json/wp/v2/categories?per_page=100&_fields=id,parent";
const ask = (url: string, signal: AbortSignal) =>
  fetch(url, { signal, credentials: "omit", headers: { Accept: "application/json" } });
type Row = { id: number; slug?: string; title?: { rendered?: string }; categories?: number[]; date?: string; modified?: string };
async function changedSince(field: "after" | "modified_after", time: string, signal: AbortSignal) {
  const rows: Row[] = [];
  for (let page = 1, pages = 1; page <= pages && page <= 20; page++) {
    const res = await ask(indexURL(field, time, page), signal);
    if (!res.ok) throw Error("Index unavailable");
    const batch: Row[] = await res.json();
    if (!Array.isArray(batch)) throw Error("Invalid index");
    pages = Number(res.headers.get("X-WP-TotalPages")) || 1;
    rows.push(...batch);
  }
  return rows;
}
const later = (a: string, b?: string) => (b && b > a ? b : a);
export async function syncIndex(since: Cursor, signal: AbortSignal) {
  const [published, changed] = await Promise.all([
    changedSince("after", since.date, signal),
    changedSince("modified_after", since.modified, signal),
  ]);
  const found = new Map<number, Entry>();
  const next = { ...since };
  for (const r of [...published, ...changed]) {
    next.date = later(next.date, r.date);
    next.modified = later(next.modified, r.modified);
    const title = clean(decodeHTML((r.title?.rendered ?? "").replace(/<[^>]+>/g, "")));
    if (Number.isInteger(r.id) && title)
      found.set(r.id, {
        id: r.id,
        title,
        categories: r.categories ?? [],
        date: r.date,
        slug: r.slug,
      });
  }
  addToIndex([...found.values()]);
  return { found: [...found.values()], next };
}
export async function syncTopics(signal: AbortSignal) {
  const res = await ask(categoriesURL, signal);
  if (!res.ok) throw Error("Categories unavailable");
  const rows = await res.json();
  if (!Array.isArray(rows)) throw Error("Invalid categories");
  learnParents(rows);
  return rows as { id: number; parent: number }[];
}
// "New" means published in the last three days of the reader's calendar.
export function isFresh(date: string, now = new Date()) {
  const [y, m, d] = date.split("-").map(Number);
  if (!y || !m || !d) return false;
  const days = (new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() -
    new Date(y, m - 1, d).getTime()) / 864e5;
  return days >= 0 && days <= 3;
}
export async function fetchFeed(
  page: number,
  topic: string,
  query: string,
  signal: AbortSignal,
) {
  const matches = query.trim() ? findIds(query, topic) : undefined;
  const ids = matches?.slice((page - 1) * 12, page * 12);
  if (ids && !ids.length) return { items: [], more: false };
  const res = await fetch(feedURL(page, topic, ids), {
    signal,
    credentials: "omit",
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw Error("Feed unavailable");
  const data: Post[] = await res.json();
  if (!Array.isArray(data)) throw Error("Invalid feed");
  const items = data.map(story).filter((x): x is Story => !!x);
  addToIndex(
    data
      .filter((p) => items.some((s) => s.id === p.id))
      .map((p) => ({
        id: p.id,
        title: items.find((s) => s.id === p.id)!.title,
        categories: p.categories ?? [],
      })),
  );
  return {
    items,
    more: matches
      ? matches.length > page * 12
      : page <
        Number(
          res.headers.get("X-WP-TotalPages") ??
            (data.length === 12 ? page + 1 : page),
        ),
  };
}
// One article by its number, for a link that leads to it. Nothing when it is no longer published.
export async function fetchStory(id: number, signal: AbortSignal) {
  const res = await ask(feedURL(1, "", [id]), signal);
  if (!res.ok) throw Error("Article unavailable");
  const data: Post[] = await res.json();
  return (Array.isArray(data) && data[0] && story(data[0])) || undefined;
}
export const partNames = ["בוקר", "ערב"] as const;
export type Part = 0 | 1;
export type Step = { id: string; label: string; source?: number };
export type Library = {
  saved: Story[];
  progress: Record<number, number>;
  size: number;
  steps: [Step[], Step[]];
  done: Record<string, string[]>;
};
export function initial(): Library {
  return {
    saved: [],
    progress: {},
    size: 18,
    steps: [
      [
        { id: "am1", label: "ניקוי פנים" },
        { id: "am2", label: "קרם לחות" },
        { id: "am3", label: "הגנה מהשמש" },
      ],
      [
        { id: "pm1", label: "הסרת איפור" },
        { id: "pm2", label: "ניקוי פנים" },
        { id: "pm3", label: "קרם לחות" },
      ],
    ],
    done: {},
  };
}
export function localDay(d: Date) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export function toggle<T>(values: T[], value: T) {
  return values.includes(value)
    ? values.filter((v) => v !== value)
    : [...values, value];
}
export function mark(lib: Library, date: string, id: string) {
  const done = { ...lib.done, [date]: toggle(lib.done[date] || [], id) };
  for (const key of Object.keys(done).sort().slice(0, -31)) delete done[key];
  return { ...lib, done };
}
export function toggleSaved(lib: Library, item: Story) {
  return {
    ...lib,
    saved: lib.saved.some((i) => i.id === item.id)
      ? lib.saved.filter((i) => i.id !== item.id)
      : [item, ...lib.saved],
  };
}
export function withSteps(lib: Library, part: Part, steps: Step[]): Library {
  return {
    ...lib,
    steps: part === 0 ? [steps, lib.steps[1]] : [lib.steps[0], steps],
  };
}
