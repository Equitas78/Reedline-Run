import {
  CURB_WIDTH,
  LANE_COUNT,
  LANE_WIDTH,
  LIVERIES,
  PLAYER_BASE_Y,
  ROAD_HALF_WIDTH,
  ROAD_WIDTH,
  SHOULDER_WIDTH,
  VIEW_HEIGHT,
} from './constants';
import { drawCockpitInterior, drawCockpitSky } from './cockpit';
import {
  COCKPIT_HORIZON_Y,
  projectPoint,
  projectRoadPoint,
  setCameraContext,
  unprojectGroundY,
  type ProjectedPoint,
} from './perspective';
import { getRoadAngle, getRoadCenterX } from './roadCurve';
import type {
  ArmyUnit,
  BikerEnemy,
  CameraView,
  EnemyProjectile,
  GameWorld,
  JumpPad,
  MeteorCrater,
  Meteorite,
  OilSlick,
  PickupItem,
  PlayerCar,
  PoliceCar,
  RocketProjectile,
  SceneryProp,
  TrafficCar,
} from './types';

export interface ViewportTransform {
  scale: number;
  centerX: number;
  offsetY: number;
  worldLeft: number;
  worldRight: number;
  worldHeight: number;
}

let lightCanvas: HTMLCanvasElement | null = null;
let lightCtx: CanvasRenderingContext2D | null = null;

function ensureLightBuffer(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} | null {
  if (typeof document === 'undefined') return null;
  const targetW = Math.max(1, Math.floor(width * 0.5));
  const targetH = Math.max(1, Math.floor(height * 0.5));
  if (!lightCanvas) {
    lightCanvas = document.createElement('canvas');
    lightCtx = lightCanvas.getContext('2d');
  }
  if (!lightCtx) return null;
  if (lightCanvas.width !== targetW || lightCanvas.height !== targetH) {
    lightCanvas.width = targetW;
    lightCanvas.height = targetH;
  }
  return { canvas: lightCanvas, ctx: lightCtx };
}

export function computeViewportTransform(
  canvasWidth: number,
  canvasHeight: number,
  cameraView: CameraView = 'chase'
): ViewportTransform {
  // Match horizontal fit to each camera mode so all 4 lanes remain visible on any aspect ratio
  const minWorldWidth =
    cameraView === 'top'
      ? ROAD_WIDTH + CURB_WIDTH * 2 + SHOULDER_WIDTH * 2 + 84
      : cameraView === 'cockpit'
        ? 840
        : ROAD_WIDTH * 1.72 + CURB_WIDTH * 2 + 24;
  const scaleByHeight = canvasHeight / VIEW_HEIGHT;
  const scaleByWidth = canvasWidth / minWorldWidth;
  const scale = Math.min(scaleByHeight, scaleByWidth);

  const centerX = canvasWidth * 0.5;
  const worldHeight = canvasHeight / scale;
  const offsetY = (canvasHeight - VIEW_HEIGHT * scale) * 0.5;
  const halfWorldVisible = (canvasWidth * 0.5) / scale;

  return {
    scale,
    centerX,
    offsetY,
    worldLeft: -halfWorldVisible,
    worldRight: halfWorldVisible,
    worldHeight,
  };
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function fillQuad(
  ctx: CanvasRenderingContext2D,
  p0: ProjectedPoint,
  p1: ProjectedPoint,
  p2: ProjectedPoint,
  p3: ProjectedPoint,
  fillStyle: string | CanvasGradient,
  strokeStyle?: string,
  lineWidth = 1
) {
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.lineTo(p3.x, p3.y);
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();
  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

/**
 * Signed 2D area check (screen space, Y down) to tell whether a quad faces the camera.
 */
function isFaceVisible(p0: ProjectedPoint, p1: ProjectedPoint, p2: ProjectedPoint): boolean {
  const cross = (p1.x - p0.x) * (p2.y - p0.y) - (p1.y - p0.y) * (p2.x - p0.x);
  return cross > 0;
}

type LocalProjector = (lx: number, ly: number, lz: number) => ProjectedPoint;

function makeLocalProjector(
  worldX: number,
  worldY: number,
  baseZ: number,
  angle: number
): LocalProjector {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return (lx: number, ly: number, lz: number) => {
    const rx = lx * cos - ly * sin;
    const ry = lx * sin + ly * cos;
    return projectPoint(worldX + rx, worldY + ry, baseZ + lz);
  };
}

interface BoxColors {
  top: string | CanvasGradient;
  rear: string;
  front?: string;
  left: string;
  right: string;
  stroke?: string;
}

/**
 * Draws an axis-aligned 3D box in an object's local frame projected through the 60° camera.
 * Local coords: x in [x0, x1] (left -> right), y in [y0, y1] (front -> rear), z in [z0, z1] (bottom -> top).
 */
function drawExtrudedBox(
  ctx: CanvasRenderingContext2D,
  pt: LocalProjector,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number,
  colors: BoxColors
) {
  const bFL = pt(x0, y0, z0);
  const bFR = pt(x1, y0, z0);
  const bRR = pt(x1, y1, z0);
  const bRL = pt(x0, y1, z0);

  const tFL = pt(x0, y0, z1);
  const tFR = pt(x1, y0, z1);
  const tRR = pt(x1, y1, z1);
  const tRL = pt(x0, y1, z1);

  // Draw whichever vertical side faces are oriented toward the camera
  if (isFaceVisible(bFL, tFL, tRL)) {
    fillQuad(ctx, bFL, tFL, tRL, bRL, colors.left);
  }
  if (isFaceVisible(bRR, tRR, tFR)) {
    fillQuad(ctx, bRR, tRR, tFR, bFR, colors.right);
  }
  if (colors.front && isFaceVisible(bFR, tFR, tFL)) {
    fillQuad(ctx, bFR, tFR, tFL, bFL, colors.front);
  }
  if (isFaceVisible(bRL, tRL, tRR)) {
    fillQuad(ctx, bRL, tRL, tRR, bRR, colors.rear);
  }

  // Top face always visible from 60° elevated pitch
  fillQuad(ctx, tFL, tFR, tRR, tRL, colors.top, colors.stroke, 0.9);
}

/**
 * Draws a tapered 3D cabin/greenhouse trapezoid (wider at bottom base, narrower at roof).
 */
function drawSlopedCabin(
  ctx: CanvasRenderingContext2D,
  pt: LocalProjector,
  bx0: number,
  bx1: number,
  by0: number,
  by1: number,
  bz: number,
  tx0: number,
  tx1: number,
  ty0: number,
  ty1: number,
  tz: number,
  colors: {
    roof: string;
    frontGlass: string;
    rearGlass: string;
    sideGlass: string;
    roofStripe?: string;
    stripeHalfW?: number;
  }
) {
  const bFL = pt(bx0, by0, bz);
  const bFR = pt(bx1, by0, bz);
  const bRR = pt(bx1, by1, bz);
  const bRL = pt(bx0, by1, bz);

  const tFL = pt(tx0, ty0, tz);
  const tFR = pt(tx1, ty0, tz);
  const tRR = pt(tx1, ty1, tz);
  const tRL = pt(tx0, ty1, tz);

  // Sloped windshield (front)
  fillQuad(ctx, bFL, bFR, tFR, tFL, colors.frontGlass);

  // Visible side windows
  if (isFaceVisible(bFL, tFL, tRL)) {
    fillQuad(ctx, bFL, tFL, tRL, bRL, colors.sideGlass);
  }
  if (isFaceVisible(bRR, tRR, tFR)) {
    fillQuad(ctx, bRR, tRR, tFR, bFR, colors.sideGlass);
  }

  // Sloped rear window (faces the camera!)
  fillQuad(ctx, bRL, tRL, tRR, bRR, colors.rearGlass);

  // Elevated roof panel
  fillQuad(ctx, tFL, tFR, tRR, tRL, colors.roof, 'rgba(255,255,255,0.16)', 0.8);

  if (colors.roofStripe) {
    const sw = colors.stripeHalfW ?? 5.5;
    fillQuad(
      ctx,
      pt(-sw, ty0, tz + 0.2),
      pt(-sw + 4, ty0, tz + 0.2),
      pt(-sw + 4, ty1, tz + 0.2),
      pt(-sw, ty1, tz + 0.2),
      colors.roofStripe
    );
    fillQuad(
      ctx,
      pt(sw - 4, ty0, tz + 0.2),
      pt(sw, ty0, tz + 0.2),
      pt(sw, ty1, tz + 0.2),
      pt(sw - 4, ty1, tz + 0.2),
      colors.roofStripe
    );
  }
}

function traceProjectedStrip(
  ctx: CanvasRenderingContext2D,
  dist: number,
  topWorldY: number,
  bottomWorldY: number,
  leftOffset: number,
  rightOffset: number,
  step = 32
) {
  ctx.beginPath();
  let first = true;
  for (let y = topWorldY; y <= bottomWorldY + step; y += step) {
    const yy = Math.min(y, bottomWorldY);
    const p = projectRoadPoint(dist, leftOffset, yy, 0);
    if (first) {
      ctx.moveTo(p.x, p.y);
      first = false;
    } else {
      ctx.lineTo(p.x, p.y);
    }
    if (yy === bottomWorldY) break;
  }
  for (let y = bottomWorldY; y >= topWorldY - step; y -= step) {
    const yy = Math.max(y, topWorldY);
    const p = projectRoadPoint(dist, rightOffset, yy, 0);
    ctx.lineTo(p.x, p.y);
    if (yy === topWorldY) break;
  }
  ctx.closePath();
}

function traceProjectedLine(
  ctx: CanvasRenderingContext2D,
  dist: number,
  topWorldY: number,
  bottomWorldY: number,
  offset: number,
  step = 32
) {
  ctx.beginPath();
  let first = true;
  for (let y = topWorldY; y <= bottomWorldY + step; y += step) {
    const yy = Math.min(y, bottomWorldY);
    const p = projectRoadPoint(dist, offset, yy, 0);
    if (first) {
      ctx.moveTo(p.x, p.y);
      first = false;
    } else {
      ctx.lineTo(p.x, p.y);
    }
    if (yy === bottomWorldY) break;
  }
}

interface DepthRenderable {
  sortY: number;
  draw: () => void;
}

export function renderWorld(
  ctx: CanvasRenderingContext2D,
  world: GameWorld,
  canvasWidth: number,
  canvasHeight: number,
  cameraView: CameraView = 'chase'
): ViewportTransform {
  const isCockpit = cameraView === 'cockpit';
  const isTop = cameraView === 'top';
  const dist = world.distanceUnits;
  const playerWorldX = getRoadCenterX(dist, world.player.y) + world.player.x;
  const playerJumpZ = world.player.isAirborne ? world.player.jumpHeight * 128 : 0;

  setCameraContext(cameraView, playerWorldX, playerJumpZ);

  const vp = computeViewportTransform(canvasWidth, canvasHeight, cameraView);
  const { scale, centerX, offsetY, worldLeft, worldRight } = vp;
  const w = world.weather;

  ctx.save();

  ctx.fillStyle = isCockpit ? '#1E3A5F' : '#4B6B42';
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  let shakeX = 0;
  let shakeY = 0;
  if (world.shakeTime > 0) {
    const mag = world.shakeIntensity * (world.shakeTime / 0.42);
    shakeX = (Math.random() * 2 - 1) * mag;
    shakeY = (Math.random() * 2 - 1) * mag;
  }

  const tx = centerX + shakeX * scale;
  const ty = offsetY + shakeY * scale;

  ctx.translate(tx, ty);
  ctx.scale(scale, scale);

  const topScreenY = -offsetY / scale - 24;
  const bottomScreenY = VIEW_HEIGHT + offsetY / scale + 48;
  const topWorldY = isCockpit
    ? -1750
    : isTop
      ? topScreenY - 90
      : Math.max(-1400, unprojectGroundY(topScreenY) - 80);
  const bottomWorldY = isCockpit
    ? PLAYER_BASE_Y - 34
    : isTop
      ? bottomScreenY + 90
      : Math.min(915, unprojectGroundY(bottomScreenY) + 70);

  // Near-plane Y limit for cockpit mode so objects passing behind the windshield don't clip
  const cockpitNearY = PLAYER_BASE_Y - 36;

  // 0. Dynamic Sky & Coastal Mountain Horizon (Cockpit / Inside Car view only)
  if (isCockpit) {
    drawCockpitSky(ctx, world, worldLeft, worldRight, topScreenY, COCKPIT_HORIZON_Y);
  }

  // 1. Coastal Landscape (Sea, Surf, Beach, Embankment, Terraced Hills)
  if (isCockpit) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(
      worldLeft - 240,
      COCKPIT_HORIZON_Y - 1,
      worldRight - worldLeft + 480,
      bottomScreenY - COCKPIT_HORIZON_Y + 120
    );
    ctx.clip();
    drawLandscape(ctx, world, worldLeft, worldRight, COCKPIT_HORIZON_Y - 1, bottomScreenY, topWorldY, bottomWorldY);
    ctx.restore();
  } else {
    drawLandscape(ctx, world, worldLeft, worldRight, topScreenY, bottomScreenY, topWorldY, bottomWorldY);
  }

  // 2. Curved Highway, Curbs, Lane Dashes, & Rain Sheen
  drawHighway(ctx, world, topWorldY, bottomWorldY);

  // 3. Flat Asphalt Markings: Skid Marks, Oil Slicks, Meteor Craters, Meteor Target Zones, Rain Splashes
  drawSkidMarks(ctx, world, isCockpit ? cockpitNearY : bottomWorldY + 120);
  for (const slick of world.oilSlicks) {
    if (isCockpit && slick.y > cockpitNearY) continue;
    drawOilSlick(ctx, slick, dist);
  }
  for (const crater of world.craters) {
    if (crater.y >= topWorldY - 60 && crater.y <= (isCockpit ? cockpitNearY : bottomWorldY + 80)) {
      drawMeteorCrater(ctx, crater, dist);
    }
  }
  for (const meteor of world.meteorites) {
    if (isCockpit && meteor.targetY > cockpitNearY) continue;
    drawMeteorTarget(ctx, meteor, dist, world.elapsedTime);
  }
  if (w.rainSplashes.length > 0) {
    drawRainSplashes(ctx, world, isCockpit ? cockpitNearY : bottomWorldY + 120);
  }

  // 4. Sloped Jump Pads (Ramps)
  for (const pad of world.jumpPads) {
    if (isCockpit && pad.y + pad.height * 0.5 > cockpitNearY + 8) continue;
    drawJumpPad(ctx, pad, dist, world.elapsedTime);
  }

  // 5. Back-to-Front Depth-Sorted World Objects
  const queue: DepthRenderable[] = [];

  for (const prop of world.scenery) {
    if (prop.y < topWorldY - 100 || prop.y > (isCockpit ? cockpitNearY : bottomWorldY + 120)) continue;
    queue.push({
      sortY: prop.y,
      draw: () => drawSceneryProp(ctx, prop, dist, world.elapsedTime, w.nightFactor),
    });
  }

  for (const unit of world.armyUnits) {
    if (unit.y < topWorldY - 100 || unit.y > (isCockpit ? cockpitNearY : bottomWorldY + 120)) continue;
    queue.push({
      sortY: unit.y,
      draw: () => drawArmyUnit(ctx, unit, dist),
    });
  }

  // Roadside streetlamps
  const lampPeriod = 360;
  const lampOffset = world.roadScroll % lampPeriod;
  const lampStart = Math.floor((topWorldY - lampOffset) / lampPeriod) * lampPeriod + lampOffset;
  const lampLit = w.nightFactor > 0.15;
  for (let ly = lampStart; ly < bottomWorldY + lampPeriod; ly += lampPeriod) {
    if (ly < topWorldY - 40 || ly > (isCockpit ? cockpitNearY : bottomWorldY + 80)) continue;
    const lampY = ly;
    queue.push({
      sortY: lampY,
      draw: () => drawStreetlampPair(ctx, dist, lampY, lampLit),
    });
  }

  for (const pickup of world.pickups) {
    if (pickup.y < topWorldY - 60 || pickup.y > (isCockpit ? cockpitNearY : bottomWorldY + 80)) continue;
    queue.push({
      sortY: pickup.y,
      draw: () => drawPickup(ctx, pickup, dist),
    });
  }

  for (const car of world.traffic) {
    if (car.y < topWorldY - 120 || car.y > bottomWorldY + 140) continue;
    if (isCockpit && car.y + car.height * 0.44 > PLAYER_BASE_Y - 22) continue;
    queue.push({
      sortY: car.y,
      draw: () => drawTrafficCar(ctx, car, dist, world.elapsedTime, w.nightFactor),
    });
  }

  for (const biker of world.bikers) {
    if (biker.y < topWorldY - 100 || biker.y > bottomWorldY + 120) continue;
    if (isCockpit && biker.y + biker.height * 0.45 > PLAYER_BASE_Y - 22) continue;
    queue.push({
      sortY: biker.y,
      draw: () => drawBikerEnemy(ctx, biker, dist, world.elapsedTime),
    });
  }

  // In cockpit view, the pursuing police car behind the player is visible in the live rear-view mirror
  if (world.police.active && world.police.y <= bottomWorldY + 60) {
    if (!isCockpit || world.police.y + world.police.height * 0.44 <= PLAYER_BASE_Y - 22) {
      queue.push({
        sortY: world.police.y,
        draw: () => drawPoliceCar(ctx, world.police, dist, w.nightFactor),
      });
    }
  }

  for (const rocket of world.rockets) {
    if (isCockpit && rocket.y > cockpitNearY) continue;
    queue.push({
      sortY: rocket.y,
      draw: () => drawRocket(ctx, rocket, dist),
    });
  }

  for (const proj of world.enemyProjectiles) {
    if (proj.y < topWorldY - 100 || proj.y > (isCockpit ? cockpitNearY : bottomWorldY + 100)) continue;
    queue.push({
      sortY: proj.y,
      draw: () => drawEnemyProjectile(ctx, proj, dist),
    });
  }

  // External player car (hidden in Cockpit view since we are sitting inside it!)
  if (!isCockpit) {
    const playerSortY =
      world.player.isAirborne && world.player.jumpHeight > 0.12
        ? bottomWorldY + 250
        : world.player.y;
    queue.push({
      sortY: playerSortY,
      draw: () => drawPlayerCar(ctx, world.player, dist, world.state === 'GAME_OVER', w.nightFactor),
    });
  }

  queue.sort((a, b) => a.sortY - b.sortY);
  for (const item of queue) {
    item.draw();
  }

  // 5b. High-altitude Falling Meteorites drawn cleanly above road objects
  for (const meteor of world.meteorites) {
    if (isCockpit && meteor.y > cockpitNearY) continue;
    drawMeteorite(ctx, meteor, dist);
  }

  // 6. Projected Particles (exhaust, smoke, sparks, explosions)
  drawParticles(ctx, world, isCockpit ? cockpitNearY : bottomWorldY + 120);

  // 7. Perspective Speed Lines
  drawSpeedLines(ctx, world, topWorldY, bottomWorldY);

  // 8. Subtle Atmospheric Horizon Depth Mist (Chase view only; Top has no horizon, Cockpit has real sky)
  if (!isTop && !isCockpit) {
    drawHorizonDepthMist(ctx, world, worldLeft, worldRight, topScreenY);
  }

  ctx.restore();

  // 9. Dynamic Sunset/Dawn Warm Wash & Night Darkness Lightmap with Projected Headlight Cutouts
  const darknessLevel = Math.max(
    0,
    w.nightFactor * 0.8 + w.rainIntensity * 0.14 - w.lightningFlash * 0.55
  );
  if (darknessLevel > 0.02 || w.sunsetFactor > 0.02) {
    drawDynamicLightingOverlay(
      ctx,
      world,
      canvasWidth,
      canvasHeight,
      tx,
      ty,
      scale,
      topWorldY,
      bottomWorldY,
      darknessLevel,
      isCockpit
    );
  }

  // 10. Additive Projected Vehicle Headlight / Taillight / Siren / Lamp / Nitro Blooms
  const lightStrength = Math.min(
    1,
    w.nightFactor * 1.1 + w.sunsetFactor * 0.35 + w.fogIntensity * 0.45 + w.rainIntensity * 0.35
  );
  if (lightStrength > 0.08 || (!isCockpit && world.player.nitroTimer > 0)) {
    ctx.save();
    ctx.translate(tx, ty);
    ctx.scale(scale, scale);
    drawVehicleLightBlooms(ctx, world, topWorldY, bottomWorldY, lightStrength, isCockpit);
    ctx.restore();
  }

  // 11. Drifting Coastal Fog Banks & Horizon Mist Veil
  if (w.fogIntensity > 0.02) {
    ctx.save();
    ctx.translate(tx, ty);
    ctx.scale(scale, scale);
    drawFogOverlay(ctx, world, worldLeft, worldRight, topScreenY, bottomScreenY);
    ctx.restore();
  }

  // 12. Wind-Driven Rain Streaks (outside the windshield in Cockpit view!)
  if (w.rainIntensity > 0.02) {
    ctx.save();
    ctx.translate(tx, ty);
    ctx.scale(scale, scale);
    drawRainStreaks(ctx, world);
    ctx.restore();
  }

  // 13. Lightning Flash Screen Glint
  if (w.lightningFlash > 0.02) {
    ctx.save();
    ctx.fillStyle = `rgba(224, 242, 254, ${w.lightningFlash * 0.28})`;
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    ctx.restore();
  }

  // 14. Projected Floating Callouts
  ctx.save();
  ctx.translate(tx, ty);
  ctx.scale(scale, scale);
  drawFloatingTexts(ctx, world, isCockpit);
  ctx.restore();

  // 14b. Driver Cockpit Interior Overlay (Hood, Wipers, Mirror, Dashboard, Steering Wheel)
  if (isCockpit) {
    drawCockpitInterior(ctx, world, canvasWidth, canvasHeight);
  }

  // 15. Impact Flash Vignette
  if (world.crashFlash > 0) {
    ctx.save();
    const grad = ctx.createRadialGradient(
      canvasWidth * 0.5,
      canvasHeight * 0.5,
      Math.min(canvasWidth, canvasHeight) * 0.18,
      canvasWidth * 0.5,
      canvasHeight * 0.5,
      Math.max(canvasWidth, canvasHeight) * 0.72
    );
    grad.addColorStop(0, `rgba(220, 38, 38, ${world.crashFlash * 0.08})`);
    grad.addColorStop(1, `rgba(185, 28, 28, ${world.crashFlash * 0.48})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    ctx.restore();
  }

  return vp;
}

function drawHorizonDepthMist(
  ctx: CanvasRenderingContext2D,
  world: GameWorld,
  worldLeft: number,
  worldRight: number,
  topScreenY: number
) {
  const w = world.weather;
  const mistH = 225;
  const grad = ctx.createLinearGradient(0, topScreenY, 0, topScreenY + mistH);

  if (w.nightFactor > 0.5) {
    grad.addColorStop(0, `rgba(8, 15, 34, ${0.56 * w.nightFactor})`);
    grad.addColorStop(1, 'rgba(8, 15, 34, 0)');
  } else if (w.sunsetFactor > 0.25) {
    grad.addColorStop(0, `rgba(251, 146, 60, ${0.34 * w.sunsetFactor})`);
    grad.addColorStop(1, 'rgba(251, 146, 60, 0)');
  } else {
    grad.addColorStop(0, 'rgba(186, 230, 253, 0.34)');
    grad.addColorStop(0.45, 'rgba(224, 242, 254, 0.12)');
    grad.addColorStop(1, 'rgba(224, 242, 254, 0)');
  }

  ctx.fillStyle = grad;
  ctx.fillRect(worldLeft - 80, topScreenY, worldRight - worldLeft + 160, mistH);
}

function drawJumpPad(
  ctx: CanvasRenderingContext2D,
  pad: JumpPad,
  dist: number,
  elapsed: number
) {
  const worldX = getRoadCenterX(dist, pad.y) + pad.x;
  const roadAng = getRoadAngle(dist, pad.y);
  const hw = pad.width * 0.5;
  const hh = pad.height * 0.5;
  const rampH = 17;
  const pt = makeLocalProjector(worldX, pad.y, 0, roadAng);

  // Ground shadow cast forward under elevated launch lip
  fillQuad(
    ctx,
    pt(-hw + 3, -hh - 14, 0),
    pt(hw + 7, -hh - 14, 0),
    pt(hw + 6, hh, 0),
    pt(-hw + 2, hh, 0),
    'rgba(8, 12, 20, 0.48)'
  );

  // Side vertical triangular/wedge struts so ramp elevation is visibly 3D
  const bFL = pt(-hw, -hh, 0);
  const bFR = pt(hw, -hh, 0);
  const bRL = pt(-hw, hh, 0);
  const bRR = pt(hw, hh, 0);
  const tFL = pt(-hw, -hh, rampH);
  const tFR = pt(hw, -hh, rampH);

  // Left wedge side
  if (isFaceVisible(bFL, tFL, bRL)) {
    ctx.beginPath();
    ctx.moveTo(bFL.x, bFL.y);
    ctx.lineTo(tFL.x, tFL.y);
    ctx.lineTo(bRL.x, bRL.y);
    ctx.closePath();
    ctx.fillStyle = '#0F172A';
    ctx.fill();
  }
  // Right wedge side
  if (isFaceVisible(bRR, tFR, bFR)) {
    ctx.beginPath();
    ctx.moveTo(bRR.x, bRR.y);
    ctx.lineTo(tFR.x, tFR.y);
    ctx.lineTo(bFR.x, bFR.y);
    ctx.closePath();
    ctx.fillStyle = '#0F172A';
    ctx.fill();
  }

  // Sloped ramp metal deck (low at +hh -> elevated at -hh)
  const deckGrad = ctx.createLinearGradient(0, bRL.y, 0, tFL.y);
  deckGrad.addColorStop(0, '#1E293B');
  deckGrad.addColorStop(0.55, '#334155');
  deckGrad.addColorStop(1, '#64748B');
  fillQuad(ctx, tFL, tFR, bRR, bRL, deckGrad);

  // Bright amber side hazard rails along sloped edges
  fillQuad(
    ctx,
    pt(-hw, -hh, rampH + 0.3),
    pt(-hw + 6, -hh, rampH + 0.3),
    pt(-hw + 6, hh, 0.3),
    pt(-hw, hh, 0.3),
    '#F59E0B'
  );
  fillQuad(
    ctx,
    pt(hw - 6, -hh, rampH + 0.3),
    pt(hw, -hh, rampH + 0.3),
    pt(hw, hh, 0.3),
    pt(hw - 6, hh, 0.3),
    '#F59E0B'
  );

  // Glowing cyan elevated launch lip
  fillQuad(
    ctx,
    pt(-hw + 6, -hh, rampH + 0.4),
    pt(hw - 6, -hh, rampH + 0.4),
    pt(hw - 6, -hh + 6, rampH * 0.93 + 0.4),
    pt(-hw + 6, -hh + 6, rampH * 0.93 + 0.4),
    '#38BDF8'
  );

  // Three animated forward launch chevrons directly on the sloped deck
  const phase = (elapsed * 5.2) % 3;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < 3; i++) {
    const cy = hh - 18 - i * 22;
    const tLow = (hh - (cy + 7)) / pad.height;
    const tTip = (hh - (cy - 7)) / pad.height;
    const pLeft = pt(-16, cy + 7, rampH * tLow + 0.6);
    const pTip = pt(0, cy - 7, rampH * tTip + 0.6);
    const pRight = pt(16, cy + 7, rampH * tLow + 0.6);
    const active = Math.abs(phase - i) < 0.7 || Math.abs(phase - (i + 3)) < 0.7;

    ctx.strokeStyle = active ? '#FEF08A' : 'rgba(245, 158, 11, 0.58)';
    ctx.lineWidth = Math.max(2, 3.8 * pTip.scale);
    ctx.beginPath();
    ctx.moveTo(pLeft.x, pLeft.y);
    ctx.lineTo(pTip.x, pTip.y);
    ctx.lineTo(pRight.x, pRight.y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawDynamicLightingOverlay(
  ctx: CanvasRenderingContext2D,
  world: GameWorld,
  canvasWidth: number,
  canvasHeight: number,
  tx: number,
  ty: number,
  scale: number,
  topWorldY: number,
  bottomWorldY: number,
  darknessLevel: number,
  isCockpit = false
) {
  const w = world.weather;
  const dist = world.distanceUnits;
  const nearY = PLAYER_BASE_Y - 34;

  if (w.sunsetFactor > 0.02) {
    ctx.save();
    const sunGrad = ctx.createLinearGradient(0, 0, canvasWidth, canvasHeight);
    sunGrad.addColorStop(0, `rgba(249, 115, 22, ${w.sunsetFactor * 0.24})`);
    sunGrad.addColorStop(0.55, `rgba(217, 70, 95, ${w.sunsetFactor * 0.16})`);
    sunGrad.addColorStop(1, `rgba(49, 46, 129, ${w.sunsetFactor * 0.24})`);
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    ctx.restore();
  }

  if (darknessLevel <= 0.02) return;

  const buf = ensureLightBuffer(canvasWidth, canvasHeight);
  if (!buf) return;
  const { canvas: lCanvas, ctx: lCtx } = buf;
  const halfScale = 0.5;

  lCtx.save();
  lCtx.setTransform(1, 0, 0, 1, 0, 0);
  lCtx.globalCompositeOperation = 'source-over';
  lCtx.clearRect(0, 0, lCanvas.width, lCanvas.height);

  const clampedDark = Math.min(isCockpit ? 0.72 : 0.86, darknessLevel);
  lCtx.fillStyle = `rgba(6, 10, 22, ${clampedDark})`;
  lCtx.fillRect(0, 0, lCanvas.width, lCanvas.height);

  lCtx.globalCompositeOperation = 'destination-out';
  lCtx.translate(tx * halfScale, ty * halfScale);
  lCtx.scale(scale * halfScale, scale * halfScale);

  const cutBeam = (
    worldX: number,
    worldY: number,
    angle: number,
    halfW: number,
    halfH: number,
    beamLen: number,
    spreadX: number,
    haloRadius: number,
    strength = 0.96,
    skipHalo = false
  ) => {
    const pt = makeLocalProjector(worldX, worldY, 0, angle);
    const nL = pt(-halfW * 0.85, -halfH, 8);
    const nR = pt(halfW * 0.85, -halfH, 8);
    const fL = pt(-spreadX, -halfH - beamLen, 0);
    const fR = pt(spreadX, -halfH - beamLen, 0);
    const nearMid = pt(0, -halfH, 8);
    const farMid = pt(0, -halfH - beamLen, 0);

    const grad = lCtx.createLinearGradient(nearMid.x, nearMid.y, farMid.x, farMid.y);
    grad.addColorStop(0, `rgba(0, 0, 0, ${strength})`);
    grad.addColorStop(0.58, `rgba(0, 0, 0, ${strength * 0.72})`);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

    lCtx.fillStyle = grad;
    lCtx.beginPath();
    lCtx.moveTo(nL.x, nL.y);
    lCtx.lineTo(fL.x, fL.y);
    lCtx.lineTo(fR.x, fR.y);
    lCtx.lineTo(nR.x, nR.y);
    lCtx.closePath();
    lCtx.fill();

    if (!skipHalo) {
      const center = pt(0, 0, 10);
      const r = haloRadius * center.scale;
      const halo = lCtx.createRadialGradient(center.x, center.y, r * 0.15, center.x, center.y, r);
      halo.addColorStop(0, `rgba(0, 0, 0, ${strength * 0.9})`);
      halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
      lCtx.fillStyle = halo;
      lCtx.beginPath();
      lCtx.arc(center.x, center.y, r, 0, Math.PI * 2);
      lCtx.fill();
    }
  };

  // 1. Player Headlights
  if (world.state !== 'GAME_OVER') {
    const p = world.player;
    const px = getRoadCenterX(dist, p.y) + p.x;
    if (isCockpit) {
      // Sweeping forward headlight beams starting cleanly ahead of the hood
      cutBeam(px, p.y, p.angle, p.width * 0.65, p.height * 0.55, 620, 210, 0, 0.98, true);
    } else {
      cutBeam(px, p.y, p.angle, p.width * 0.5, p.height * 0.5, 420, 145, 95, 0.98);
    }
  }

  // 2. Traffic Headlights & Tail Halos
  for (const car of world.traffic) {
    if (isCockpit && car.y + car.height * 0.44 > nearY) continue;
    const cx = getRoadCenterX(dist, car.y) + car.x;
    cutBeam(
      cx,
      car.y,
      car.angle,
      car.width * 0.5,
      car.height * 0.5,
      car.kind === 'truck' ? 240 : 195,
      78,
      68,
      0.86
    );
  }

  // 3. Police Headlights & Siren Halo
  if (world.police.active && world.police.y <= bottomWorldY + 60) {
    if (!isCockpit || world.police.y + world.police.height * 0.44 <= nearY) {
      const pol = world.police;
      const px = getRoadCenterX(dist, pol.y) + pol.x;
      cutBeam(px, pol.y, pol.angle, pol.width * 0.5, pol.height * 0.5, 280, 102, 130, 0.94);
    }
  }

  // 4. Roadside Streetlamps
  if (w.nightFactor > 0.15) {
    const lampPeriod = 360;
    const lampOffset = world.roadScroll % lampPeriod;
    const lampStart = Math.floor((topWorldY - lampOffset) / lampPeriod) * lampPeriod + lampOffset;
    for (let y = lampStart; y < bottomWorldY + lampPeriod; y += lampPeriod) {
      if (isCockpit && y > nearY) continue;
      for (const offset of [-ROAD_HALF_WIDTH - 14, ROAD_HALF_WIDTH + 14]) {
        const p = projectRoadPoint(dist, offset, y, 0);
        const r = 135 * p.scale;
        const g = lCtx.createRadialGradient(p.x, p.y, r * 0.08, p.x, p.y, r);
        g.addColorStop(0, `rgba(0, 0, 0, ${0.78 * w.nightFactor})`);
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');
        lCtx.fillStyle = g;
        lCtx.beginPath();
        lCtx.arc(p.x, p.y, r, 0, Math.PI * 2);
        lCtx.fill();
      }
    }
  }

  // 5. Pickups, Jump Pads, & Rockets
  for (const item of world.pickups) {
    if (isCockpit && item.y > nearY) continue;
    const p = projectRoadPoint(dist, item.x, item.y, 14);
    const r = 62 * p.scale;
    const g = lCtx.createRadialGradient(p.x, p.y, 4, p.x, p.y, r);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.88)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    lCtx.fillStyle = g;
    lCtx.beginPath();
    lCtx.arc(p.x, p.y, r, 0, Math.PI * 2);
    lCtx.fill();
  }

  for (const pad of world.jumpPads) {
    if (isCockpit && pad.y > nearY) continue;
    const p = projectRoadPoint(dist, pad.x, pad.y, 8);
    const r = 82 * p.scale;
    const g = lCtx.createRadialGradient(p.x, p.y, 8, p.x, p.y, r);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.84)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    lCtx.fillStyle = g;
    lCtx.beginPath();
    lCtx.arc(p.x, p.y, r, 0, Math.PI * 2);
    lCtx.fill();
  }

  for (const r of world.rockets) {
    if (isCockpit && r.y > nearY) continue;
    const p = projectRoadPoint(dist, r.x, r.y, 14);
    const rad = 76 * p.scale;
    const g = lCtx.createRadialGradient(p.x, p.y, 4, p.x, p.y, rad);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.95)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    lCtx.fillStyle = g;
    lCtx.beginPath();
    lCtx.arc(p.x, p.y, rad, 0, Math.PI * 2);
    lCtx.fill();
  }

  // 6. Challenge Hazards Glow Cutouts
  for (const m of world.meteorites) {
    if (isCockpit && m.y > nearY) continue;
    const pm = projectRoadPoint(dist, m.x, m.y, m.z);
    const rad = 110 * pm.scale;
    const g = lCtx.createRadialGradient(pm.x, pm.y, 6, pm.x, pm.y, rad);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.96)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    lCtx.fillStyle = g;
    lCtx.beginPath();
    lCtx.arc(pm.x, pm.y, rad, 0, Math.PI * 2);
    lCtx.fill();

    if (!isCockpit || m.targetY <= nearY) {
      const pt = projectRoadPoint(dist, m.targetX, m.targetY, 0);
      const tr = 75 * pt.scale;
      const tg = lCtx.createRadialGradient(pt.x, pt.y, 6, pt.x, pt.y, tr);
      tg.addColorStop(0, 'rgba(0, 0, 0, 0.78)');
      tg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      lCtx.fillStyle = tg;
      lCtx.beginPath();
      lCtx.arc(pt.x, pt.y, tr, 0, Math.PI * 2);
      lCtx.fill();
    }
  }

  for (const c of world.craters) {
    if (c.glow <= 0.1 || (isCockpit && c.y > nearY)) continue;
    const pc = projectRoadPoint(dist, c.x, c.y, 2);
    const r = 70 * pc.scale;
    const g = lCtx.createRadialGradient(pc.x, pc.y, 4, pc.x, pc.y, r);
    g.addColorStop(0, `rgba(0, 0, 0, ${0.85 * c.glow})`);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    lCtx.fillStyle = g;
    lCtx.beginPath();
    lCtx.arc(pc.x, pc.y, r, 0, Math.PI * 2);
    lCtx.fill();
  }

  for (const b of world.bikers) {
    if (isCockpit && b.y > nearY) continue;
    const pb = projectRoadPoint(dist, b.x, b.y, 12);
    const r = 68 * pb.scale;
    const g = lCtx.createRadialGradient(pb.x, pb.y, 4, pb.x, pb.y, r);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.9)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    lCtx.fillStyle = g;
    lCtx.beginPath();
    lCtx.arc(pb.x, pb.y, r, 0, Math.PI * 2);
    lCtx.fill();
  }

  for (const proj of world.enemyProjectiles) {
    if (isCockpit && proj.y > nearY) continue;
    const pp = projectRoadPoint(dist, proj.x, proj.y, 12);
    const r = (proj.kind === 'biker_rocket' ? 84 : 46) * pp.scale;
    const g = lCtx.createRadialGradient(pp.x, pp.y, 3, pp.x, pp.y, r);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.94)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    lCtx.fillStyle = g;
    lCtx.beginPath();
    lCtx.arc(pp.x, pp.y, r, 0, Math.PI * 2);
    lCtx.fill();
  }

  for (const unit of world.armyUnits) {
    if (unit.muzzleFlash <= 0.05 || (isCockpit && unit.y > nearY)) continue;
    const pu = projectRoadPoint(dist, unit.x, unit.y, 20);
    const r = 95 * pu.scale;
    const g = lCtx.createRadialGradient(pu.x, pu.y, 6, pu.x, pu.y, r);
    g.addColorStop(0, `rgba(0, 0, 0, ${0.95 * unit.muzzleFlash})`);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    lCtx.fillStyle = g;
    lCtx.beginPath();
    lCtx.arc(pu.x, pu.y, r, 0, Math.PI * 2);
    lCtx.fill();
  }

  lCtx.restore();

  ctx.save();
  ctx.drawImage(lCanvas, 0, 0, canvasWidth, canvasHeight);
  ctx.restore();
}

function drawVehicleLightBlooms(
  ctx: CanvasRenderingContext2D,
  world: GameWorld,
  topWorldY: number,
  bottomWorldY: number,
  strength: number,
  isCockpit = false
) {
  const w = world.weather;
  const dist = world.distanceUnits;
  const wetBoost = 1 + w.rainIntensity * 0.45;
  const nearY = PLAYER_BASE_Y - 34;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // Streetlamp light pools & lantern halos
  if (w.nightFactor > 0.15) {
    const lampPeriod = 360;
    const lampOffset = world.roadScroll % lampPeriod;
    const lampStart = Math.floor((topWorldY - lampOffset) / lampPeriod) * lampPeriod + lampOffset;
    const lampAlpha = 0.24 * w.nightFactor * wetBoost;

    for (let y = lampStart; y < bottomWorldY + lampPeriod; y += lampPeriod) {
      if (isCockpit && y > nearY) continue;
      for (const offset of [-ROAD_HALF_WIDTH - 12, ROAD_HALF_WIDTH + 12]) {
        const groundP = projectRoadPoint(dist, offset, y, 0);
        const r = 115 * groundP.scale;
        const g = ctx.createRadialGradient(groundP.x, groundP.y, 2, groundP.x, groundP.y, r);
        g.addColorStop(0, `rgba(253, 224, 71, ${Math.min(0.42, lampAlpha * 1.3)})`);
        g.addColorStop(0.42, `rgba(245, 158, 11, ${lampAlpha * 0.5})`);
        g.addColorStop(1, 'rgba(245, 158, 11, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(groundP.x, groundP.y, r, r * 0.72, 0, 0, Math.PI * 2);
        ctx.fill();

        const bulbP = projectRoadPoint(dist, offset, y, 92);
        const br = 22 * bulbP.scale;
        const bg = ctx.createRadialGradient(bulbP.x, bulbP.y, 1, bulbP.x, bulbP.y, br);
        bg.addColorStop(0, `rgba(254, 249, 195, ${0.65 * w.nightFactor})`);
        bg.addColorStop(1, 'rgba(245, 158, 11, 0)');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(bulbP.x, bulbP.y, br, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Player headlights, taillights, and nitro afterburner bloom
  if (world.state !== 'GAME_OVER') {
    const p = world.player;
    const baseZ = p.isAirborne ? p.jumpHeight * 125 : 0;
    const px = getRoadCenterX(dist, p.y) + p.x;
    const pt = makeLocalProjector(px, p.y, baseZ, p.angle);

    if (strength > 0.08) {
      const beamAlpha = Math.min(0.4, 0.24 * strength * wetBoost);
      const beamStart = isCockpit ? -p.height * 0.56 : -p.height * 0.48;
      const beamLen = isCockpit ? 460 : 320;
      const nearMid = pt(0, beamStart, 8);
      const farMid = pt(0, beamStart - beamLen, 0);
      const grad = ctx.createLinearGradient(nearMid.x, nearMid.y, farMid.x, farMid.y);
      grad.addColorStop(0, `rgba(254, 249, 195, ${beamAlpha})`);
      grad.addColorStop(0.55, `rgba(254, 243, 199, ${beamAlpha * 0.42})`);
      grad.addColorStop(1, 'rgba(254, 243, 199, 0)');

      fillQuad(
        ctx,
        pt(-p.width * 0.4, beamStart, 8),
        pt(-p.width * 0.14, beamStart, 8),
        pt(-8, beamStart - beamLen, 0),
        pt(-108, beamStart - beamLen, 0),
        grad
      );
      fillQuad(
        ctx,
        pt(p.width * 0.14, beamStart, 8),
        pt(p.width * 0.4, beamStart, 8),
        pt(108, beamStart - beamLen, 0),
        pt(8, beamStart - beamLen, 0),
        grad
      );

      if (!isCockpit) {
        const tailP = pt(0, p.height * 0.5 + 8, 8);
        const tailR = (38 + w.rainIntensity * 28) * tailP.scale;
        const tailAlpha = Math.min(0.65, (p.braking ? 0.52 : 0.28) * strength * wetBoost);
        const tGrad = ctx.createRadialGradient(tailP.x, tailP.y, 2, tailP.x, tailP.y, tailR);
        tGrad.addColorStop(0, `rgba(239, 68, 68, ${tailAlpha})`);
        tGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = tGrad;
        ctx.beginPath();
        ctx.ellipse(tailP.x, tailP.y, tailR * 0.85, tailR * 0.58, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (!isCockpit && p.nitroTimer > 0) {
      const nP = pt(0, p.height * 0.5 + 18, 6);
      const nR = 68 * nP.scale;
      const nGrad = ctx.createRadialGradient(nP.x, nP.y, 2, nP.x, nP.y, nR);
      nGrad.addColorStop(0, `rgba(56, 189, 248, ${Math.min(0.75, 0.52 * wetBoost)})`);
      nGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = nGrad;
      ctx.beginPath();
      ctx.ellipse(nP.x, nP.y, nR * 0.72, nR * 0.95, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Traffic headlights & taillights
  if (strength > 0.08) {
    for (const car of world.traffic) {
      if (isCockpit && car.y + car.height * 0.44 > nearY) continue;
      const cx = getRoadCenterX(dist, car.y) + car.x;
      const pt = makeLocalProjector(cx, car.y, 0, car.angle);
      const hLen = car.kind === 'truck' ? 175 : 145;
      const headAlpha = Math.min(0.3, 0.18 * strength * wetBoost);
      const nearM = pt(0, -car.height * 0.48, 8);
      const farM = pt(0, -car.height * 0.5 - hLen, 0);
      const hGrad = ctx.createLinearGradient(nearM.x, nearM.y, farM.x, farM.y);
      hGrad.addColorStop(0, `rgba(254, 249, 195, ${headAlpha})`);
      hGrad.addColorStop(1, 'rgba(254, 249, 195, 0)');

      fillQuad(
        ctx,
        pt(-car.width * 0.38, -car.height * 0.48, 8),
        pt(car.width * 0.38, -car.height * 0.48, 8),
        pt(56, -car.height * 0.5 - hLen, 0),
        pt(-56, -car.height * 0.5 - hLen, 0),
        hGrad
      );

      const tailP = pt(0, car.height * 0.5 + 6, 8);
      const tR = (30 + w.rainIntensity * 28) * tailP.scale;
      const tAlpha = Math.min(0.55, 0.28 * strength * wetBoost);
      const tGrad = ctx.createRadialGradient(tailP.x, tailP.y, 2, tailP.x, tailP.y, tR);
      tGrad.addColorStop(0, `rgba(239, 68, 68, ${tAlpha})`);
      tGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = tGrad;
      ctx.beginPath();
      ctx.ellipse(tailP.x, tailP.y, tR * 0.8, tR * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Police siren blooms
    if (world.police.active && world.police.y <= bottomWorldY + 60) {
      if (!isCockpit || world.police.y + world.police.height * 0.44 <= nearY) {
        const pol = world.police;
        const px = getRoadCenterX(dist, pol.y) + pol.x;
        const pt = makeLocalProjector(px, pol.y, 0, pol.angle);
        const redOn = Math.sin(pol.sirenPhase * 16) > 0;
        const mainColor = redOn ? 'rgba(239, 68, 68,' : 'rgba(56, 189, 248,';
        const secColor = redOn ? 'rgba(56, 189, 248,' : 'rgba(239, 68, 68,';
        const sAlpha = Math.min(0.54, 0.32 * strength * wetBoost);

        const pL = pt(-18, -4, 28);
        const pR = pt(18, -4, 28);
        const r = 102 * pL.scale;

        const g1 = ctx.createRadialGradient(pL.x, pL.y, 3, pL.x, pL.y, r);
        g1.addColorStop(0, `${mainColor} ${sAlpha})`);
        g1.addColorStop(1, `${mainColor} 0)`);
        ctx.fillStyle = g1;
        ctx.beginPath();
        ctx.arc(pL.x, pL.y, r, 0, Math.PI * 2);
        ctx.fill();

        const g2 = ctx.createRadialGradient(pR.x, pR.y, 3, pR.x, pR.y, r);
        g2.addColorStop(0, `${secColor} ${sAlpha})`);
        g2.addColorStop(1, `${secColor} 0)`);
        ctx.fillStyle = g2;
        ctx.beginPath();
        ctx.arc(pR.x, pR.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  ctx.restore();
}

function drawStreetlampPair(
  ctx: CanvasRenderingContext2D,
  dist: number,
  y: number,
  lit: boolean
) {
  const poleH = 92;

  for (const side of [-1, 1] as const) {
    const baseOffset = side * (ROAD_HALF_WIDTH + CURB_WIDTH + 22);
    const armOffset = side * (ROAD_HALF_WIDTH + CURB_WIDTH - 6);

    const pBase = projectRoadPoint(dist, baseOffset, y, 0);
    const pTop = projectRoadPoint(dist, baseOffset, y, poleH);
    const pHead = projectRoadPoint(dist, armOffset, y, poleH);

    // Pole shadow on shoulder
    const pShadow = projectRoadPoint(dist, baseOffset + 18, y + 14, 0);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.lineWidth = Math.max(1.5, 4 * pBase.scale);
    ctx.beginPath();
    ctx.moveTo(pBase.x, pBase.y);
    ctx.lineTo(pShadow.x, pShadow.y);
    ctx.stroke();

    // Vertical metallic pole
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = Math.max(2, 4.2 * pBase.scale);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pBase.x, pBase.y);
    ctx.lineTo(pTop.x, pTop.y);
    ctx.lineTo(pHead.x, pHead.y);
    ctx.stroke();

    // Base pedestal
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.ellipse(pBase.x, pBase.y, 4.5 * pBase.scale, 3 * pBase.scale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Lamp housing + bulb
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.ellipse(pHead.x, pHead.y - 1.5 * pHead.scale, 6 * pHead.scale, 3.2 * pHead.scale, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = lit ? '#FEF08A' : '#E2E8F0';
    ctx.beginPath();
    ctx.arc(pHead.x, pHead.y, 3.8 * pHead.scale, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawRainSplashes(
  ctx: CanvasRenderingContext2D,
  world: GameWorld,
  maxWorldY = 9999
) {
  const dist = world.distanceUnits;
  ctx.save();
  ctx.lineWidth = 1.2;
  for (const sp of world.weather.rainSplashes) {
    if (sp.y > maxWorldY) continue;
    const p = projectRoadPoint(dist, sp.x, sp.y, 0);
    const t = 1 - sp.life / sp.maxLife;
    const alpha = (1 - t) * 0.45 * world.weather.rainIntensity;
    const r = sp.radius * (0.35 + t * 0.9) * p.scale;
    ctx.strokeStyle = `rgba(226, 232, 240, ${alpha})`;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r, r * 0.65, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawRainStreaks(ctx: CanvasRenderingContext2D, world: GameWorld) {
  const w = world.weather;
  const activeCount = Math.floor(w.rainDrops.length * w.rainIntensity);
  if (activeCount <= 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = 1.4;
  const baseColor = w.nightFactor > 0.4 ? '186, 230, 253' : '226, 232, 240';

  for (let i = 0; i < activeCount; i++) {
    const d = w.rainDrops[i];
    const alpha = d.alpha * (0.55 + w.rainIntensity * 0.45);
    ctx.strokeStyle = `rgba(${baseColor}, ${alpha})`;
    ctx.beginPath();
    ctx.moveTo(d.x, d.y);
    ctx.lineTo(d.x - d.len * 0.24, d.y + d.len);
    ctx.stroke();
  }

  ctx.restore();
}

function drawFogOverlay(
  ctx: CanvasRenderingContext2D,
  world: GameWorld,
  worldLeft: number,
  worldRight: number,
  topScreenY: number,
  bottomScreenY: number
) {
  const w = world.weather;
  const f = w.fogIntensity;
  const fullW = worldRight - worldLeft + 120;

  const r = Math.round(218 - w.nightFactor * 165 + w.sunsetFactor * 24);
  const g = Math.round(228 - w.nightFactor * 164 - w.sunsetFactor * 18);
  const b = Math.round(236 - w.nightFactor * 148 - w.sunsetFactor * 24);

  ctx.save();

  const horizonGrad = ctx.createLinearGradient(0, topScreenY, 0, bottomScreenY);
  horizonGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${0.78 * f})`);
  horizonGrad.addColorStop(0.36, `rgba(${r}, ${g}, ${b}, ${0.44 * f})`);
  horizonGrad.addColorStop(0.72, `rgba(${r}, ${g}, ${b}, ${0.14 * f})`);
  horizonGrad.addColorStop(1, `rgba(${r}, ${g}, ${b}, ${0.2 * f})`);
  ctx.fillStyle = horizonGrad;
  ctx.fillRect(worldLeft - 60, topScreenY, fullW, bottomScreenY - topScreenY);

  for (const bank of w.fogBanks) {
    const grad = ctx.createRadialGradient(bank.x, bank.y, 10, bank.x, bank.y, bank.radiusX);
    grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${bank.alpha * f})`);
    grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    ctx.fillStyle = grad;
    ctx.save();
    ctx.translate(bank.x, bank.y);
    ctx.scale(1, bank.radiusY / bank.radiusX);
    ctx.beginPath();
    ctx.arc(0, 0, bank.radiusX, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

function drawLandscape(
  ctx: CanvasRenderingContext2D,
  world: GameWorld,
  worldLeft: number,
  worldRight: number,
  topScreenY: number,
  bottomScreenY: number,
  topWorldY: number,
  bottomWorldY: number
) {
  const dist = world.distanceUnits;
  const leftRoadOuter = -ROAD_HALF_WIDTH - CURB_WIDTH - SHOULDER_WIDTH;
  const rightRoadOuter = ROAD_HALF_WIDTH + CURB_WIDTH + SHOULDER_WIDTH;

  // Base right hillside fill across whole canvas
  const hillGrad = ctx.createLinearGradient(220, 0, Math.max(760, worldRight), 0);
  hillGrad.addColorStop(0, '#6B8A56');
  hillGrad.addColorStop(0.45, '#5B7C49');
  hillGrad.addColorStop(1, '#49683A');
  ctx.fillStyle = hillGrad;
  ctx.fillRect(worldLeft - 140, topScreenY - 40, worldRight - worldLeft + 280, bottomScreenY - topScreenY + 80);

  // Terraced hillside earth contours projected along the curve
  ctx.fillStyle = 'rgba(214, 198, 165, 0.14)';
  const terracePeriod = 260;
  const offset = world.roadScroll % terracePeriod;
  const terraceStart = Math.floor((topWorldY - offset) / terracePeriod) * terracePeriod + offset;
  for (let y = terraceStart; y < bottomWorldY + terracePeriod; y += terracePeriod) {
    const p = projectRoadPoint(dist, rightRoadOuter + 240, y, 0);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 165 * p.scale, 62 * p.scale, 0.14, 0, Math.PI * 2);
    ctx.fill();
  }

  // Left side: Deep Mediterranean Sea -> Shallow Turquoise -> Surf -> Golden Beach -> Verge
  const vergeWidth = 86;
  const beachWidth = 58;
  const shallowWidth = 68;
  const vergeLeft = leftRoadOuter - vergeWidth;
  const beachLeft = vergeLeft - beachWidth;
  const shallowLeft = beachLeft - shallowWidth;

  // Deep sea polygon up to road left
  const seaGrad = ctx.createLinearGradient(worldLeft - 140, 0, -240, 0);
  seaGrad.addColorStop(0, '#0C4A6E');
  seaGrad.addColorStop(0.55, '#0E7490');
  seaGrad.addColorStop(1, '#0D9488');
  ctx.fillStyle = seaGrad;
  ctx.beginPath();
  const topLeftSea = projectRoadPoint(dist, leftRoadOuter + 12, topWorldY, 0);
  ctx.moveTo(worldLeft - 240, topLeftSea.y - 60);
  for (let y = topWorldY; y <= bottomWorldY + 36; y += 36) {
    const yy = Math.min(y, bottomWorldY);
    const p = projectRoadPoint(dist, leftRoadOuter + 12, yy, 0);
    ctx.lineTo(p.x, p.y);
    if (yy === bottomWorldY) break;
  }
  ctx.lineTo(worldLeft - 240, bottomScreenY + 60);
  ctx.closePath();
  ctx.fill();

  // Shallow turquoise coastal water
  ctx.fillStyle = '#2DD4BF';
  ctx.beginPath();
  let first = true;
  for (let y = topWorldY; y <= bottomWorldY + 36; y += 36) {
    const yy = Math.min(y, bottomWorldY);
    const wave =
      Math.sin((yy - world.roadScroll) * 0.011) * 14 +
      Math.cos((yy - world.roadScroll) * 0.023) * 6;
    const p = projectRoadPoint(dist, shallowLeft + wave, yy, 0);
    if (first) {
      ctx.moveTo(p.x, p.y);
      first = false;
    } else {
      ctx.lineTo(p.x, p.y);
    }
    if (yy === bottomWorldY) break;
  }
  for (let y = bottomWorldY; y >= topWorldY - 36; y -= 36) {
    const yy = Math.max(y, topWorldY);
    const p = projectRoadPoint(dist, leftRoadOuter + 12, yy, 0);
    ctx.lineTo(p.x, p.y);
    if (yy === topWorldY) break;
  }
  ctx.closePath();
  ctx.fill();

  // Sea-foam surf line
  ctx.strokeStyle = 'rgba(240, 253, 250, 0.72)';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  first = true;
  for (let y = topWorldY; y <= bottomWorldY + 28; y += 28) {
    const yy = Math.min(y, bottomWorldY);
    const surfPhase = Math.sin(world.elapsedTime * 2.4 + (yy - world.roadScroll) * 0.018) * 5;
    const coastWave = Math.sin((yy - world.roadScroll) * 0.011) * 12;
    const p = projectRoadPoint(dist, beachLeft - 6 + coastWave + surfPhase, yy, 0);
    if (first) {
      ctx.moveTo(p.x, p.y);
      first = false;
    } else {
      ctx.lineTo(p.x, p.y);
    }
    if (yy === bottomWorldY) break;
  }
  ctx.stroke();

  // Golden sand beach
  ctx.fillStyle = '#E5D3B3';
  ctx.beginPath();
  first = true;
  for (let y = topWorldY; y <= bottomWorldY + 36; y += 36) {
    const yy = Math.min(y, bottomWorldY);
    const coastWave = Math.sin((yy - world.roadScroll) * 0.011) * 12;
    const p = projectRoadPoint(dist, beachLeft + coastWave, yy, 0);
    if (first) {
      ctx.moveTo(p.x, p.y);
      first = false;
    } else {
      ctx.lineTo(p.x, p.y);
    }
    if (yy === bottomWorldY) break;
  }
  for (let y = bottomWorldY; y >= topWorldY - 36; y -= 36) {
    const yy = Math.max(y, topWorldY);
    const p = projectRoadPoint(dist, leftRoadOuter + 12, yy, 0);
    ctx.lineTo(p.x, p.y);
    if (yy === topWorldY) break;
  }
  ctx.closePath();
  ctx.fill();

  // Coastal grass embankment
  ctx.fillStyle = '#6C8B56';
  ctx.beginPath();
  first = true;
  for (let y = topWorldY; y <= bottomWorldY + 36; y += 36) {
    const yy = Math.min(y, bottomWorldY);
    const bankWave = Math.sin((yy - world.roadScroll) * 0.014 + 1.2) * 8;
    const p = projectRoadPoint(dist, vergeLeft + bankWave, yy, 0);
    if (first) {
      ctx.moveTo(p.x, p.y);
      first = false;
    } else {
      ctx.lineTo(p.x, p.y);
    }
    if (yy === bottomWorldY) break;
  }
  for (let y = bottomWorldY; y >= topWorldY - 36; y -= 36) {
    const yy = Math.max(y, topWorldY);
    const p = projectRoadPoint(dist, leftRoadOuter + 12, yy, 0);
    ctx.lineTo(p.x, p.y);
    if (yy === topWorldY) break;
  }
  ctx.closePath();
  ctx.fill();

  // Ocean glints projected onto the water
  ctx.fillStyle = 'rgba(224, 242, 254, 0.22)';
  const glintStep = 110;
  const glintOffset = (world.roadScroll * 0.85) % glintStep;
  const glintStart = Math.floor((topWorldY - glintOffset) / glintStep) * glintStep + glintOffset;
  for (let y = glintStart; y < bottomWorldY + glintStep; y += glintStep) {
    const gxOffset = shallowLeft - 55 - ((Math.abs(Math.floor(y)) * 37) % 190);
    const p = projectRoadPoint(dist, gxOffset, y, 0);
    if (p.x > worldLeft - 60) {
      ctx.fillRect(p.x, p.y, 24 * p.scale, 2.4 * p.scale);
      ctx.fillRect(p.x - 36 * p.scale, p.y + 24 * p.scale, 16 * p.scale, 2 * p.scale);
    }
  }
}

function drawHighway(
  ctx: CanvasRenderingContext2D,
  world: GameWorld,
  topWorldY: number,
  bottomWorldY: number
) {
  const dist = world.distanceUnits;
  const wet = world.weather.rainIntensity;
  const outer = ROAD_HALF_WIDTH + CURB_WIDTH + SHOULDER_WIDTH;

  // Projected gravel shoulders
  ctx.fillStyle = '#A8A29E';
  traceProjectedStrip(ctx, dist, topWorldY, bottomWorldY, -outer, outer);
  ctx.fill();

  // Shoulder outer guardrail borders
  ctx.strokeStyle = '#78716C';
  ctx.lineWidth = 3.6;
  traceProjectedLine(ctx, dist, topWorldY, bottomWorldY, -outer + 2);
  ctx.stroke();
  traceProjectedLine(ctx, dist, topWorldY, bottomWorldY, outer - 2);
  ctx.stroke();

  // Base white curbs
  ctx.fillStyle = '#F8FAFC';
  traceProjectedStrip(ctx, dist, topWorldY, bottomWorldY, -ROAD_HALF_WIDTH - CURB_WIDTH, -ROAD_HALF_WIDTH);
  ctx.fill();
  traceProjectedStrip(ctx, dist, topWorldY, bottomWorldY, ROAD_HALF_WIDTH, ROAD_HALF_WIDTH + CURB_WIDTH);
  ctx.fill();

  // Perspective-foreshortened alternating red curb blocks
  const curbPeriod = 72;
  const curbHalf = 36;
  const curbOff = world.roadScroll % curbPeriod;
  const curbStart = Math.floor((topWorldY - curbOff) / curbPeriod) * curbPeriod + curbOff;
  ctx.fillStyle = '#DC2626';
  for (let y = curbStart; y < bottomWorldY + curbPeriod; y += curbPeriod) {
    const y0 = Math.max(topWorldY, y);
    const y1 = Math.min(bottomWorldY, y + curbHalf);
    if (y1 <= y0) continue;

    // Left red curb segment
    fillQuad(
      ctx,
      projectRoadPoint(dist, -ROAD_HALF_WIDTH - CURB_WIDTH, y0, 0),
      projectRoadPoint(dist, -ROAD_HALF_WIDTH, y0, 0),
      projectRoadPoint(dist, -ROAD_HALF_WIDTH, y1, 0),
      projectRoadPoint(dist, -ROAD_HALF_WIDTH - CURB_WIDTH, y1, 0),
      '#DC2626'
    );
    // Right red curb segment
    fillQuad(
      ctx,
      projectRoadPoint(dist, ROAD_HALF_WIDTH, y0, 0),
      projectRoadPoint(dist, ROAD_HALF_WIDTH + CURB_WIDTH, y0, 0),
      projectRoadPoint(dist, ROAD_HALF_WIDTH + CURB_WIDTH, y1, 0),
      projectRoadPoint(dist, ROAD_HALF_WIDTH, y1, 0),
      '#DC2626'
    );
  }

  // Main projected curved asphalt deck
  ctx.fillStyle = wet > 0.15 ? '#1B2029' : '#252A34';
  traceProjectedStrip(ctx, dist, topWorldY, bottomWorldY, -ROAD_HALF_WIDTH, ROAD_HALF_WIDTH);
  ctx.fill();

  // Wet specular sheen across the angled asphalt
  if (wet > 0.08) {
    ctx.fillStyle = `rgba(186, 230, 253, ${wet * 0.075})`;
    traceProjectedStrip(ctx, dist, topWorldY, bottomWorldY, -ROAD_HALF_WIDTH + 60, -25);
    ctx.fill();
    traceProjectedStrip(ctx, dist, topWorldY, bottomWorldY, 35, ROAD_HALF_WIDTH - 55);
    ctx.fill();
  }

  // Subtle projected lane tire wear tracks
  for (let lane = 0; lane < LANE_COUNT; lane++) {
    const cx = -ROAD_HALF_WIDTH + (lane + 0.5) * LANE_WIDTH;
    ctx.fillStyle = 'rgba(15, 19, 26, 0.22)';
    traceProjectedStrip(ctx, dist, topWorldY, bottomWorldY, cx - 22, cx - 12);
    ctx.fill();
    traceProjectedStrip(ctx, dist, topWorldY, bottomWorldY, cx + 12, cx + 22);
    ctx.fill();
  }

  // Solid crisp white outer road edge lines (projected ribbons)
  ctx.fillStyle = 'rgba(248, 250, 252, 0.88)';
  traceProjectedStrip(ctx, dist, topWorldY, bottomWorldY, -ROAD_HALF_WIDTH + 5, -ROAD_HALF_WIDTH + 9);
  ctx.fill();
  traceProjectedStrip(ctx, dist, topWorldY, bottomWorldY, ROAD_HALF_WIDTH - 9, ROAD_HALF_WIDTH - 5);
  ctx.fill();

  // Double amber center divider ribbons
  ctx.fillStyle = 'rgba(245, 158, 11, 0.82)';
  traceProjectedStrip(ctx, dist, topWorldY, bottomWorldY, -5.2, -2);
  ctx.fill();
  traceProjectedStrip(ctx, dist, topWorldY, bottomWorldY, 2, 5.2);
  ctx.fill();

  // Perspective-foreshortened dashed white lane dividers
  const dashPeriod = 90;
  const dashLen = 42;
  const dashOff = world.roadScroll % dashPeriod;
  const dashStart = Math.floor((topWorldY - dashOff) / dashPeriod) * dashPeriod + dashOff;
  const dashColor = 'rgba(241, 245, 249, 0.8)';

  for (let y = dashStart; y < bottomWorldY + dashPeriod; y += dashPeriod) {
    const y0 = Math.max(topWorldY, y);
    const y1 = Math.min(bottomWorldY, y + dashLen);
    if (y1 <= y0) continue;

    for (const laneEdge of [-LANE_WIDTH, LANE_WIDTH]) {
      fillQuad(
        ctx,
        projectRoadPoint(dist, laneEdge - 2, y0, 0),
        projectRoadPoint(dist, laneEdge + 2, y0, 0),
        projectRoadPoint(dist, laneEdge + 2, y1, 0),
        projectRoadPoint(dist, laneEdge - 2, y1, 0),
        dashColor
      );
    }
  }
}

function drawSkidMarks(
  ctx: CanvasRenderingContext2D,
  world: GameWorld,
  maxWorldY = 9999
) {
  if (world.skidMarks.length === 0) return;
  const dist = world.distanceUnits;
  ctx.save();
  ctx.lineCap = 'round';
  for (const s of world.skidMarks) {
    if (s.y1 > maxWorldY || s.y2 > maxWorldY) continue;
    const p1 = projectRoadPoint(dist, s.x1, s.y1, 0);
    const p2 = projectRoadPoint(dist, s.x2, s.y2, 0);
    ctx.strokeStyle = `rgba(12, 14, 18, ${s.alpha})`;
    ctx.lineWidth = Math.max(1.5, 4 * p2.scale);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawOilSlick(ctx: CanvasRenderingContext2D, slick: OilSlick, dist: number) {
  const p = projectRoadPoint(dist, slick.x, slick.y, 0);
  const rx = slick.radiusX * p.scale;
  const ry = slick.radiusY * p.scale * 0.8;

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(slick.rotation);

  ctx.fillStyle = 'rgba(8, 11, 18, 0.88)';
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.ellipse(-rx * 0.52, ry * 0.25, rx * 0.48, ry * 0.45, 0.4, 0, Math.PI * 2);
  ctx.ellipse(rx * 0.48, -ry * 0.22, rx * 0.45, ry * 0.42, -0.3, 0, Math.PI * 2);
  ctx.fill();

  const sheen = ctx.createLinearGradient(-rx, -ry, rx, ry);
  sheen.addColorStop(0, 'rgba(56, 189, 248, 0.28)');
  sheen.addColorStop(0.45, 'rgba(168, 85, 247, 0.22)');
  sheen.addColorStop(0.8, 'rgba(245, 158, 11, 0.24)');
  sheen.addColorStop(1, 'rgba(16, 185, 129, 0.16)');
  ctx.fillStyle = sheen;
  ctx.beginPath();
  ctx.ellipse(-3 * p.scale, -2 * p.scale, rx * 0.72, ry * 0.56, -0.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawPickup(ctx: CanvasRenderingContext2D, item: PickupItem, dist: number) {
  const hoverZ = 15 + Math.sin(item.pulse) * 4.5;
  const pGround = projectRoadPoint(dist, item.x, item.y, 0);
  const pAir = projectRoadPoint(dist, item.x, item.y, hoverZ);
  const pulseScale = 1 + Math.sin(item.pulse) * 0.07;

  const accent =
    item.kind === 'oil'
      ? '#F59E0B'
      : item.kind === 'rocket'
        ? '#EF4444'
        : item.kind === 'health'
          ? '#10B981'
          : '#38BDF8';
  const glow =
    item.kind === 'oil'
      ? 'rgba(245, 158, 11, 0.28)'
      : item.kind === 'rocket'
        ? 'rgba(239, 68, 68, 0.3)'
        : item.kind === 'health'
          ? 'rgba(16, 185, 129, 0.34)'
          : 'rgba(56, 189, 248, 0.36)';

  // Ground shadow beneath hovering pickup
  ctx.save();
  ctx.fillStyle = 'rgba(8, 12, 20, 0.42)';
  ctx.beginPath();
  ctx.ellipse(pGround.x, pGround.y, 17 * pGround.scale, 10 * pGround.scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Elevated glowing badge
  ctx.save();
  ctx.translate(pAir.x, pAir.y);
  ctx.scale(pAir.scale, pAir.scale);

  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, (item.radius + 7) * pulseScale, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#141923';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, item.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (item.kind === 'oil') {
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.bezierCurveTo(8, -2, 10, 6, 0, 11);
    ctx.bezierCurveTo(-10, 6, -8, -2, 0, -11);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#FEF3C7';
    ctx.beginPath();
    ctx.ellipse(-3, 1, 2, 4.5, -0.3, 0, Math.PI * 2);
    ctx.fill();
  } else if (item.kind === 'rocket') {
    ctx.fillStyle = '#F8FAFC';
    ctx.beginPath();
    ctx.moveTo(0, -13);
    ctx.quadraticCurveTo(6, -5, 5, 7);
    ctx.lineTo(-5, 7);
    ctx.quadraticCurveTo(-6, -5, 0, -13);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.moveTo(0, -13);
    ctx.quadraticCurveTo(4.2, -7.5, 4.4, -4);
    ctx.lineTo(-4.4, -4);
    ctx.quadraticCurveTo(-4.2, -7.5, 0, -13);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-5, 2);
    ctx.lineTo(-10, 9);
    ctx.lineTo(-5, 8);
    ctx.moveTo(5, 2);
    ctx.lineTo(10, 9);
    ctx.lineTo(5, 8);
    ctx.fill();

    ctx.fillStyle = '#FBBF24';
    ctx.beginPath();
    ctx.moveTo(-3, 7);
    ctx.lineTo(0, 13);
    ctx.lineTo(3, 7);
    ctx.closePath();
    ctx.fill();
  } else if (item.kind === 'health') {
    ctx.fillStyle = '#10B981';
    roundedRectPath(ctx, -4, -10.5, 8, 21, 2);
    ctx.fill();
    roundedRectPath(ctx, -10.5, -4, 21, 8, 2);
    ctx.fill();

    ctx.fillStyle = '#ECFDF5';
    roundedRectPath(ctx, -2.2, -8.5, 4.4, 17, 1.2);
    ctx.fill();
    roundedRectPath(ctx, -8.5, -2.2, 17, 4.4, 1.2);
    ctx.fill();
  } else {
    ctx.fillStyle = '#0284C7';
    roundedRectPath(ctx, -6.5, -6, 13, 17, 4.5);
    ctx.fill();

    ctx.fillStyle = '#38BDF8';
    roundedRectPath(ctx, -5, -4.5, 6.5, 14, 3);
    ctx.fill();

    ctx.fillStyle = '#E2E8F0';
    roundedRectPath(ctx, -3, -11.5, 6, 5.5, 1.5);
    ctx.fill();
    ctx.fillStyle = '#94A3B8';
    ctx.fillRect(-4.5, -12, 9, 2.2);

    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.moveTo(1.5, -2.5);
    ctx.lineTo(-3, 3);
    ctx.lineTo(0.2, 3);
    ctx.lineTo(-1.2, 8.5);
    ctx.lineTo(3.5, 2);
    ctx.lineTo(0.2, 2);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

function drawRocket(ctx: CanvasRenderingContext2D, r: RocketProjectile, dist: number) {
  const p = projectRoadPoint(dist, r.x, r.y, 14);
  const pShadow = projectRoadPoint(dist, r.x, r.y, 0);
  const roadAng = getRoadAngle(dist, r.y);

  ctx.save();
  ctx.fillStyle = 'rgba(10, 14, 22, 0.35)';
  ctx.beginPath();
  ctx.ellipse(pShadow.x, pShadow.y, 6 * pShadow.scale, 14 * pShadow.scale, roadAng, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(roadAng);
  ctx.scale(p.scale, p.scale);

  const flameLen = 14 + Math.random() * 8;
  ctx.fillStyle = '#F97316';
  ctx.beginPath();
  ctx.moveTo(-4.5, 11);
  ctx.lineTo(0, 11 + flameLen);
  ctx.lineTo(4.5, 11);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#FEF08A';
  ctx.beginPath();
  ctx.moveTo(-2.5, 11);
  ctx.lineTo(0, 11 + flameLen * 0.65);
  ctx.lineTo(2.5, 11);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#DC2626';
  ctx.beginPath();
  ctx.moveTo(-4, 4);
  ctx.lineTo(-9, 12);
  ctx.lineTo(-4, 11);
  ctx.moveTo(4, 4);
  ctx.lineTo(9, 12);
  ctx.lineTo(4, 11);
  ctx.fill();

  ctx.fillStyle = '#F8FAFC';
  roundedRectPath(ctx, -4.5, -10, 9, 21, 4);
  ctx.fill();

  ctx.fillStyle = '#EF4444';
  ctx.beginPath();
  ctx.moveTo(0, -17);
  ctx.quadraticCurveTo(4.8, -11, 4.5, -6);
  ctx.lineTo(-4.5, -6);
  ctx.quadraticCurveTo(-4.8, -11, 0, -17);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawGroundShadow(
  ctx: CanvasRenderingContext2D,
  worldX: number,
  worldY: number,
  hw: number,
  hh: number,
  angle: number,
  offsetX = 7,
  offsetY = 6,
  alpha = 0.42
) {
  const pt = makeLocalProjector(worldX + offsetX, worldY + offsetY, 0, angle);
  fillQuad(
    ctx,
    pt(-hw, -hh, 0),
    pt(hw, -hh, 0),
    pt(hw, hh, 0),
    pt(-hw, hh, 0),
    `rgba(10, 14, 22, ${alpha})`
  );
}

function drawHeadlightCone(
  ctx: CanvasRenderingContext2D,
  pt: LocalProjector,
  hw: number,
  hh: number,
  beamLen: number,
  alpha: number,
  color = '254, 249, 195'
) {
  const nearMid = pt(0, -hh, 7);
  const farMid = pt(0, -hh - beamLen, 0);
  const grad = ctx.createLinearGradient(nearMid.x, nearMid.y, farMid.x, farMid.y);
  grad.addColorStop(0, `rgba(${color}, ${alpha})`);
  grad.addColorStop(1, `rgba(${color}, 0)`);
  fillQuad(
    ctx,
    pt(-hw + 4, -hh, 7),
    pt(hw - 4, -hh, 7),
    pt(hw + 22, -hh - beamLen, 0),
    pt(-hw - 22, -hh - beamLen, 0),
    grad
  );
}

function drawPoliceCar(
  ctx: CanvasRenderingContext2D,
  pol: PoliceCar,
  dist: number,
  nightFactor: number
) {
  const worldX = getRoadCenterX(dist, pol.y) + pol.x;
  const hw = pol.width * 0.5;
  const hh = pol.height * 0.5;
  const redOn = Math.sin(pol.sirenPhase * 16) > 0;
  const pt = makeLocalProjector(worldX, pol.y, 0, pol.angle);

  // Headlight beam on ground
  drawHeadlightCone(ctx, pt, hw, hh, 130 + nightFactor * 70, 0.22 + nightFactor * 0.22, '224, 242, 254');

  // Ground shadow
  drawGroundShadow(ctx, worldX, pol.y, hw + 2, hh + 2, pol.angle, 7, 6, 0.44);

  // Front steel bullbar / push-bar
  drawExtrudedBox(ctx, pt, -hw + 5, hw - 5, -hh - 4.5, -hh, 4, 12, {
    top: '#475569',
    rear: '#1E293B',
    front: '#334155',
    left: '#1E293B',
    right: '#1E293B',
  });

  // Main black cruiser lower body
  drawExtrudedBox(ctx, pt, -hw, hw, -hh, hh, 3.5, 16, {
    top: '#111827',
    rear: '#0F172A',
    front: '#1E293B',
    left: '#1E293B',
    right: '#1E293B',
    stroke: 'rgba(255,255,255,0.14)',
  });

  // Iconic white mid-section door band over body
  fillQuad(ctx, pt(-hw, -16, 16.2), pt(hw, -16, 16.2), pt(hw, 28, 16.2), pt(-hw, 28, 16.2), '#F8FAFC');
  const sideL0 = pt(-hw, -16, 4);
  const sideL1 = pt(-hw, -16, 16);
  const sideL2 = pt(-hw, 28, 16);
  if (isFaceVisible(sideL0, sideL1, sideL2)) {
    fillQuad(ctx, sideL0, sideL1, sideL2, pt(-hw, 28, 4), '#E2E8F0');
  }
  const sideR0 = pt(hw, 28, 4);
  const sideR1 = pt(hw, 28, 16);
  const sideR2 = pt(hw, -16, 16);
  if (isFaceVisible(sideR0, sideR1, sideR2)) {
    fillQuad(ctx, sideR0, sideR1, sideR2, pt(hw, -16, 4), '#E2E8F0');
  }

  // Rear bumper & bright red taillights facing the camera
  if (isFaceVisible(pt(-hw, hh, 4), pt(-hw, hh, 16), pt(hw, hh, 16))) {
    fillQuad(ctx, pt(-hw + 3, hh + 0.3, 4), pt(hw - 3, hh + 0.3, 4), pt(hw - 3, hh + 0.3, 7.5), pt(-hw + 3, hh + 0.3, 7.5), '#334155');
    fillQuad(ctx, pt(-hw + 3, hh + 0.4, 9.5), pt(-hw + 14, hh + 0.4, 9.5), pt(-hw + 14, hh + 0.4, 14), pt(-hw + 3, hh + 0.4, 14), '#EF4444');
    fillQuad(ctx, pt(hw - 14, hh + 0.4, 9.5), pt(hw - 3, hh + 0.4, 9.5), pt(hw - 3, hh + 0.4, 14), pt(hw - 14, hh + 0.4, 14), '#EF4444');
  }

  // Front headlights
  fillQuad(ctx, pt(-hw + 4, -hh + 1, 16.2), pt(-hw + 12, -hh + 1, 16.2), pt(-hw + 12, -hh + 5, 16.2), pt(-hw + 4, -hh + 5, 16.2), '#FFFFFF');
  fillQuad(ctx, pt(hw - 12, -hh + 1, 16.2), pt(hw - 4, -hh + 1, 16.2), pt(hw - 4, -hh + 5, 16.2), pt(hw - 12, -hh + 5, 16.2), '#FFFFFF');

  // 3D White Cabin Greenhouse
  drawSlopedCabin(ctx, pt, -hw + 3.5, hw - 3.5, -hh + 22, hh - 16, 16, -hw + 7, hw - 7, -hh + 34, hh - 28, 27, {
    roof: '#FFFFFF',
    frontGlass: '#1E293B',
    rearGlass: '#1E293B',
    sideGlass: '#0F172A',
  });

  // Raised 3D Red/Blue Siren Lightbar on roof
  drawExtrudedBox(ctx, pt, -hw + 6, -1, -7, 1, 27, 32, {
    top: redOn ? '#FF2D55' : '#7F1D1D',
    rear: redOn ? '#FF2D55' : '#7F1D1D',
    left: redOn ? '#FF2D55' : '#7F1D1D',
    right: '#1E293B',
  });
  drawExtrudedBox(ctx, pt, 1, hw - 6, -7, 1, 27, 32, {
    top: !redOn ? '#38BDF8' : '#1E3A8A',
    rear: !redOn ? '#38BDF8' : '#1E3A8A',
    left: '#1E293B',
    right: !redOn ? '#38BDF8' : '#1E3A8A',
  });

  // Live siren glow halo around lightbar
  if (pol.state === 'chasing') {
    const boost = 0.34 + nightFactor * 0.22;
    const pL = pt(-12, -3, 30);
    const pR = pt(12, -3, 30);
    const rad = 58 * pL.scale;
    const leftColor = redOn ? `rgba(239, 68, 68, ${boost})` : `rgba(59, 130, 246, ${boost})`;
    const rightColor = redOn ? `rgba(59, 130, 246, ${boost})` : `rgba(239, 68, 68, ${boost})`;

    const lGrad = ctx.createRadialGradient(pL.x, pL.y, 2, pL.x, pL.y, rad);
    lGrad.addColorStop(0, leftColor);
    lGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lGrad;
    ctx.beginPath();
    ctx.arc(pL.x, pL.y, rad, 0, Math.PI * 2);
    ctx.fill();

    const rGrad = ctx.createRadialGradient(pR.x, pR.y, 2, pR.x, pR.y, rad);
    rGrad.addColorStop(0, rightColor);
    rGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rGrad;
    ctx.beginPath();
    ctx.arc(pR.x, pR.y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPlayerCar(
  ctx: CanvasRenderingContext2D,
  car: PlayerCar,
  dist: number,
  crashed: boolean,
  nightFactor: number
) {
  const livery = LIVERIES[car.livery];
  const worldX = getRoadCenterX(dist, car.y) + car.x;
  const hw = car.width * 0.5;
  const hh = car.height * 0.5;
  const h = car.isAirborne ? car.jumpHeight : 0;
  const baseZ = h * 128;

  // 1. Ground shadow stays pinned on the asphalt (wz = 0) while the car soars high above!
  drawGroundShadow(
    ctx,
    worldX,
    car.y,
    hw * (1 - h * 0.14) + 2,
    hh * (1 - h * 0.14) + 2,
    car.angle,
    7 + h * 34,
    6 + h * 18,
    Math.max(0.18, 0.44 - h * 0.2)
  );

  ctx.save();
  // Brief impact-recovery blink after non-fatal collision
  if (!crashed && car.invulnTimer > 0 && Math.floor(car.invulnTimer * 16) % 2 === 0) {
    ctx.globalAlpha = 0.5;
  }

  const pt = makeLocalProjector(worldX, car.y, baseZ, car.angle);

  // Headlight beams ahead
  if (!crashed) {
    drawHeadlightCone(ctx, pt, hw, hh, 145 + nightFactor * 120, 0.22 + nightFactor * 0.24);
  }

  // Airborne airflow wind streaks around fenders
  if (h > 0.12) {
    const l0 = pt(-hw - 7, -hh + 12, 8);
    const l1 = pt(-hw - 7, hh + 16, 8);
    const r0 = pt(hw + 7, -hh + 12, 8);
    const r1 = pt(hw + 7, hh + 16, 8);
    ctx.strokeStyle = `rgba(224, 242, 254, ${h * 0.5})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(l0.x, l0.y);
    ctx.lineTo(l1.x, l1.y);
    ctx.moveTo(r0.x, r0.y);
    ctx.lineTo(r1.x, r1.y);
    ctx.stroke();
  }

  // Exhaust Nitro / Boost Flames behind rear diffuser
  if (car.nitroTimer > 0 && !crashed) {
    const outerLen = 22 + Math.random() * 16;
    const innerLen = outerLen * 0.62;
    const haloP = pt(0, hh + 14, 6);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.36)';
    ctx.beginPath();
    ctx.ellipse(haloP.x, haloP.y, 18 * haloP.scale, 20 * haloP.scale, 0, 0, Math.PI * 2);
    ctx.fill();

    for (const ex of [-7, 7]) {
      const a0 = pt(ex - 4, hh, 6);
      const a1 = pt(ex, hh + outerLen, 5);
      const a2 = pt(ex + 4, hh, 6);
      ctx.fillStyle = '#0EA5E9';
      ctx.beginPath();
      ctx.moveTo(a0.x, a0.y);
      ctx.lineTo(a1.x, a1.y);
      ctx.lineTo(a2.x, a2.y);
      ctx.closePath();
      ctx.fill();

      const c0 = pt(ex - 2.2, hh, 6.2);
      const c1 = pt(ex, hh + innerLen, 5.5);
      const c2 = pt(ex + 2.2, hh, 6.2);
      ctx.fillStyle = '#E0F2FE';
      ctx.beginPath();
      ctx.moveTo(c0.x, c0.y);
      ctx.lineTo(c1.x, c1.y);
      ctx.lineTo(c2.x, c2.y);
      ctx.closePath();
      ctx.fill();
    }
  } else if (car.boosting && !crashed) {
    const flicker = 8 + Math.random() * 8;
    for (const ex of [-6.5, 6.5]) {
      const a0 = pt(ex - 3, hh, 6);
      const a1 = pt(ex, hh + flicker, 5.5);
      const a2 = pt(ex + 3, hh, 6);
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.moveTo(a0.x, a0.y);
      ctx.lineTo(a1.x, a1.y);
      ctx.lineTo(a2.x, a2.y);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Lower 3D Sports Chassis
  drawExtrudedBox(ctx, pt, -hw, hw, -hh, hh, 3.5, 14.5, {
    top: livery.body,
    rear: livery.bodyDark,
    front: livery.bodyDark,
    left: livery.bodyDark,
    right: livery.bodyDark,
    stroke: 'rgba(255, 255, 255, 0.2)',
  });

  // Twin racing stripes along hood and rear deck
  for (const sx of [-5.5, 1.5]) {
    fillQuad(
      ctx,
      pt(sx, -hh + 1.5, 14.8),
      pt(sx + 4, -hh + 1.5, 14.8),
      pt(sx + 4, hh - 2, 14.8),
      pt(sx, hh - 2, 14.8),
      livery.stripe
    );
  }

  // Hood vents
  fillQuad(ctx, pt(-13, -hh + 15, 14.9), pt(-8, -hh + 15, 14.9), pt(-8, -hh + 23, 14.9), pt(-13, -hh + 23, 14.9), 'rgba(15, 23, 42, 0.55)');
  fillQuad(ctx, pt(8, -hh + 15, 14.9), pt(13, -hh + 15, 14.9), pt(13, -hh + 23, 14.9), pt(8, -hh + 23, 14.9), 'rgba(15, 23, 42, 0.55)');

  // Front headlights
  const headColor = nightFactor > 0.25 ? '#FFFFFF' : '#FEF9C3';
  fillQuad(ctx, pt(-hw + 3.5, -hh + 1, 14.9), pt(-hw + 12, -hh + 1, 14.9), pt(-hw + 12, -hh + 5.5, 14.9), pt(-hw + 3.5, -hh + 5.5, 14.9), headColor);
  fillQuad(ctx, pt(hw - 12, -hh + 1, 14.9), pt(hw - 3.5, -hh + 1, 14.9), pt(hw - 3.5, -hh + 5.5, 14.9), pt(hw - 12, -hh + 5.5, 14.9), headColor);

  // Rear face details facing camera: dark carbon diffuser, twin exhausts, glowing LED taillights!
  fillQuad(ctx, pt(-hw + 3, hh + 0.3, 3.5), pt(hw - 3, hh + 0.3, 3.5), pt(hw - 3, hh + 0.3, 8), pt(-hw + 3, hh + 0.3, 8), '#18181B');
  fillQuad(ctx, pt(-9, hh + 0.4, 4.5), pt(-4.5, hh + 0.4, 4.5), pt(-4.5, hh + 0.4, 7), pt(-9, hh + 0.4, 7), '#94A3B8');
  fillQuad(ctx, pt(4.5, hh + 0.4, 4.5), pt(9, hh + 0.4, 4.5), pt(9, hh + 0.4, 7), pt(4.5, hh + 0.4, 7), '#94A3B8');

  const tailColor = car.braking ? '#FF2D55' : nightFactor > 0.25 ? '#EF4444' : '#B91C1C';
  fillQuad(ctx, pt(-hw + 3, hh + 0.4, 9.2), pt(-hw + 14.5, hh + 0.4, 9.2), pt(-hw + 14.5, hh + 0.4, 13.5), pt(-hw + 3, hh + 0.4, 13.5), tailColor);
  fillQuad(ctx, pt(hw - 14.5, hh + 0.4, 9.2), pt(hw - 3, hh + 0.4, 9.2), pt(hw - 3, hh + 0.4, 13.5), pt(hw - 14.5, hh + 0.4, 13.5), tailColor);

  if (car.braking || nightFactor > 0.35) {
    const glowA = car.braking ? 0.52 : nightFactor * 0.28;
    const pTL = pt(-hw + 9, hh + 1, 11);
    const pTR = pt(hw - 9, hh + 1, 11);
    const gr = (car.braking ? 11 : 7.5) * pTL.scale;
    ctx.fillStyle = `rgba(239, 68, 68, ${glowA})`;
    ctx.beginPath();
    ctx.arc(pTL.x, pTL.y, gr, 0, Math.PI * 2);
    ctx.arc(pTR.x, pTR.y, gr, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3D Tapered Sports Car Cabin with Racing Stripes on Roof
  drawSlopedCabin(
    ctx,
    pt,
    -hw + 4.5,
    hw - 4.5,
    -15,
    31,
    14.5,
    -hw + 7.5,
    hw - 7.5,
    -2,
    21,
    24.5,
    {
      roof: livery.body,
      frontGlass: '#1E293B',
      rearGlass: '#1E293B',
      sideGlass: '#0F172A',
      roofStripe: livery.stripe,
      stripeHalfW: 5.5,
    }
  );

  // Raised 3D Carbon Rear Wing Spoiler
  fillQuad(
    ctx,
    pt(-hw + 1.5, hh - 7.5, 19),
    pt(hw - 1.5, hh - 7.5, 19),
    pt(hw - 1.5, hh - 1.5, 19.6),
    pt(-hw + 1.5, hh - 1.5, 19.6),
    '#18181B',
    'rgba(255,255,255,0.2)',
    0.8
  );

  ctx.restore();
}

function drawTrafficCar(
  ctx: CanvasRenderingContext2D,
  car: TrafficCar,
  dist: number,
  elapsed: number,
  nightFactor: number
) {
  const worldX = getRoadCenterX(dist, car.y) + car.x;
  const hw = car.width * 0.5;
  const hh = car.height * 0.5;
  const pt = makeLocalProjector(worldX, car.y, 0, car.angle);

  // Night headlights on ground
  if (nightFactor > 0.12 && !car.spunOut) {
    drawHeadlightCone(ctx, pt, hw, hh, car.kind === 'truck' ? 125 : 100, nightFactor * 0.28);
  }

  // Ground shadow
  drawGroundShadow(ctx, worldX, car.y, hw + 2, hh + 2, car.angle, 6.5, 5.5, 0.36);

  if (car.kind === 'truck') {
    drawTruck3D(ctx, pt, car, hw, hh);
  } else if (car.kind === 'van') {
    drawVan3D(ctx, pt, car, hw, hh);
  } else {
    // Hatchback, Sedan, Coupe 3D body
    drawExtrudedBox(ctx, pt, -hw, hw, -hh, hh, 3.5, 14, {
      top: car.color,
      rear: car.colorDark,
      front: car.colorDark,
      left: car.colorDark,
      right: car.colorDark,
      stroke: 'rgba(15, 23, 42, 0.18)',
    });

    if (car.kind === 'coupe') {
      fillQuad(ctx, pt(-3.5, -hh + 1.5, 14.3), pt(3.5, -hh + 1.5, 14.3), pt(3.5, hh - 1.5, 14.3), pt(-3.5, hh - 1.5, 14.3), 'rgba(24, 24, 27, 0.45)');
    }

    // Rear bumper & glowing red taillights facing camera
    if (isFaceVisible(pt(-hw, hh, 3.5), pt(-hw, hh, 14), pt(hw, hh, 14))) {
      fillQuad(ctx, pt(-hw + 3, hh + 0.3, 3.5), pt(hw - 3, hh + 0.3, 3.5), pt(hw - 3, hh + 0.3, 6.8), pt(-hw + 3, hh + 0.3, 6.8), '#1E293B');
      const tailColor = nightFactor > 0.2 ? '#FF2D55' : '#EF4444';
      fillQuad(ctx, pt(-hw + 3, hh + 0.4, 8.5), pt(-hw + 13, hh + 0.4, 8.5), pt(-hw + 13, hh + 0.4, 12.5), pt(-hw + 3, hh + 0.4, 12.5), tailColor);
      fillQuad(ctx, pt(hw - 13, hh + 0.4, 8.5), pt(hw - 3, hh + 0.4, 8.5), pt(hw - 3, hh + 0.4, 12.5), pt(hw - 13, hh + 0.4, 12.5), tailColor);
    }

    // Front headlights
    const headColor = nightFactor > 0.2 ? '#FFFFFF' : '#FEF3C7';
    fillQuad(ctx, pt(-hw + 4, -hh + 1, 14.3), pt(-hw + 12, -hh + 1, 14.3), pt(-hw + 12, -hh + 4.5, 14.3), pt(-hw + 4, -hh + 4.5, 14.3), headColor);
    fillQuad(ctx, pt(hw - 12, -hh + 1, 14.3), pt(hw - 4, -hh + 1, 14.3), pt(hw - 4, -hh + 4.5, 14.3), pt(hw - 12, -hh + 4.5, 14.3), headColor);

    // 3D Cabin greenhouse
    const cabFront = -hh + 19;
    const cabBack = car.kind === 'hatchback' ? hh - 8 : hh - 15;
    drawSlopedCabin(
      ctx,
      pt,
      -hw + 4,
      hw - 4,
      cabFront,
      cabBack,
      14,
      -hw + 7,
      hw - 7,
      cabFront + 12,
      cabBack - 10,
      24,
      {
        roof: car.roofColor,
        frontGlass: '#1E293B',
        rearGlass: '#1E293B',
        sideGlass: '#0F172A',
      }
    );
  }

  // Blinking amber turn signal indicators for lane-changing cars
  if (car.turnSignal && !car.spunOut) {
    const blinkOn = Math.floor(elapsed * 9) % 2 === 0;
    if (blinkOn) {
      const sideX = car.turnSignal === 'left' ? -hw - 1 : hw + 1;
      const arrowDir = car.turnSignal === 'left' ? -1 : 1;
      const pFront = pt(sideX, -hh + 8, 12);
      const pRear = pt(sideX, hh - 6, 12);
      const pMid = pt(sideX + arrowDir * 14, 0, 14);

      ctx.save();
      ctx.fillStyle = 'rgba(251, 191, 36, 0.58)';
      ctx.beginPath();
      ctx.arc(pFront.x, pFront.y, 11 * pFront.scale, 0, Math.PI * 2);
      ctx.arc(pRear.x, pRear.y, 13 * pRear.scale, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FBBF24';
      ctx.beginPath();
      ctx.arc(pFront.x, pFront.y, 4.2 * pFront.scale, 0, Math.PI * 2);
      ctx.arc(pRear.x, pRear.y, 4.8 * pRear.scale, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#FBBF24';
      ctx.lineWidth = Math.max(2, 2.6 * pMid.scale);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const s = pMid.scale;
      ctx.beginPath();
      ctx.moveTo(pMid.x - arrowDir * 4 * s, pMid.y - 5 * s);
      ctx.lineTo(pMid.x + arrowDir * 3.5 * s, pMid.y);
      ctx.lineTo(pMid.x - arrowDir * 4 * s, pMid.y + 5 * s);
      ctx.stroke();
      ctx.restore();
    }
  }
}

function drawVan3D(
  ctx: CanvasRenderingContext2D,
  pt: LocalProjector,
  car: TrafficCar,
  hw: number,
  hh: number
) {
  // Tall boxy 3D van body
  drawExtrudedBox(ctx, pt, -hw, hw, -hh, hh, 4, 24.5, {
    top: car.roofColor,
    rear: car.colorDark,
    front: car.colorDark,
    left: car.colorDark,
    right: car.colorDark,
    stroke: 'rgba(15, 23, 42, 0.16)',
  });

  // Windshield near front
  fillQuad(ctx, pt(-hw + 4, -hh + 10, 24.8), pt(hw - 4, -hh + 10, 24.8), pt(hw - 4, -hh + 24, 24.8), pt(-hw + 4, -hh + 24, 24.8), '#1E293B');

  // Roof ribs
  for (let ry = -hh + 36; ry < hh - 12; ry += 18) {
    fillQuad(ctx, pt(-hw + 7, ry, 24.8), pt(hw - 7, ry, 24.8), pt(hw - 7, ry + 2.5, 24.8), pt(-hw + 7, ry + 2.5, 24.8), 'rgba(100, 116, 139, 0.24)');
  }

  // Rear cargo window + split door seam + taillights facing camera
  if (isFaceVisible(pt(-hw, hh, 4), pt(-hw, hh, 24.5), pt(hw, hh, 24.5))) {
    fillQuad(ctx, pt(-hw + 6, hh + 0.3, 15.5), pt(hw - 6, hh + 0.3, 15.5), pt(hw - 6, hh + 0.3, 22), pt(-hw + 6, hh + 0.3, 22), '#1E293B');
    fillQuad(ctx, pt(-1, hh + 0.4, 6), pt(1, hh + 0.4, 6), pt(1, hh + 0.4, 23), pt(-1, hh + 0.4, 23), 'rgba(15, 23, 42, 0.32)');
    fillQuad(ctx, pt(-hw + 3, hh + 0.4, 7), pt(-hw + 12, hh + 0.4, 7), pt(-hw + 12, hh + 0.4, 12.5), pt(-hw + 3, hh + 0.4, 12.5), '#EF4444');
    fillQuad(ctx, pt(hw - 12, hh + 0.4, 7), pt(hw - 3, hh + 0.4, 7), pt(hw - 3, hh + 0.4, 12.5), pt(hw - 12, hh + 0.4, 12.5), '#EF4444');
  }
}

function drawTruck3D(
  ctx: CanvasRenderingContext2D,
  pt: LocalProjector,
  car: TrafficCar,
  hw: number,
  hh: number
) {
  const cabH = 36;
  const trailerStart = -hh + cabH + 5;

  // Front Tractor Cab (drawn first since it is farther away than the trailer!)
  drawExtrudedBox(ctx, pt, -hw + 3, hw - 3, -hh, -hh + cabH, 4, 30, {
    top: car.colorDark,
    rear: '#1E293B',
    front: '#334155',
    left: '#334155',
    right: '#334155',
  });
  // Cab windshield
  fillQuad(ctx, pt(-hw + 7, -hh + 6, 30.3), pt(hw - 7, -hh + 6, 30.3), pt(hw - 7, -hh + 17, 30.3), pt(-hw + 7, -hh + 17, 30.3), '#1E293B');

  // Hitch bridge
  fillQuad(ctx, pt(-10, -hh + cabH, 10), pt(10, -hh + cabH, 10), pt(10, trailerStart, 10), pt(-10, trailerStart, 10), '#0F172A');

  // Tall 3D Box Trailer (42 units high!)
  drawExtrudedBox(ctx, pt, -hw, hw, trailerStart, hh, 6, 42, {
    top: car.color,
    rear: '#CBD5E1',
    front: '#94A3B8',
    left: '#94A3B8',
    right: '#94A3B8',
    stroke: 'rgba(71, 85, 105, 0.26)',
  });

  // Roof ribs on trailer
  for (let y = trailerStart + 14; y < hh - 8; y += 18) {
    fillQuad(ctx, pt(-hw + 4, y, 42.3), pt(hw - 4, y, 42.3), pt(hw - 4, y + 2, 42.3), pt(-hw + 4, y + 2, 42.3), 'rgba(71, 85, 105, 0.2)');
  }

  // Tall rear cargo doors facing camera: center seam, lock rods, reflective bumper bar, red brake lights
  if (isFaceVisible(pt(-hw, hh, 6), pt(-hw, hh, 42), pt(hw, hh, 42))) {
    fillQuad(ctx, pt(-1.2, hh + 0.3, 10), pt(1.2, hh + 0.3, 10), pt(1.2, hh + 0.3, 40), pt(-1.2, hh + 0.3, 40), '#64748B');
    fillQuad(ctx, pt(-10, hh + 0.3, 12), pt(-8.2, hh + 0.3, 12), pt(-8.2, hh + 0.3, 38), pt(-10, hh + 0.3, 38), '#94A3B8');
    fillQuad(ctx, pt(8.2, hh + 0.3, 12), pt(10, hh + 0.3, 12), pt(10, hh + 0.3, 38), pt(8.2, hh + 0.3, 38), '#94A3B8');

    // Underride bumper & lights
    fillQuad(ctx, pt(-hw + 2, hh + 0.4, 5.5), pt(hw - 2, hh + 0.4, 5.5), pt(hw - 2, hh + 0.4, 9.5), pt(-hw + 2, hh + 0.4, 9.5), '#334155');
    fillQuad(ctx, pt(-hw + 4, hh + 0.5, 6.2), pt(-hw + 15, hh + 0.5, 6.2), pt(-hw + 15, hh + 0.5, 9), pt(-hw + 4, hh + 0.5, 9), '#EF4444');
    fillQuad(ctx, pt(hw - 15, hh + 0.5, 6.2), pt(hw - 4, hh + 0.5, 6.2), pt(hw - 4, hh + 0.5, 9), pt(hw - 15, hh + 0.5, 9), '#EF4444');
    fillQuad(ctx, pt(-hw + 17, hh + 0.5, 6.8), pt(hw - 17, hh + 0.5, 6.8), pt(hw - 17, hh + 0.5, 8.8), pt(-hw + 17, hh + 0.5, 8.8), '#F8FAFC');
  }
}

function drawSceneryProp(
  ctx: CanvasRenderingContext2D,
  prop: SceneryProp,
  dist: number,
  elapsed: number,
  nightFactor: number
) {
  const worldX = getRoadCenterX(dist, prop.y) + prop.x;
  const pGround = projectPoint(worldX, prop.y, 0);
  const s = prop.scale * pGround.scale;

  ctx.save();

  switch (prop.kind) {
    case 'cypress': {
      // Ground shadow
      ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
      ctx.beginPath();
      ctx.ellipse(pGround.x + 12 * s, pGround.y + 4 * s, 14 * s, 9 * s, 0.2, 0, Math.PI * 2);
      ctx.fill();

      // Trunk
      const pTopTrunk = projectPoint(worldX, prop.y, 14 * prop.scale);
      ctx.strokeStyle = '#5C4033';
      ctx.lineWidth = Math.max(1.5, 4.5 * s);
      ctx.beginPath();
      ctx.moveTo(pGround.x, pGround.y);
      ctx.lineTo(pTopTrunk.x, pTopTrunk.y);
      ctx.stroke();

      // Layered 3D vertical cypress foliage rising upward
      const greens = ['#264631', '#2D5239', '#1F3D2A'];
      const pLow = projectPoint(worldX, prop.y, 20 * prop.scale);
      const pMid = projectPoint(worldX, prop.y, 35 * prop.scale);
      const pTip = projectPoint(worldX, prop.y, 50 * prop.scale);

      ctx.fillStyle = greens[prop.colorVariant % greens.length];
      ctx.beginPath();
      ctx.ellipse(pLow.x, pLow.y, 14 * s, 12 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#3A6B4A';
      ctx.beginPath();
      ctx.ellipse(pMid.x, pMid.y, 10.5 * s, 11 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#4F855E';
      ctx.beginPath();
      ctx.ellipse(pTip.x, pTip.y, 6 * s, 7.5 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'pine': {
      // Ground shadow
      ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
      ctx.beginPath();
      ctx.ellipse(pGround.x + 14 * s, pGround.y + 5 * s, 25 * s, 15 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      // Trunk
      const pTrunk = projectPoint(worldX, prop.y, 22 * prop.scale);
      ctx.strokeStyle = '#5C4033';
      ctx.lineWidth = Math.max(2, 6 * s);
      ctx.beginPath();
      ctx.moveTo(pGround.x, pGround.y);
      ctx.lineTo(pTrunk.x, pTrunk.y);
      ctx.stroke();

      // Umbrella pine 3D layered crown
      const baseColors = ['#365E3D', '#3E6B42', '#2E5438'];
      const pC1 = projectPoint(worldX, prop.y, 26 * prop.scale);
      const pC2 = projectPoint(worldX, prop.y, 36 * prop.scale);
      const pC3 = projectPoint(worldX, prop.y, 44 * prop.scale);

      ctx.fillStyle = baseColors[prop.colorVariant % baseColors.length];
      ctx.beginPath();
      ctx.ellipse(pC1.x, pC1.y, 26 * s, 18 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#4E8250';
      ctx.beginPath();
      ctx.ellipse(pC2.x - 3 * s, pC2.y, 20 * s, 14 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#6AA062';
      ctx.beginPath();
      ctx.ellipse(pC3.x - 5 * s, pC3.y, 11 * s, 8 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'bush': {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.2)';
      ctx.beginPath();
      ctx.ellipse(pGround.x + 5 * s, pGround.y + 2 * s, 12 * s, 8 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      const pB = projectPoint(worldX, prop.y, 6 * prop.scale);
      ctx.fillStyle = '#4A7244';
      ctx.beginPath();
      ctx.ellipse(pB.x, pB.y, 11 * s, 8.5 * s, 0, 0, Math.PI * 2);
      ctx.ellipse(pB.x + 7 * s, pB.y - 2 * s, 7 * s, 5.5 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#65945A';
      ctx.beginPath();
      ctx.ellipse(pB.x - 3 * s, pB.y - 2 * s, 6 * s, 4.5 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'rock': {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.2)';
      ctx.beginPath();
      ctx.ellipse(pGround.x + 4 * s, pGround.y + 2 * s, 15 * s, 9 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      const pR = projectPoint(worldX, prop.y, 4 * prop.scale);
      ctx.fillStyle = '#C7BFB1';
      ctx.beginPath();
      ctx.ellipse(pR.x, pR.y, 15 * s, 9.5 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#DDD6C7';
      ctx.beginPath();
      ctx.ellipse(pR.x - 3 * s, pR.y - 2.5 * s, 9 * s, 5 * s, 0.15, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'milepost': {
      const pTop = projectPoint(worldX, prop.y, 16);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
      ctx.beginPath();
      ctx.ellipse(pGround.x + 4 * s, pGround.y + 1 * s, 6 * s, 3.5 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#F8FAFC';
      ctx.lineWidth = Math.max(2, 6 * s);
      ctx.beginPath();
      ctx.moveTo(pGround.x, pGround.y);
      ctx.lineTo(pTop.x, pTop.y);
      ctx.stroke();

      ctx.fillStyle = '#DC2626';
      ctx.fillRect(pTop.x - 3.2 * s, pTop.y, 6.4 * s, 4.5 * s);
      break;
    }

    case 'villa': {
      const vw = 40 * prop.scale;
      const vh = 28 * prop.scale;
      const wallH = 24 * prop.scale;
      const pt = makeLocalProjector(worldX, prop.y, 0, 0);

      // Ground shadow
      drawGroundShadow(ctx, worldX, prop.y, vw, vh, 0, 12 * prop.scale, 8 * prop.scale, 0.26);

      // Cream stucco 3D villa walls
      drawExtrudedBox(ctx, pt, -vw, vw, -vh, vh, 0, wallH, {
        top: '#EFE6D5',
        rear: '#DFD2BC',
        front: '#DFD2BC',
        left: '#D6C7AE',
        right: '#C7B79B',
      });

      // Terracotta pitched roof
      drawSlopedCabin(ctx, pt, -vw - 3, vw + 3, -vh - 3, vh + 3, wallH, -vw + 8, vw - 8, -2, 2, wallH + 14 * prop.scale, {
        roof: '#E29578',
        frontGlass: '#C25E3E',
        rearGlass: '#A84B2E',
        sideGlass: '#B55335',
      });

      // Warm lit windows on wall facing the road at night
      if (nightFactor > 0.2) {
        const winColor = `rgba(253, 224, 71, ${nightFactor * 0.85})`;
        fillQuad(ctx, pt(-vw - 0.3, -12, 8), pt(-vw - 0.3, -2, 8), pt(-vw - 0.3, -2, 17), pt(-vw - 0.3, -12, 17), winColor);
        fillQuad(ctx, pt(-vw - 0.3, 4, 8), pt(-vw - 0.3, 14, 8), pt(-vw - 0.3, 14, 17), pt(-vw - 0.3, 4, 17), winColor);
      }
      break;
    }

    case 'boat': {
      const bob = Math.sin(elapsed * 2 + prop.id) * 2.5;
      const pBoat = projectPoint(worldX + bob, prop.y, 2);
      const bs = prop.scale * pBoat.scale;

      ctx.translate(pBoat.x, pBoat.y);
      ctx.scale(bs, bs * 0.82);

      ctx.strokeStyle = 'rgba(240, 253, 250, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-6, 16);
      ctx.lineTo(-14, 42);
      ctx.moveTo(6, 16);
      ctx.lineTo(14, 42);
      ctx.stroke();

      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.moveTo(0, -24);
      ctx.quadraticCurveTo(11, -8, 9, 16);
      ctx.lineTo(-9, 16);
      ctx.quadraticCurveTo(-11, -8, 0, -24);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#CBD5E1';
      roundedRectPath(ctx, -5.5, -8, 11, 18, 3);
      ctx.fill();
      ctx.fillStyle = nightFactor > 0.3 ? '#FEF08A' : '#0284C7';
      ctx.fillRect(-4, -5, 8, 5);
      break;
    }
  }

  ctx.restore();
}

function drawParticles(
  ctx: CanvasRenderingContext2D,
  world: GameWorld,
  maxWorldY = 9999
) {
  const dist = world.distanceUnits;
  for (const p of world.particles) {
    if (p.y > maxWorldY) continue;
    const proj = projectRoadPoint(dist, p.x, p.y, 9);
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(proj.x, proj.y, p.size * (0.4 + 0.6 * alpha) * proj.scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawSpeedLines(
  ctx: CanvasRenderingContext2D,
  world: GameWorld,
  topWorldY: number,
  bottomWorldY: number
) {
  if (world.state !== 'PLAYING') return;
  const nitroOn = world.player.nitroTimer > 0;
  const intensity =
    Math.max(0, (world.roadSpeed - 560) / 480) +
    (world.player.boosting ? 0.35 : 0) +
    (nitroOn ? 0.75 : 0);
  if (intensity <= 0.05) return;

  const dist = world.distanceUnits;
  ctx.save();
  ctx.strokeStyle = nitroOn
    ? `rgba(125, 211, 252, ${Math.min(0.45, intensity * 0.28)})`
    : `rgba(248, 250, 252, ${Math.min(0.28, intensity * 0.22)})`;
  ctx.lineWidth = nitroOn ? 2.6 : 2;
  const lineStep = 150;
  const offset = (world.roadScroll * 1.45) % lineStep;
  const startY = Math.floor((topWorldY - offset) / lineStep) * lineStep + offset;

  for (let y = startY; y < bottomWorldY; y += lineStep) {
    const len = 38 + intensity * 52;
    const l1 = projectRoadPoint(dist, -ROAD_HALF_WIDTH + 18, y, 8);
    const l2 = projectRoadPoint(dist, -ROAD_HALF_WIDTH + 18, y + len, 8);
    const r1 = projectRoadPoint(dist, ROAD_HALF_WIDTH - 18, y + 60, 8);
    const r2 = projectRoadPoint(dist, ROAD_HALF_WIDTH - 18, y + 60 + len, 8);

    ctx.beginPath();
    ctx.moveTo(l1.x, l1.y);
    ctx.lineTo(l2.x, l2.y);
    ctx.moveTo(r1.x, r1.y);
    ctx.lineTo(r2.x, r2.y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawFloatingTexts(
  ctx: CanvasRenderingContext2D,
  world: GameWorld,
  isCockpit = false
) {
  if (world.floatingTexts.length === 0) return;
  const dist = world.distanceUnits;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const f of world.floatingTexts) {
    const drawY = isCockpit ? Math.min(f.y, PLAYER_BASE_Y - 145) : f.y;
    const drawZ = isCockpit ? 55 : 38;
    const proj = projectRoadPoint(dist, f.x, drawY, drawZ);
    const progress = f.life / f.maxLife;
    const alpha = progress < 0.25 ? progress / 0.25 : 1;
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));

    ctx.font = '700 22px "Barlow Condensed", sans-serif';
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.fillText(f.text, proj.x + 1.5, proj.y + 1.5);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, proj.x, proj.y);

    if (f.subtext) {
      ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      ctx.fillText(f.subtext, proj.x + 1, proj.y + 17);
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(f.subtext, proj.x, proj.y + 16);
    }
  }

  ctx.restore();
}

function drawMeteorTarget(
  ctx: CanvasRenderingContext2D,
  meteor: Meteorite,
  dist: number,
  elapsed: number
) {
  const p = projectRoadPoint(dist, meteor.targetX, meteor.targetY, 0.5);
  const progress = 1 - Math.max(0, meteor.timer) / meteor.duration;
  const rx = meteor.radius * p.scale;
  const ry = rx * 0.62;
  const pulse = 0.65 + Math.sin(elapsed * 18 + meteor.id) * 0.35;

  ctx.save();

  // Growing dark meteor shadow on the asphalt
  ctx.fillStyle = `rgba(10, 12, 20, ${0.18 + progress * 0.44})`;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, rx * (0.28 + progress * 0.72), ry * (0.28 + progress * 0.72), 0, 0, Math.PI * 2);
  ctx.fill();

  // Outer fiery danger ring
  ctx.strokeStyle = `rgba(249, 115, 22, ${0.55 + pulse * 0.4})`;
  ctx.lineWidth = Math.max(1.8, 3 * p.scale);
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Inner shrinking lock-in impact ring
  const innerFrac = Math.max(0.12, 1 - progress);
  ctx.strokeStyle = `rgba(254, 240, 138, ${0.45 + progress * 0.5})`;
  ctx.lineWidth = Math.max(1.2, 2 * p.scale);
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, rx * innerFrac, ry * innerFrac, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Crosshair ticks
  ctx.strokeStyle = `rgba(239, 68, 68, ${0.7 * pulse})`;
  ctx.lineWidth = Math.max(1.2, 1.8 * p.scale);
  ctx.beginPath();
  ctx.moveTo(p.x - rx * 1.18, p.y);
  ctx.lineTo(p.x - rx * 0.65, p.y);
  ctx.moveTo(p.x + rx * 0.65, p.y);
  ctx.lineTo(p.x + rx * 1.18, p.y);
  ctx.moveTo(p.x, p.y - ry * 1.18);
  ctx.lineTo(p.x, p.y - ry * 0.65);
  ctx.moveTo(p.x, p.y + ry * 0.65);
  ctx.lineTo(p.x, p.y + ry * 1.18);
  ctx.stroke();

  ctx.restore();
}

function drawMeteorCrater(
  ctx: CanvasRenderingContext2D,
  crater: MeteorCrater,
  dist: number
) {
  const p = projectRoadPoint(dist, crater.x, crater.y, 0.4);
  const rx = crater.radius * p.scale;
  const ry = rx * 0.62;

  ctx.save();

  // Outer charred blast ring
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, rx * 1.08, ry * 1.08, 0, 0, Math.PI * 2);
  ctx.fill();

  // Jagged rim cracks
  ctx.strokeStyle = 'rgba(51, 65, 85, 0.9)';
  ctx.lineWidth = Math.max(1.2, 2.2 * p.scale);
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, rx * 0.85, ry * 0.85, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Molten glowing center cooling over time
  if (crater.glow > 0.04) {
    const grad = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, rx * 0.78);
    grad.addColorStop(0, `rgba(254, 240, 138, ${0.95 * crater.glow})`);
    grad.addColorStop(0.45, `rgba(249, 115, 22, ${0.82 * crater.glow})`);
    grad.addColorStop(1, 'rgba(153, 27, 27, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, rx * 0.8, ry * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawMeteorite(
  ctx: CanvasRenderingContext2D,
  meteor: Meteorite,
  dist: number
) {
  const head = projectRoadPoint(dist, meteor.x, meteor.y, meteor.z);
  const tailX = meteor.x + (meteor.startX - meteor.targetX) * 0.28;
  const tailY = meteor.y + (meteor.startY - meteor.targetY) * 0.28;
  const tailZ = meteor.z + meteor.startZ * 0.24;
  const tail = projectRoadPoint(dist, tailX, tailY, tailZ);

  const r = Math.max(6, 17 * head.scale);

  ctx.save();

  // Blazing plasma trail across the sky
  const trailGrad = ctx.createLinearGradient(head.x, head.y, tail.x, tail.y);
  trailGrad.addColorStop(0, 'rgba(254, 249, 195, 0.96)');
  trailGrad.addColorStop(0.35, 'rgba(249, 115, 22, 0.82)');
  trailGrad.addColorStop(1, 'rgba(220, 38, 38, 0)');

  const dx = tail.x - head.x;
  const dy = tail.y - head.y;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = (-dy / len) * r * 0.85;
  const ny = (dx / len) * r * 0.85;

  ctx.fillStyle = trailGrad;
  ctx.beginPath();
  ctx.moveTo(head.x + nx, head.y + ny);
  ctx.lineTo(tail.x, tail.y);
  ctx.lineTo(head.x - nx, head.y - ny);
  ctx.closePath();
  ctx.fill();

  // Outer fireball halo
  const halo = ctx.createRadialGradient(head.x, head.y, r * 0.2, head.x, head.y, r * 2.1);
  halo.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
  halo.addColorStop(0.45, 'rgba(249, 115, 22, 0.55)');
  halo.addColorStop(1, 'rgba(239, 68, 68, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(head.x, head.y, r * 2.1, 0, Math.PI * 2);
  ctx.fill();

  // Jagged glowing meteoroid rock core
  ctx.fillStyle = '#451A03';
  ctx.beginPath();
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + meteor.id;
    const rad = r * (0.78 + (i % 2) * 0.28);
    const vx = head.x + Math.cos(a) * rad;
    const vy = head.y + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(vx, vy);
    else ctx.lineTo(vx, vy);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#FB923C';
  ctx.lineWidth = Math.max(1.2, 2 * head.scale);
  ctx.stroke();

  // White-hot leading edge
  ctx.fillStyle = '#FEF9C3';
  ctx.beginPath();
  ctx.arc(head.x, head.y, r * 0.42, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawBikerEnemy(
  ctx: CanvasRenderingContext2D,
  biker: BikerEnemy,
  dist: number,
  elapsed: number
) {
  const worldX = getRoadCenterX(dist, biker.y) + biker.x;
  const pt = makeLocalProjector(worldX, biker.y, 0, biker.angle);

  ctx.save();

  // Red lock-on targeting laser warning down the lane before firing rocket!
  if (biker.aimTelegraph > 0 && biker.state === 'aiming') {
    const startP = pt(5, 28, 18);
    const endP = projectRoadPoint(dist, biker.x, biker.y + 420, 4);
    const blink = 0.5 + Math.sin(elapsed * 32) * 0.5;
    ctx.strokeStyle = `rgba(248, 113, 113, ${(0.35 + biker.aimTelegraph * 0.55) * (0.55 + blink * 0.45)})`;
    ctx.lineWidth = Math.max(1.5, (2 + biker.aimTelegraph * 2.5) * startP.scale);
    ctx.setLineDash([10 * startP.scale, 8 * startP.scale]);
    ctx.beginPath();
    ctx.moveTo(startP.x, startP.y);
    ctx.lineTo(endP.x, endP.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Ground shadow
  fillQuad(
    ctx,
    pt(-10, -28, 0),
    pt(14, -28, 0),
    pt(14, 30, 0),
    pt(-10, 30, 0),
    'rgba(10, 14, 24, 0.48)'
  );

  // Motorcycle lower chassis + wheels
  drawExtrudedBox(ctx, pt, -5, 5, -28, 28, 2, 13, {
    top: '#991B1B',
    rear: '#18181B',
    front: '#18181B',
    left: '#450A0A',
    right: '#7F1D1D',
  });

  // Handlebars
  fillQuad(
    ctx,
    pt(-13, -15, 16),
    pt(13, -15, 16),
    pt(13, -11, 16),
    pt(-13, -11, 16),
    '#94A3B8'
  );

  // Armored outlaw rider torso
  drawExtrudedBox(ctx, pt, -8.5, 8.5, -8, 13, 13, 25, {
    top: '#1E293B',
    rear: '#0F172A',
    front: '#334155',
    left: '#111827',
    right: '#1E293B',
  });

  // Helmeted head (bright crimson/black visor)
  const headP = pt(0, -1, 30);
  ctx.fillStyle = '#DC2626';
  ctx.beginPath();
  ctx.arc(headP.x, headP.y, Math.max(3.5, 6.8 * headP.scale), 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = Math.max(1, 1.5 * headP.scale);
  ctx.stroke();

  // Shoulder-mounted rear-facing rocket launcher tube
  drawExtrudedBox(ctx, pt, 5, 11, -2, 22, 19, 25, {
    top: '#475569',
    rear: '#F97316',
    front: '#1E293B',
    left: '#334155',
    right: '#64748B',
  });

  // Glowing red launcher charge glint when locking on
  if (biker.aimTelegraph > 0) {
    const glint = pt(8, 23, 22);
    const gr = (6 + biker.aimTelegraph * 11) * glint.scale;
    const g = ctx.createRadialGradient(glint.x, glint.y, 1, glint.x, glint.y, gr);
    g.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
    g.addColorStop(0.5, 'rgba(239, 68, 68, 0.85)');
    g.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(glint.x, glint.y, gr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Rear motorcycle taillight
  const tailP = pt(0, 28.5, 10);
  ctx.fillStyle = '#EF4444';
  ctx.beginPath();
  ctx.arc(tailP.x, tailP.y, Math.max(2, 3.6 * tailP.scale), 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawArmyUnit(
  ctx: CanvasRenderingContext2D,
  unit: ArmyUnit,
  dist: number
) {
  const worldX = getRoadCenterX(dist, unit.y) + unit.x;
  const roadAng = getRoadAngle(dist, unit.y);
  const pt = makeLocalProjector(worldX, unit.y, 0, roadAng);
  const dir = unit.side === 'right' ? -1 : 1; // points toward highway

  ctx.save();

  // Ground shadow
  fillQuad(
    ctx,
    pt(-24, -36, 0),
    pt(28, -36, 0),
    pt(28, 38, 0),
    pt(-24, 38, 0),
    'rgba(10, 14, 18, 0.45)'
  );

  // Protective sandbag barricade facing the road
  drawExtrudedBox(ctx, pt, dir * 22 - 7, dir * 22 + 7, -30, 30, 0, 11, {
    top: '#D6C7A1',
    rear: '#A89772',
    front: '#B8A882',
    left: '#9B8A66',
    right: '#C4B590',
  });

  // Armored olive-drab military humvee hull
  drawExtrudedBox(ctx, pt, -18, 18, -32, 32, 3, 21, {
    top: '#4D5D3B',
    rear: '#2F3B24',
    front: '#3A482C',
    left: '#364328',
    right: '#596B45',
    stroke: '#1F2918',
  });

  // Armored cabin roof
  drawExtrudedBox(ctx, pt, -14, 14, -14, 18, 21, 31, {
    top: '#5C6F47',
    rear: '#2F3B24',
    front: '#1E293B',
    left: '#3F4E30',
    right: '#4D5D3B',
  });

  // White military star stencil on roof
  const starP = pt(0, 2, 31.5);
  ctx.fillStyle = 'rgba(241, 245, 249, 0.8)';
  ctx.beginPath();
  ctx.arc(starP.x, starP.y, Math.max(2, 4.2 * starP.scale), 0, Math.PI * 2);
  ctx.fill();

  // Rotating roof turret + gun barrel aiming at the player
  const turretBase = projectRoadPoint(dist, unit.x, unit.y, 33);
  const barrelLen = 30;
  const barrelEndX = unit.x + Math.cos(unit.aimAngle) * barrelLen;
  const barrelEndY = unit.y + Math.sin(unit.aimAngle) * barrelLen;
  const barrelTip = projectRoadPoint(dist, barrelEndX, barrelEndY, 31);

  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = Math.max(2.5, 4.8 * turretBase.scale);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(turretBase.x, turretBase.y);
  ctx.lineTo(barrelTip.x, barrelTip.y);
  ctx.stroke();

  // Gunner helmet
  ctx.fillStyle = '#365314';
  ctx.beginPath();
  ctx.arc(turretBase.x, turretBase.y, Math.max(3, 6.2 * turretBase.scale), 0, Math.PI * 2);
  ctx.fill();

  // Blazing muzzle flash when firing!
  if (unit.muzzleFlash > 0.05) {
    const fr = (11 + unit.muzzleFlash * 16) * barrelTip.scale;
    const grad = ctx.createRadialGradient(barrelTip.x, barrelTip.y, 1, barrelTip.x, barrelTip.y, fr);
    grad.addColorStop(0, `rgba(255, 255, 255, ${unit.muzzleFlash})`);
    grad.addColorStop(0.45, `rgba(250, 204, 21, ${0.9 * unit.muzzleFlash})`);
    grad.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(barrelTip.x, barrelTip.y, fr, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawEnemyProjectile(
  ctx: CanvasRenderingContext2D,
  proj: EnemyProjectile,
  dist: number
) {
  ctx.save();

  if (proj.kind === 'biker_rocket') {
    const nose = projectRoadPoint(dist, proj.x, proj.y + 18, 12);
    const tail = projectRoadPoint(dist, proj.x, proj.y - 16, 12);
    const flame = projectRoadPoint(dist, proj.x, proj.y - 30, 12);

    // Exhaust flame behind rocket
    ctx.strokeStyle = '#F97316';
    ctx.lineWidth = Math.max(3, 7 * tail.scale);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tail.x, tail.y);
    ctx.lineTo(flame.x, flame.y);
    ctx.stroke();

    // Rocket fuselage
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = Math.max(2.6, 5.4 * nose.scale);
    ctx.beginPath();
    ctx.moveTo(tail.x, tail.y);
    ctx.lineTo(nose.x, nose.y);
    ctx.stroke();

    // Red warhead tip + danger glow
    const gr = Math.max(5, 11 * nose.scale);
    const glow = ctx.createRadialGradient(nose.x, nose.y, 1, nose.x, nose.y, gr);
    glow.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
    glow.addColorStop(0.5, 'rgba(239, 68, 68, 0.7)');
    glow.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(nose.x, nose.y, gr, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.arc(nose.x, nose.y, Math.max(2.2, 4 * nose.scale), 0, Math.PI * 2);
    ctx.fill();
  } else {
    // High-velocity glowing army tracer round streaking across the highway
    const head = projectRoadPoint(dist, proj.x, proj.y, 13);
    const tail = projectRoadPoint(dist, proj.x - proj.vx * 0.048, proj.y - proj.vy * 0.048, 13);

    ctx.strokeStyle = 'rgba(249, 115, 22, 0.55)';
    ctx.lineWidth = Math.max(3, 6.2 * head.scale);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tail.x, tail.y);
    ctx.lineTo(head.x, head.y);
    ctx.stroke();

    ctx.strokeStyle = '#FEF08A';
    ctx.lineWidth = Math.max(1.6, 2.8 * head.scale);
    ctx.beginPath();
    ctx.moveTo(tail.x, tail.y);
    ctx.lineTo(head.x, head.y);
    ctx.stroke();
  }

  ctx.restore();
}
