import { PLAYER_BASE_Y } from './constants';

interface RoadSegment {
  startS: number;
  endS: number;
  startX: number;
  endX: number;
}

// Continuous C1-smooth coastal highway layout looping seamlessly every 10,600 units
const SEGMENTS: readonly RoadSegment[] = [
  { startS: 0, endS: 1000, startX: 0, endX: 0 }, // Opening straight
  { startS: 1000, endS: 2600, startX: 0, endX: 300 }, // Sweeping right curve
  { startS: 2600, endS: 3400, startX: 300, endX: 300 }, // Coastal straight
  { startS: 3400, endS: 5600, startX: 300, endX: -160 }, // Long sweeping left curve
  { startS: 5600, endS: 6400, startX: -160, endX: -160 }, // Mid straight
  { startS: 6400, endS: 7900, startX: -160, endX: 160 }, // Right S-bend
  { startS: 7900, endS: 9400, startX: 160, endX: -140 }, // Left S-bend
  { startS: 9400, endS: 10600, startX: -140, endX: 0 }, // Return gentle right bend
];

const LOOP_LENGTH = 10600;

function findSegment(sWrapped: number): RoadSegment {
  for (let i = 0; i < SEGMENTS.length; i++) {
    const seg = SEGMENTS[i];
    if (sWrapped >= seg.startS && sWrapped < seg.endS) {
      return seg;
    }
  }
  return SEGMENTS[0];
}

export function getRawRoadX(s: number): number {
  const sWrapped = ((s % LOOP_LENGTH) + LOOP_LENGTH) % LOOP_LENGTH;
  const seg = findSegment(sWrapped);
  if (seg.startX === seg.endX) return seg.startX;
  const len = seg.endS - seg.startS;
  const u = (sWrapped - seg.startS) / len;
  return seg.startX + (seg.endX - seg.startX) * 0.5 * (1 - Math.cos(Math.PI * u));
}

export function getRawRoadSlope(s: number): number {
  const sWrapped = ((s % LOOP_LENGTH) + LOOP_LENGTH) % LOOP_LENGTH;
  const seg = findSegment(sWrapped);
  if (seg.startX === seg.endX) return 0;
  const len = seg.endS - seg.startS;
  const u = (sWrapped - seg.startS) / len;
  return ((seg.endX - seg.startX) * Math.PI * Math.sin(Math.PI * u)) / (2 * len);
}

/**
 * Horizontal screen-space road centerline offset at a given vertical coordinate y.
 * Anchored at 0 at PLAYER_BASE_Y so the road stays centered around the player while
 * curving smoothly ahead and behind.
 */
export function getRoadCenterX(distanceUnits: number, y: number): number {
  const camX = getRawRoadX(distanceUnits);
  const station = distanceUnits + (PLAYER_BASE_Y - y);
  return getRawRoadX(station) - camX;
}

/**
 * Instantaneous forward tangent angle (radians, positive = curving right) at screen y.
 */
export function getRoadAngle(distanceUnits: number, y: number): number {
  const station = distanceUnits + (PLAYER_BASE_Y - y);
  return Math.atan(getRawRoadSlope(station));
}

/**
 * Instantaneous road slope dX/ds at screen y.
 */
export function getRoadSlope(distanceUnits: number, y: number): number {
  const station = distanceUnits + (PLAYER_BASE_Y - y);
  return getRawRoadSlope(station);
}
