import { describe, expect, it } from "vitest";
import { validateGuidePlan, validateGuideRequest, validateMapBrief } from "@/validation/contract-validators";

const valid = {
  schemaVersion: "v1",
  id: "request-1",
  collection: "kiko-travel-books",
  destination: "Japan",
  language: "it",
  ageBand: "6-8",
  format: "A4",
  activityProfile: "standard",
  tripDuration: 3,
  trip: {
    days: 3,
    stops: [{ id: "tokyo", label: "Tokyo", kind: "city", day: 1 }],
    relationships: [],
  },
  editorialFocus: ["cities"],
};

describe("contract validation", () => {
  it.each([null, undefined, 1, "text", [], { schemaVersion: "v1" }])(
    "returns a structured failure for malformed input: %j",
    (value) => {
      expect(() => validateGuideRequest(value)).not.toThrow();
      expect(validateGuideRequest(value).status).toBe("failed");
    },
  );

  it("rejects missing and unsupported schema versions", () => {
    expect(validateGuideRequest({ ...valid, schemaVersion: "" }).issues[0]).toMatchObject({ code: "SCHEMA_VERSION_UNSUPPORTED", path: "schemaVersion" });
    expect(validateGuideRequest({ ...valid, schemaVersion: "garbage" }).issues[0]).toMatchObject({ code: "SCHEMA_VERSION_UNSUPPORTED", path: "schemaVersion" });
    expect(validateGuideRequest({ ...valid, schemaVersion: undefined }).issues[0]).toMatchObject({ code: "SCHEMA_VERSION_REQUIRED", path: "schemaVersion" });
  });

  it("enforces MVP collection, language, age band, and format", () => {
    const result = validateGuideRequest({ ...valid, collection: "other", language: "en", ageBand: "9-12", format: "Letter" });
    expect(result.issues.map(({ code }) => code)).toEqual(["COLLECTION_UNSUPPORTED", "LANGUAGE_UNSUPPORTED", "AGE_BAND_UNSUPPORTED", "FORMAT_UNSUPPORTED"]);
  });

  it("rejects duplicate stops, unknown parent places, and unknown relationship endpoints", () => {
    const result = validateGuideRequest({
      ...valid,
      trip: {
        ...valid.trip,
        stops: [
          { ...valid.trip.stops[0], parentPlace: "missing" },
          valid.trip.stops[0],
        ],
        relationships: [{ from: "tokyo", to: "kyoto", kind: "journey" }],
      },
    });
    expect(result.issues.map(({ code }) => code)).toEqual([
      "STOP_DUPLICATE",
      "PARENT_PLACE_UNKNOWN",
      "RELATIONSHIP_ENDPOINT_UNKNOWN",
    ]);
  });

  it("rejects parent places with invalid IDs", () => {
    const result = validateGuideRequest({
      ...valid,
      trip: {
        ...valid.trip,
        stops: [{ ...valid.trip.stops[0], parentPlace: "Tokyo" }],
      },
    });
    expect(result.issues.map(({ code }) => code)).toEqual(["PARENT_PLACE_INVALID"]);
  });

  it("requires map labels, markers, and valid relationship endpoints", () => {
    const result = validateMapBrief({ schemaVersion: "v1", id: "map-1", mapType: "national-overview", labels: [], markers: [], relationships: [] });
    expect(result.status).toBe("failed");
    expect(result.issues.map(({ path }) => path)).toEqual(["labels", "markers"]);
  });

  it("validates GuidePlan collection shapes", () => {
    const result = validateGuidePlan({ schemaVersion: "v1", id: "plan-1", mapBrief: null, modules: {}, assets: null });
    expect(result.issues.map(({ code }) => code)).toEqual(["MAP_BRIEF_REQUIRED", "MODULES_REQUIRED", "ASSETS_REQUIRED"]);
  });

  it("rejects malformed GuidePlan modules and assets", () => {
    const result = validateGuidePlan({
      schemaVersion: "v1",
      id: "plan-1",
      mapBrief: {
        schemaVersion: "v1",
        id: "map-1",
        mapType: "national-overview",
        labels: ["Japan"],
        markers: [{ id: "japan", label: "Japan", stopId: "Missing" }],
        relationships: [],
      },
      modules: [{}],
      assets: [{}],
    });

    expect(result.issues.map(({ code }) => code)).toEqual(["MAP_MARKER_INVALID", "MODULE_INVALID", "ASSET_INVALID"]);

    const unknownStop = validateMapBrief({
      schemaVersion: "v1",
      id: "map-1",
      mapType: "national-overview",
      labels: ["Japan"],
      markers: [{ id: "japan", label: "Japan", stopId: "tokyo" }],
      relationships: [],
    });
    expect(unknownStop.issues.map(({ code }) => code)).toEqual(["MAP_MARKER_STOP_UNKNOWN"]);
  });

  it("rejects empty GuidePlan assets", () => {
    const result = validateGuidePlan({
      schemaVersion: "v1",
      id: "plan-1",
      mapBrief: {
        schemaVersion: "v1",
        id: "map-1",
        mapType: "national-overview",
        labels: ["Japan"],
        markers: [{ id: "japan", label: "Japan" }],
        relationships: [],
      },
      modules: [{ id: "module-1", kind: "information", title: "Japan" }],
      assets: [],
    });

    expect(result.issues.map(({ code }) => code)).toEqual(["ASSETS_REQUIRED"]);
  });
});
