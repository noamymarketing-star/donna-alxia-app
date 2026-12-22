// Which AdMob unit a place on the page asks for. No react-native here, so the tests can run it.

/** The places that show an ad. Each has a unit of its own in ads.json, per phone system. */
export const places = ["article", "articleEnd", "list"] as const;
export type Place = (typeof places)[number];

/**
 * A development build asks for Google's test unit only: showing or touching a live ad while
 * working on the app is invalid traffic under AdMob's policy. A release build asks for the unit
 * of the place.
 */
export function adUnit(
  place: Place,
  live: Record<Place, string>,
  test: string,
  development: boolean,
) {
  return development ? test : live[place];
}
