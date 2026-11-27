export interface GeoPoint {
  lat: number;
  lng: number;
}

const METERS_PER_DEG_LAT = 111320;
const GOLDEN_ANGLE_RAD = Math.PI * (3 - Math.sqrt(5)); // ~2.39996323 rad (~137.508 deg)

function metersPerDegLng(lat: number): number {
  return Math.max(1000, METERS_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180));
}

export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const R = 6371e3;
  const φ1 = (a.lat * Math.PI) / 180;
  const φ2 = (b.lat * Math.PI) / 180;
  const Δφ = ((b.lat - a.lat) * Math.PI) / 180;
  const Δλ = ((b.lng - a.lng) * Math.PI) / 180;
  const sinDLat = Math.sin(Δφ / 2);
  const sinDLng = Math.sin(Δλ / 2);
  const h = sinDLat * sinDLat + Math.cos(φ1) * Math.cos(φ2) * sinDLng * sinDLng;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function deterministicHash(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) / 4294967295;
}

function offsetByMeters(origin: GeoPoint, dxMeters: number, dyMeters: number): GeoPoint {
  return {
    lat: origin.lat + dyMeters / METERS_PER_DEG_LAT,
    lng: origin.lng + dxMeters / metersPerDegLng(origin.lat),
  };
}

/**
 * Generates 4 symmetric quadrant sub-centers (NE, NW, SW, SE) around `center`
 * so parallel Places searches cover all 360° directions instead of saturating one corner.
 */
export function buildQuadrantSearchCenters(center: GeoPoint, radiusMeters: number): GeoPoint[] {
  const offsetDist = Math.max(250, radiusMeters * 0.45);
  const angles = [
    Math.PI * 0.25, // NE
    Math.PI * 0.75, // NW
    Math.PI * 1.25, // SW
    Math.PI * 1.75, // SE
  ];

  return angles.map((angle) =>
    offsetByMeters(center, Math.cos(angle) * offsetDist, Math.sin(angle) * offsetDist)
  );
}

/**
 * Deduplicates places and selects results uniformly across N angular sectors around `center`
 * using round-robin sector sampling so dense corridors do not crowd out other directions.
 */
export function selectSpatiallyUniformPlaces<
  T extends { id?: string; placeId?: string; lat: number; lng: number }
>(
  places: T[],
  center: GeoPoint,
  maxResults = 20,
  sectorCount = 8
): T[] {
  if (places.length <= 1) return places.slice(0, maxResults);

  // 1. Deduplicate by placeId/id or near-identical coordinates (< 15m)
  const unique: T[] = [];
  const seenIds = new Set<string>();

  for (const place of places) {
    const pid = place.placeId || place.id;
    if (pid && seenIds.has(pid)) continue;

    const duplicateCoord = unique.some(
      (existing) => haversineMeters(existing, place) < 15
    );
    if (duplicateCoord && pid) continue;
    if (duplicateCoord && !pid) continue;

    if (pid) seenIds.add(pid);
    unique.push(place);
  }

  if (unique.length <= sectorCount) {
    return unique.slice(0, maxResults);
  }

  // 2. Bucket into equal 360° angular sectors around center
  const sectors: Array<Array<{ item: T; dist: number }>> = Array.from(
    { length: sectorCount },
    () => []
  );

  const lngScale = metersPerDegLng(center.lat);

  for (const item of unique) {
    const dx = (item.lng - center.lng) * lngScale;
    const dy = (item.lat - center.lat) * METERS_PER_DEG_LAT;
    const dist = Math.hypot(dx, dy);
    let angle = Math.atan2(dy, dx); // -PI..PI
    if (angle < 0) angle += Math.PI * 2; // 0..2PI
    const sectorIdx = Math.min(
      sectorCount - 1,
      Math.floor((angle / (Math.PI * 2)) * sectorCount)
    );
    sectors[sectorIdx].push({ item, dist });
  }

  // Sort each sector from closer to farther so inner + outer rings stay balanced
  for (const bucket of sectors) {
    bucket.sort((a, b) => a.dist - b.dist);
  }

  // 3. Round-robin across all sectors for uniform angular coverage
  const selected: T[] = [];
  let round = 0;
  while (selected.length < maxResults) {
    let addedInRound = false;
    for (let s = 0; s < sectorCount && selected.length < maxResults; s++) {
      if (round < sectors[s].length) {
        selected.push(sectors[s][round].item);
        addedInRound = true;
      }
    }
    if (!addedInRound) break;
    round++;
  }

  return selected;
}

export interface DispersionOptions {
  /** Minimum desired visual separation in meters between any two markers. */
  minSeparationMeters?: number;
  /** Maximum allowed jitter displacement in meters from a marker's true anchor coordinate. */
  maxDisplacementMeters?: number;
  /** Threshold in meters below which markers are considered coincident and broken apart via spiral. */
  coincidentThresholdMeters?: number;
  /** Number of relaxation iterations for controlled jitter dispersion. */
  iterations?: number;
}

/**
 * Controlled dispersion (jittering controlada) for map markers:
 * 1) Breaks up coincident/overlapping markers with a deterministic golden-angle sunflower spiral.
 * 2) Applies bounded pairwise repulsion so markers maintain a clean minimum visual separation
 *    and distribute uniformly without piling up at a single coordinate.
 */
export function disperseMarkersWithControlledJitter<
  T extends { id?: string; lat: number; lng: number }
>(items: T[], options: DispersionOptions = {}): GeoPoint[] {
  if (items.length === 0) return [];
  if (items.length === 1) return [{ lat: items[0].lat, lng: items[0].lng }];

  const minSeparation = options.minSeparationMeters ?? 55;
  const maxDisplacement = options.maxDisplacementMeters ?? 180;
  const coincidentThreshold = options.coincidentThresholdMeters ?? 32;
  const iterations = options.iterations ?? 8;

  // Work in local tangent-plane meters centered on the mean coordinate for fast exact math
  const originLat = items.reduce((sum, p) => sum + p.lat, 0) / items.length;
  const originLng = items.reduce((sum, p) => sum + p.lng, 0) / items.length;
  const lngScale = metersPerDegLng(originLat);

  const anchors = items.map((item) => ({
    x: (item.lng - originLng) * lngScale,
    y: (item.lat - originLat) * METERS_PER_DEG_LAT,
  }));

  const pos = anchors.map((a) => ({ x: a.x, y: a.y }));

  // Pass 1: Break apart coincident clusters using deterministic golden-angle spiral
  const visited = new Array<boolean>(items.length).fill(false);
  for (let i = 0; i < items.length; i++) {
    if (visited[i]) continue;
    const clusterIndices = [i];
    visited[i] = true;

    for (let j = i + 1; j < items.length; j++) {
      if (visited[j]) continue;
      const dist = Math.hypot(anchors[j].x - anchors[i].x, anchors[j].y - anchors[i].y);
      if (dist <= coincidentThreshold) {
        clusterIndices.push(j);
        visited[j] = true;
      }
    }

    if (clusterIndices.length > 1) {
      const basePhase = deterministicHash(items[i].id || `${i}_${items[i].lat}`) * Math.PI * 2;
      const spiralStep = Math.max(coincidentThreshold, minSeparation * 0.65);

      clusterIndices.forEach((idx, k) => {
        const angle = basePhase + k * GOLDEN_ANGLE_RAD;
        const radius = Math.min(maxDisplacement * 0.85, spiralStep * Math.sqrt(k + 0.5) * 0.72);
        pos[idx].x = anchors[idx].x + Math.cos(angle) * radius;
        pos[idx].y = anchors[idx].y + Math.sin(angle) * radius;
      });
    }
  }

  // Pass 2: Controlled iterative relaxation to enforce minimum separation within jitter bounds
  for (let iter = 0; iter < iterations; iter++) {
    const forces = pos.map(() => ({ fx: 0, fy: 0 }));

    for (let i = 0; i < pos.length; i++) {
      for (let j = i + 1; j < pos.length; j++) {
        let dx = pos[j].x - pos[i].x;
        let dy = pos[j].y - pos[i].y;
        let dist = Math.hypot(dx, dy);

        if (dist < minSeparation) {
          if (dist < 0.01) {
            const fallbackAngle = (i + j) * GOLDEN_ANGLE_RAD;
            dx = Math.cos(fallbackAngle);
            dy = Math.sin(fallbackAngle);
            dist = 1;
          }
          const push = ((minSeparation - dist) / 2) * 0.65;
          const ux = dx / dist;
          const uy = dy / dist;

          forces[i].fx -= ux * push;
          forces[i].fy -= uy * push;
          forces[j].fx += ux * push;
          forces[j].fy += uy * push;
        }
      }
    }

    for (let i = 0; i < pos.length; i++) {
      // Gentle spring back toward anchor so jitter never drifts uncontrollably
      const anchorPullX = (anchors[i].x - pos[i].x) * 0.08;
      const anchorPullY = (anchors[i].y - pos[i].y) * 0.08;

      pos[i].x += forces[i].fx + anchorPullX;
      pos[i].y += forces[i].fy + anchorPullY;

      // Strictly clamp displacement within maxDisplacement from the true coordinate
      const offsetX = pos[i].x - anchors[i].x;
      const offsetY = pos[i].y - anchors[i].y;
      const offsetLen = Math.hypot(offsetX, offsetY);
      if (offsetLen > maxDisplacement) {
        const scale = maxDisplacement / offsetLen;
        pos[i].x = anchors[i].x + offsetX * scale;
        pos[i].y = anchors[i].y + offsetY * scale;
      }
    }
  }

  return pos.map((p) => ({
    lat: originLat + p.y / METERS_PER_DEG_LAT,
    lng: originLng + p.x / lngScale,
  }));
}
