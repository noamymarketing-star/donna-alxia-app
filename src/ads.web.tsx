// The browser version is for development only and has no ads.
import type { AdScroll } from "./ads";
const still: AdScroll = { watch: () => () => {}, moved: () => {} };
export const useAdScroll = () => still;
export const Ad = (_: { place: string; scroll: AdScroll }) => null;
export const useAdChoices = (): (() => void) | undefined => undefined;
