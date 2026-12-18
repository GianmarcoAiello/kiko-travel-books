import type { AssetRequirement, MapBrief } from "@/domain/contracts";
import { assertValidMapBrief } from "@/validation/map-validator";

export type AssetReference = {
  id: string;
  uri: string;
  alt?: string;
};

export type MapCompositionResult = {
  svg: string;
  labels: string[];
  markers: string[];
  relationships: string[];
  width: number;
  height: number;
};

const DEFAULT_WIDTH = 794;
const DEFAULT_HEIGHT = 1123;
const escapeXml = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const hash = (value: string): number => [...value].reduce((total, character) => (total * 31 + character.charCodeAt(0)) >>> 0, 7);

export function composeMap(brief: MapBrief, _decorationAssets: AssetReference[] = []): MapCompositionResult {
  assertValidMapBrief(brief);
  const width = brief.width ?? DEFAULT_WIDTH;
  const height = brief.height ?? DEFAULT_HEIGHT;
  const markerIds = brief.markers.map((marker) => `marker-${marker.id}`);
  const labels = [...brief.labels];
  const relationships = brief.relationships.map((relationship) => {
    const from = brief.markers.find((marker) => marker.id === relationship.from)?.label ?? relationship.from;
    const to = brief.markers.find((marker) => marker.id === relationship.to)?.label ?? relationship.to;
    return `${from}->${to}:${relationship.kind}`;
  });
  const positions = brief.markers.map((marker, index) => {
    const x = 120 + ((hash(marker.id) + index * 97) % Math.max(1, width - 240));
    const y = 210 + ((hash(`${brief.id}:${marker.id}`) + index * 71) % Math.max(1, height - 330));
    return { marker, x, y };
  });
  const markerElements = positions.map(({ marker, x, y }, index) => `<g id="marker-${escapeXml(marker.id)}" data-stop-id="${escapeXml(marker.stopId ?? marker.id)}" data-number="${index + 1}"><circle cx="${x}" cy="${y}" r="12"/><text x="${x + 18}" y="${y + 5}">${index + 1}. ${escapeXml(marker.label)}</text></g>`).join("");
  const relationshipElements = brief.relationships.map((relationship) => {
    const from = positions.find((item) => item.marker.id === relationship.from);
    const to = positions.find((item) => item.marker.id === relationship.to);
    if (!from || !to) return "";
    return `<path id="relationship-${escapeXml(relationship.from)}-${escapeXml(relationship.to)}-${escapeXml(relationship.kind)}" data-kind="${escapeXml(relationship.kind)}" d="M ${from.x} ${from.y} L ${to.x} ${to.y}"/>`;
  }).join("");
  const labelElements = labels.map((label, index) => `<text class="map-label" x="40" y="${55 + index * 28}">${escapeXml(label)}</text>`).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Mappa illustrata non navigazionale"><title>Mappa ${escapeXml(brief.id)}</title><desc>Schema semantico per attività di viaggio; non usare per navigazione.</desc><rect width="100%" height="100%" fill="#fffaf0"/><text class="legend" x="40" y="${height - 50}">Percorsi del viaggio (non per navigazione)</text>${labelElements}<g class="relationships" fill="none" stroke="#d36b3d" stroke-width="4">${relationshipElements}</g><g class="markers" fill="#315c72" stroke="#fff" stroke-width="3">${markerElements}</g></svg>`;
  return { svg, labels, markers: markerIds, relationships, width, height };
}

export type { AssetRequirement };
