import { expect, it } from "vitest";
import { allNames, families, routeTo, variationsOf } from "./openings";
import { search } from "./search";

it("keeps an opening's variations under it", () => {
  const [first, ...rest] = search("ruy lopez");
  expect(first).toMatchObject({ family: { name: "Ruy Lopez" }, whole: true });
  expect(first!.variations).toEqual(variationsOf("Ruy Lopez"));
  expect(rest.some((g) => g.family.name.startsWith("Ruy Lopez"))).toBe(false);
});

it("shows only the variations that match when the opening itself doesn't", () => {
  const sicilian = search("najdorf").find((g) => g.family.name === "Sicilian Defense")!;
  expect(sicilian.whole).toBe(false);
  expect(sicilian.variations.length).toBeGreaterThan(0);
  expect(sicilian.variations.every((v) => v.name.includes("Najdorf"))).toBe(true);
  expect(search("ruy lopez berlin").map((g) => g.family.name)).toEqual(["Ruy Lopez"]);
});

it.each([
  ["Ruy Lopaz", "Ruy Lopez"],
  ["ruy lopa", "Ruy Lopez"],
  ["sicillian", "Sicilian Defense"],
  ["grunfeld", "Grünfeld Defense"],
  ["kings gambit", "King's Gambit"],
  ["french defence", "French Defense"],
  ["itlaian", "Italian Game"],
])("finds %s", (query, name) => {
  expect(search(query)[0]!.family.name).toBe(name);
});

it("finds nothing for nonsense", () => {
  expect(search("zzzzqqq")).toEqual([]);
});

it("knows every variation the list offers, so a ticked one is remembered", () => {
  const known = new Set(allNames.map((c) => c.name));
  const offered = families.flatMap((f) => variationsOf(f.name));
  expect(offered.filter((v) => !known.has(v.name))).toEqual([]);
  expect(offered.every((v) => routeTo(v.name).goals.size > 0)).toBe(true);
});
