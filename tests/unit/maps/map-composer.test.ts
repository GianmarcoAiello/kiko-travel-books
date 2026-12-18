import { describe, expect, it } from "vitest";
import type { AssetReference } from "@/pipeline/map-composer";
import type { MapBrief } from "@/domain/contracts";
import { composeMap } from "@/pipeline/map-composer";
import { validateMapBrief } from "@/validation/map-validator";

const japanAMapBrief: MapBrief = {
  schemaVersion: "v1",
  id: "japan-a-map-v1",
  mapType: "national-overview",
  labels: ["Japan", "Tokyo", "Kyoto"],
  markers: [
    { id: "tokyo", label: "Tokyo", stopId: "tokyo" },
    { id: "kyoto", label: "Kyoto", stopId: "kyoto" },
  ],
  relationships: [{ from: "tokyo", to: "kyoto", kind: "journey" }],
};

const japanBMapBrief: MapBrief = {
  schemaVersion: "v1",
  id: "japan-b-map-v1",
  mapType: "local-regional",
  labels: ["Kyoto", "Arashiyama", "Nara"],
  markers: [
    { id: "kyoto", label: "Kyoto", stopId: "kyoto" },
    { id: "arashiyama", label: "Arashiyama", stopId: "arashiyama" },
    { id: "nara", label: "Nara", stopId: "nara" },
  ],
  relationships: [
    { from: "kyoto", to: "arashiyama", kind: "local-excursion" },
    { from: "kyoto", to: "nara", kind: "journey" },
  ],
};

describe("composeMap", () => {
  it("includes Japan A labels and Tokyo-to-Kyoto journey", () => {
    const result = composeMap(japanAMapBrief, []);
    expect(result.labels).toEqual(["Japan", "Tokyo", "Kyoto"]);
    expect(result.markers).toEqual(["marker-tokyo", "marker-kyoto"]);
    expect(result.svg).toContain('data-number="1"');
    expect(result.svg).toContain('data-number="2"');
    expect(result.svg.indexOf('data-number="1"')).toBeLessThan(result.svg.indexOf('data-number="2"'));
    expect(result.relationships).toContain("Tokyo->Kyoto:journey");
    expect(result.svg).toContain("Tokyo");
    expect(result.svg).toContain("Kyoto");
  });

  it("does not leak Japan A labels into Japan B", () => {
    const result = composeMap(japanBMapBrief, []);
    expect(result.labels).toEqual(["Kyoto", "Arashiyama", "Nara"]);
    expect(result.svg).not.toContain("Tokyo");
    expect(result.relationships).toEqual([
      "Kyoto->Arashiyama:local-excursion",
      "Kyoto->Nara:journey",
    ]);
  });

  it("produces identical SVG for identical input", () => {
    expect(composeMap(japanAMapBrief, []).svg).toBe(composeMap(japanAMapBrief, []).svg);
  });

  it("rejects invalid map briefs before composition", () => {
    expect(() => composeMap({ ...japanAMapBrief, labels: [] }, [])).toThrow(/invalid map brief/i);
    expect(() => composeMap({ ...japanAMapBrief, relationships: [{ from: "tokyo", to: "unknown", kind: "journey" }] }, [])).toThrow(/invalid map brief/i);
  });

  it("escapes labels and ignores decorative asset semantics", () => {
    const brief = { ...japanAMapBrief, labels: ["Japan", "Tokyo & Kyoto"] };
    const assets: AssetReference[] = [{ id: "decorative-torii", uri: "blob://torii", alt: "Torii" }];
    const result = composeMap(brief, assets);
    expect(result.svg).toContain("Tokyo &amp; Kyoto");
    expect(result.svg).not.toContain("blob://torii");
  });

  it("validates the non-navigational map contract", () => {
    const result = validateMapBrief(japanAMapBrief);
    expect(result.status).toBe("passed");
    expect(result.issues).toEqual([]);
  });

  it("rejects non-finite or non-positive dimensions", () => {
    expect(validateMapBrief({ ...japanAMapBrief, width: 0 }).status).toBe("failed");
    expect(validateMapBrief({ ...japanAMapBrief, height: -1 }).status).toBe("failed");
    expect(validateMapBrief({ ...japanAMapBrief, width: Number.POSITIVE_INFINITY }).status).toBe("failed");
  });
});
