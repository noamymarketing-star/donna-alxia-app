import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  Cursor,
  Entry,
  Story,
  addToIndex,
  catalogAsOf,
  learnParents,
  syncIndex,
  syncTopics,
} from "./model";

// What the app remembers about the site between launches. Nothing here identifies the reader:
// public article titles, category ids and the last home page the reader already saw.
const INDEX = "donna.index.v1";
const HOME = "donna.home.v1";
type IndexState = {
  since: Cursor;
  entries: Entry[];
  parents: { id: number; parent: number }[];
  checked: number;
};
let state: IndexState = { since: catalogAsOf, entries: [], parents: [], checked: 0 };
const max = (a: string, b?: string) => (typeof b === "string" && b > a ? b : a);
let home: { items: Story[]; at: number } | undefined;

const valid = (s: Story) =>
  Number.isInteger(s?.id) && typeof s.title === "string" && Array.isArray(s.blocks);

export async function restore() {
  try {
    const [index, page] = await AsyncStorage.multiGet([INDEX, HOME]);
    if (index[1]) {
      const saved: IndexState = JSON.parse(index[1]);
      if (Array.isArray(saved.entries) && Array.isArray(saved.parents)) {
        // A newer bundled catalog wins over an older stored time.
        state = {
          ...saved,
          since: {
            date: max(catalogAsOf.date, saved.since?.date),
            modified: max(catalogAsOf.modified, saved.since?.modified),
          },
        };
        learnParents(state.parents);
        addToIndex(state.entries);
      }
    }
    if (page[1]) {
      const saved = JSON.parse(page[1]);
      if (Array.isArray(saved.items) && saved.items.every(valid)) home = saved;
    }
  } catch {
    // A damaged cache is only a cache: start from the bundled catalog.
  }
}
export const cachedHome = () => home?.items;
export function rememberHome(items: Story[]) {
  home = { items: items.slice(0, 12), at: Date.now() };
  AsyncStorage.setItem(HOME, JSON.stringify(home)).catch(() => {});
}
const HOUR = 36e5;
// Learns about posts published since the last check. Runs at launch and when the app returns
// to the foreground, at most every 15 minutes. Returns how many new articles it found.
export async function refreshIndex(signal: AbortSignal, force = false) {
  if (!force && Date.now() - state.checked < HOUR / 4) return 0;
  const [index, parents] = await Promise.all([
    syncIndex(state.since, signal),
    state.parents.length && Date.now() - state.checked < 24 * HOUR
      ? Promise.resolve(state.parents)
      : syncTopics(signal).catch(() => state.parents),
  ]);
  const known = new Set(state.entries.map((e) => e.id));
  const fresh = index.found.filter((e) => !known.has(e.id));
  // Changed posts replace their older entry, so an edited title is remembered too.
  const changed = new Set(index.found.map((e) => e.id));
  state = {
    since: index.next,
    entries: [...index.found, ...state.entries.filter((e) => !changed.has(e.id))].slice(0, 3000),
    parents,
    checked: Date.now(),
  };
  AsyncStorage.setItem(INDEX, JSON.stringify(state)).catch(() => {});
  return fresh.length;
}
