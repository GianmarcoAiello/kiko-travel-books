import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validateJapanFixture } from "@/validation/contract-validators";

const load = (name: string) => JSON.parse(readFileSync(new URL(`../../../fixtures/japan/${name}`, import.meta.url), "utf8"));
const japanA = load("japan-a-first-explorer.v1.json");
const japanB = load("japan-b-nature-culture.v1.json");

describe("Japan fixtures", () => {
  it("accepts Japan A and its required relationship", () => {
    expect(validateJapanFixture(japanA).issues).toEqual([]);
  });
  it("rejects each missing Japan A stop and relationship", () => {
    for (const id of ["tokyo", "kyoto"]) {
      const mutated = structuredClone(japanA);
      mutated.trip.stops = mutated.trip.stops.filter((stop: { id: string }) => stop.id !== id);
      expect(validateJapanFixture(mutated).status).toBe("failed");
    }
    const mutated = structuredClone(japanA);
    mutated.trip.relationships = [];
    expect(validateJapanFixture(mutated).status).toBe("failed");
  });
  it("accepts Japan B and its required relationships", () => {
    expect(validateJapanFixture(japanB).issues).toEqual([]);
  });
  it("rejects each missing Japan B stop and relationship", () => {
    for (const id of ["kyoto", "arashiyama", "nara"]) {
      const mutated = structuredClone(japanB);
      mutated.trip.stops = mutated.trip.stops.filter((stop: { id: string }) => stop.id !== id);
      expect(validateJapanFixture(mutated).status).toBe("failed");
    }
    for (const relationship of japanB.trip.relationships) {
      const mutated = structuredClone(japanB);
      mutated.trip.relationships = mutated.trip.relationships.filter(
        (item: { from: string; to: string; kind: string }) =>
          item.from !== relationship.from ||
          item.to !== relationship.to ||
          item.kind !== relationship.kind,
      );
      expect(validateJapanFixture(mutated).status).toBe("failed");
    }
  });
});
