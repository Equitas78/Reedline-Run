import { PLAYER_BASE_Y, VIEW_HEIGHT } from './constants';
import { getRoadCenterX } from './roadCurve';
import type { CameraView } from './types';

/**
 * Multi-view 3D/2D camera projection module supporting:
 *  - 'chase': 42° elevated chase camera (current default view)
 *  - 'top': Classic overhead top-down birds-eye camera
 *  - 'cockpit': First-person inside-car driver camera with real horizon & jump elevation
 *
 * World coordinates:
 *  - wx: lateral coordinate across the highway (+ right, - left)
 *  - wy: road progress coordinate (PLAYER_BASE_Y = player, smaller = ahead, larger = behind)
 *  - wz: vertical elevation above the asphalt (0 = road surface, > 0 = height)
 *
 * Output coordinates are in logical viewport units (centerX = 0, y in [0, VIEW_HEIGHT]).
 */

// Chase camera constants (42° pitch)
export const CAMERA_PITCH_DEG = 42;
export const CAMERA_PITCH_RAD = (CAMERA_PITCH_DEG * Math.PI) / 180;
const CHASE_COS = Math.cos(CAMERA_PITCH_RAD); // ~0.7431
const CHASE_SIN = Math.sin(CAMERA_PITCH_RAD); // ~0.6691
const CHASE_LOOK_AHEAD_FWD = 195;
const CHASE_CAM_DIST = 685;
const CHASE_CAM_HEIGHT = CHASE_CAM_DIST * CHASE_SIN; // ~458.4
const CHASE_CAM_FWD = CHASE_LOOK_AHEAD_FWD - CHASE_CAM_DIST * CHASE_COS; // ~-314.1
const CHASE_FOCAL = 720;
const CHASE_VIEW_CENTER_Y = VIEW_HEIGHT * 0.48; // ~412.8

// Cockpit first-person driver camera constants (8° gentle downward pitch)
const COCKPIT_PITCH_RAD = (8.0 * Math.PI) / 180;
const COCKPIT_COS = Math.cos(COCKPIT_PITCH_RAD); // ~0.9903
const COCKPIT_SIN = Math.sin(COCKPIT_PITCH_RAD); // ~0.1392
const COCKPIT_BASE_HEIGHT = 48;
const COCKPIT_CAM_FWD = 14;
const COCKPIT_FOCAL = 630;
const COCKPIT_VIEW_CENTER_Y = 382;
export const COCKPIT_HORIZON_Y =
  COCKPIT_VIEW_CENTER_Y - COCKPIT_FOCAL * (COCKPIT_SIN / COCKPIT_COS); // ~293.4

export interface CameraContext {
  view: CameraView;
  camX: number; // world X of camera (0 for chase/top, player worldX for cockpit)
  camZ: number; // vertical eye elevation above road (used in cockpit)
}

const activeCamera: CameraContext = {
  view: 'chase',
  camX: 0,
  camZ: COCKPIT_BASE_HEIGHT,
};

export function setCameraContext(
  view: CameraView,
  camX = 0,
  jumpElevation = 0
): void {
  activeCamera.view = view;
  activeCamera.camX = view === 'cockpit' ? camX : 0;
  activeCamera.camZ = COCKPIT_BASE_HEIGHT + jumpElevation * 0.68;
}

export function getCameraView(): CameraView {
  return activeCamera.view;
}

export function getCockpitEyeZ(): number {
  return activeCamera.camZ;
}

export interface ProjectedPoint {
  x: number;
  y: number;
  scale: number;
  depth: number;
}

export function projectPoint(wx: number, wy: number, wz = 0): ProjectedPoint {
  if (activeCamera.view === 'top') {
    // Pure overhead top-down view; elevated objects (jumps, meteors) subtly scale up toward camera
    const liftScale = 1 + Math.max(0, wz) * 0.0022;
    return {
      x: wx * liftScale,
      y: wy - wz * 0.14,
      scale: liftScale,
      depth: Math.max(80, 720 - wz),
    };
  }

  if (activeCamera.view === 'cockpit') {
    const dx = wx - activeCamera.camX;
    const fwd = PLAYER_BASE_Y - wy;
    const df = fwd - COCKPIT_CAM_FWD;
    const dz = wz - activeCamera.camZ;

    const zc = df * COCKPIT_COS - dz * COCKPIT_SIN;
    const yc = df * COCKPIT_SIN + dz * COCKPIT_COS;

    const safeDepth = Math.max(22, zc);
    const scale = COCKPIT_FOCAL / safeDepth;

    return {
      x: dx * scale,
      y: COCKPIT_VIEW_CENTER_Y - yc * scale,
      scale,
      depth: safeDepth,
    };
  }

  // Default: 'chase' 42° elevated camera
  const fwd = PLAYER_BASE_Y - wy;
  const df = fwd - CHASE_CAM_FWD;
  const dz = wz - CHASE_CAM_HEIGHT;

  const zc = df * CHASE_COS - dz * CHASE_SIN;
  const yc = df * CHASE_SIN + dz * CHASE_COS;

  const safeDepth = Math.max(95, zc);
  const scale = CHASE_FOCAL / safeDepth;

  return {
    x: wx * scale,
    y: CHASE_VIEW_CENTER_Y - yc * scale,
    scale,
    depth: safeDepth,
  };
}

export function projectRoadPoint(
  distanceUnits: number,
  roadOffsetX: number,
  wy: number,
  wz = 0
): ProjectedPoint {
  const wx = getRoadCenterX(distanceUnits, wy) + roadOffsetX;
  return projectPoint(wx, wy, wz);
}

/**
 * Inverse projection at ground level (wz = 0) for accurate mouse/touch steering
 * onto the highway at a given road Y (typically PLAYER_BASE_Y).
 */
export function unprojectRoadX(logicalX: number, wy: number, distanceUnits: number): number {
  if (activeCamera.view === 'top') {
    return logicalX - getRoadCenterX(distanceUnits, wy);
  }
  const ref = projectPoint(0, wy, 0);
  const wx = logicalX / ref.scale + activeCamera.camX;
  return wx - getRoadCenterX(distanceUnits, wy);
}

/**
 * Finds the logical world Y corresponding to a given projected viewport Y (on the ground plane wz = 0).
 * Useful for computing the exact visible road span [topWorldY, bottomWorldY] on any aspect ratio.
 */
export function unprojectGroundY(projY: number): number {
  if (activeCamera.view === 'top') {
    return projY;
  }

  if (activeCamera.view === 'cockpit') {
    const k = (COCKPIT_VIEW_CENTER_Y - projY) / COCKPIT_FOCAL;
    const denom = COCKPIT_SIN - k * COCKPIT_COS;
    if (denom <= 0.025) {
      return -1750;
    }
    const df = (activeCamera.camZ * (COCKPIT_COS + k * COCKPIT_SIN)) / denom;
    const fwd = df + COCKPIT_CAM_FWD;
    return PLAYER_BASE_Y - fwd;
  }

  const k = (CHASE_VIEW_CENTER_Y - projY) / CHASE_FOCAL;
  const denom = CHASE_SIN - k * CHASE_COS;
  if (denom <= 0.08) {
    return -1500;
  }
  const df = (CHASE_CAM_HEIGHT * (CHASE_COS + k * CHASE_SIN)) / denom;
  const fwd = df + CHASE_CAM_FWD;
  return PLAYER_BASE_Y - fwd;
}
