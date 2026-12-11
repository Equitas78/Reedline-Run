import {
  DIFFICULTIES,
  LIVERIES,
  MAX_PLAYER_HEALTH,
  PLAYER_BASE_Y,
} from './constants';
import { computePoliceProximity, speedToKmh } from './engine';
import { getRoadAngle } from './roadCurve';
import type { GameWorld } from './types';

const GEAR_THRESHOLDS = [0.0, 0.22, 0.42, 0.62, 0.84, 1.08, 1.6];

function computeGearAndRpm(world: GameWorld): { gear: number; rpmFrac: number } {
  const cfg = DIFFICULTIES[world.difficulty];
  const speedRatio = Math.max(
    0,
    Math.min(
      1.55,
      (world.roadSpeed - cfg.startSpeed * 0.65) / (cfg.maxSpeed - cfg.startSpeed * 0.65)
    )
  );
  let gear = 1;
  while (gear < 6 && speedRatio > GEAR_THRESHOLDS[gear]) {
    gear++;
  }
  const lo = GEAR_THRESHOLDS[gear - 1];
  const hi = GEAR_THRESHOLDS[gear];
  const inGear = Math.max(0, Math.min(1, (speedRatio - lo) / Math.max(0.08, hi - lo)));
  const boostAdd = (world.player.boosting ? 0.1 : 0) + (world.player.nitroTimer > 0 ? 0.22 : 0);
  const rpmFrac = Math.max(0.18, Math.min(1, 0.28 + inGear * 0.66 + boostAdd));
  return { gear, rpmFrac };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mixTuple(
  c1: [number, number, number],
  c2: [number, number, number],
  t: number
): [number, number, number] {
  const k = Math.max(0, Math.min(1, t));
  return [lerp(c1[0], c2[0], k), lerp(c1[1], c2[1], k), lerp(c1[2], c2[2], k)];
}

function mixRgb(
  c1: [number, number, number],
  c2: [number, number, number],
  t: number
): string {
  const [r, g, b] = mixTuple(c1, c2, t);
  return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
}

/**
 * Renders the dynamic Mediterranean coastal sky, celestial bodies, clouds,
 * and distant mountain ridge above the horizon line in Cockpit ('inside car') view.
 */
export function drawCockpitSky(
  ctx: CanvasRenderingContext2D,
  world: GameWorld,
  worldLeft: number,
  worldRight: number,
  topScreenY: number,
  horizonY: number
): void {
  const w = world.weather;
  const fullW = worldRight - worldLeft + 360;
  const x0 = worldLeft - 180;
  const skyH = horizonY - topScreenY + 24;

  // Compute day -> sunset -> night -> storm sky gradient colors
  const dayTop: [number, number, number] = [28, 102, 178];
  const dayMid: [number, number, number] = [96, 174, 232];
  const dayHor: [number, number, number] = [194, 228, 248];

  const sunTop: [number, number, number] = [54, 48, 108];
  const sunMid: [number, number, number] = [198, 92, 86];
  const sunHor: [number, number, number] = [251, 166, 94];

  const nightTop: [number, number, number] = [5, 10, 24];
  const nightMid: [number, number, number] = [12, 22, 48];
  const nightHor: [number, number, number] = [26, 40, 72];

  const stormTop: [number, number, number] = [38, 48, 62];
  const stormHor: [number, number, number] = [98, 114, 130];

  const mixDaySun = (
    d: [number, number, number],
    s: [number, number, number],
    n: [number, number, number],
    st: [number, number, number]
  ): string => {
    const r1 = lerp(d[0], s[0], w.sunsetFactor);
    const g1 = lerp(d[1], s[1], w.sunsetFactor);
    const b1 = lerp(d[2], s[2], w.sunsetFactor);
    const r2 = lerp(r1, n[0], w.nightFactor);
    const g2 = lerp(g1, n[1], w.nightFactor);
    const b2 = lerp(b1, n[2], w.nightFactor);
    const overcast = Math.min(0.85, w.rainIntensity * 0.72 + w.fogIntensity * 0.45);
    return mixRgb([r2, g2, b2], st, overcast * (1 - w.nightFactor * 0.65));
  };

  const skyGrad = ctx.createLinearGradient(0, topScreenY, 0, horizonY + 12);
  skyGrad.addColorStop(0, mixDaySun(dayTop, sunTop, nightTop, stormTop));
  skyGrad.addColorStop(0.58, mixDaySun(dayMid, sunMid, nightMid, stormTop));
  skyGrad.addColorStop(1, mixDaySun(dayHor, sunHor, nightHor, stormHor));

  ctx.save();
  ctx.fillStyle = skyGrad;
  ctx.fillRect(x0, topScreenY - 40, fullW, skyH + 40);

  // Subtle horizontal parallax shift as the coastal road curves
  const curveShift = -getRoadAngle(world.distanceUnits, PLAYER_BASE_Y) * 260;

  // Stars at night (visible when not heavily overcast)
  const starVis = Math.max(0, (w.nightFactor - 0.35) * 1.45) * (1 - w.rainIntensity * 0.85);
  if (starVis > 0.04) {
    ctx.fillStyle = `rgba(241, 245, 249, ${starVis * 0.8})`;
    for (let i = 0; i < 42; i++) {
      const sx = x0 + ((i * 197 + 83 + curveShift * 0.25 + fullW * 2) % fullW);
      const sy = topScreenY + 14 + ((i * 89) % Math.max(40, horizonY - topScreenY - 56));
      const twinkle = 0.65 + Math.sin(world.elapsedTime * 2.5 + i * 1.7) * 0.35;
      const r = (i % 4 === 0 ? 1.8 : 1.1) * twinkle;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Sun or Moon over the Mediterranean Sea (left-center sky)
  const celestialX = -220 + curveShift * 0.45;
  const celestialY = horizonY - 92 + w.sunsetFactor * 48;
  const clearSky = 1 - Math.min(0.88, w.rainIntensity * 0.78 + w.fogIntensity * 0.65);

  if (clearSky > 0.1) {
    if (w.nightFactor > 0.52) {
      // Glowing silver moon
      const moonA = (w.nightFactor - 0.45) * 1.6 * clearSky;
      const glow = ctx.createRadialGradient(celestialX, celestialY - 26, 4, celestialX, celestialY - 26, 72);
      glow.addColorStop(0, `rgba(226, 232, 240, ${moonA * 0.5})`);
      glow.addColorStop(1, 'rgba(226, 232, 240, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(celestialX, celestialY - 26, 72, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = `rgba(248, 250, 252, ${Math.min(0.95, moonA)})`;
      ctx.beginPath();
      ctx.arc(celestialX, celestialY - 26, 17, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Warm coastal sun
      const sunA = (1 - w.nightFactor * 1.6) * clearSky;
      const glowR = 115 + w.sunsetFactor * 60;
      const sunGlow = ctx.createRadialGradient(celestialX, celestialY, 8, celestialX, celestialY, glowR);
      sunGlow.addColorStop(
        0,
        w.sunsetFactor > 0.25
          ? `rgba(254, 215, 170, ${sunA * 0.85})`
          : `rgba(254, 249, 195, ${sunA * 0.75})`
      );
      sunGlow.addColorStop(
        0.4,
        w.sunsetFactor > 0.25
          ? `rgba(251, 146, 60, ${sunA * 0.36})`
          : `rgba(253, 224, 71, ${sunA * 0.2})`
      );
      sunGlow.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = sunGlow;
      ctx.beginPath();
      ctx.arc(celestialX, celestialY, glowR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = `rgba(255, 251, 235, ${Math.min(0.95, sunA)})`;
      ctx.beginPath();
      ctx.arc(celestialX, celestialY, 22, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Soft drifting coastal clouds
  const cloudAlpha = Math.max(0.14, 0.34 - w.nightFactor * 0.16 + w.rainIntensity * 0.25);
  const cloudColor =
    w.nightFactor > 0.5
      ? `rgba(51, 65, 95, ${cloudAlpha})`
      : w.rainIntensity > 0.35
        ? `rgba(100, 116, 139, ${cloudAlpha * 1.25})`
        : w.sunsetFactor > 0.3
          ? `rgba(253, 186, 116, ${cloudAlpha})`
          : `rgba(248, 250, 252, ${cloudAlpha})`;

  ctx.fillStyle = cloudColor;
  for (let i = 0; i < 6; i++) {
    const cx =
      x0 +
      (((i * 310 + world.elapsedTime * (8 + (i % 3) * 4) + curveShift * 0.55) % (fullW + 240)) +
        fullW +
        240) %
        (fullW + 240) -
      120;
    const cy = horizonY - 120 - (i % 3) * 48;
    const cw = 95 + (i % 3) * 42;
    const ch = 18 + (i % 2) * 10;
    ctx.beginPath();
    ctx.ellipse(cx, cy, cw, ch, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - cw * 0.42, cy + 5, cw * 0.58, ch * 0.75, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + cw * 0.45, cy + 6, cw * 0.52, ch * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distant coastal mountain range silhouette on the right half
  const mtnColor = mixRgb(
    mixTuple([88, 122, 118], [96, 68, 86], w.sunsetFactor),
    [16, 26, 44],
    w.nightFactor
  );
  ctx.fillStyle = mtnColor;
  ctx.beginPath();
  ctx.moveTo(-40 + curveShift * 0.5, horizonY + 6);
  const peaks: Array<[number, number]> = [
    [60, 26],
    [185, 58],
    [320, 40],
    [475, 76],
    [640, 52],
    [820, 84],
    [1040, 48],
    [1300, 62],
  ];
  for (const [px, ph] of peaks) {
    ctx.lineTo(px + curveShift * 0.5, horizonY - ph);
  }
  ctx.lineTo(worldRight + 260, horizonY + 8);
  ctx.closePath();
  ctx.fill();

  // Closer warm hillside ridge on right
  const ridgeColor = mixRgb(
    mixTuple([74, 108, 72], [86, 66, 64], w.sunsetFactor),
    [12, 22, 32],
    w.nightFactor
  );
  ctx.fillStyle = ridgeColor;
  ctx.beginPath();
  ctx.moveTo(70 + curveShift * 0.75, horizonY + 8);
  const nearPeaks: Array<[number, number]> = [
    [190, 24],
    [340, 38],
    [520, 28],
    [710, 48],
    [940, 34],
    [1250, 44],
  ];
  for (const [px, ph] of nearPeaks) {
    ctx.lineTo(px + curveShift * 0.75, horizonY - ph);
  }
  ctx.lineTo(worldRight + 260, horizonY + 10);
  ctx.closePath();
  ctx.fill();

  // Soft horizon atmospheric blend seam
  const seamGrad = ctx.createLinearGradient(0, horizonY - 28, 0, horizonY + 18);
  seamGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
  seamGrad.addColorStop(
    0.55,
    w.nightFactor > 0.5
      ? `rgba(18, 30, 58, ${0.42 * w.nightFactor})`
      : w.sunsetFactor > 0.3
        ? `rgba(251, 146, 60, ${0.28 * w.sunsetFactor})`
        : 'rgba(219, 234, 254, 0.34)'
  );
  seamGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = seamGrad;
  ctx.fillRect(x0, horizonY - 28, fullW, 46);

  ctx.restore();
}

/**
 * Draws the screen-space driver cockpit: painted car hood with racing stripes,
 * rain wipers, A-pillars, live rear-view mirror (showing pursuing police!),
 * sculpted dashboard, digital/analog gauge cluster, and rotating steering wheel.
 */
export function drawCockpitInterior(
  ctx: CanvasRenderingContext2D,
  world: GameWorld,
  w: number,
  h: number
): void {
  const player = world.player;
  const livery = LIVERIES[player.livery];
  const weather = world.weather;
  const speedKmh = speedToKmh(world.roadSpeed);
  const { gear, rpmFrac } = computeGearAndRpm(world);
  const isPlaying = world.state === 'PLAYING';

  // Subtle mechanical vibration + steering body lean
  const vibAmp = isPlaying
    ? (0.55 + Math.min(1, world.roadSpeed / 950) * 1.15) *
      (player.nitroTimer > 0 ? 1.85 : 1) *
      (player.isAirborne ? 0.25 : 1)
    : 0.25;
  const vibY = Math.sin(world.elapsedTime * 54) * vibAmp;
  const vibX = Math.cos(world.elapsedTime * 41) * vibAmp * 0.5;
  const steerNorm = Math.max(-1, Math.min(1, player.steerAngle / 0.22));
  const leanX = -steerNorm * 16;
  const pitchDrop = (player.boosting ? 4 : 0) + (player.nitroTimer > 0 ? 7 : 0) - (player.braking ? 5 : 0);

  const cx = w * 0.5 + leanX * 0.45 + vibX;
  const dashTopY = h * 0.785 + vibY + pitchDrop * 0.35;
  const hoodTopY = h * 0.695 + vibY * 0.7 + pitchDrop * 0.45;
  const compact = w < 640;

  ctx.save();

  // 1. Subtle Windshield Tint & Upper Sun Glare Band
  const glassGrad = ctx.createLinearGradient(0, 0, 0, h * 0.22);
  glassGrad.addColorStop(0, 'rgba(6, 12, 24, 0.36)');
  glassGrad.addColorStop(1, 'rgba(6, 12, 24, 0)');
  ctx.fillStyle = glassGrad;
  ctx.fillRect(0, 0, w, h * 0.22);

  // 2. Visible Painted Sports-Car Hood & Twin Racing Stripes Through Lower Windshield
  drawCarHood(ctx, w, h, cx, hoodTopY, dashTopY, livery, weather.nightFactor, player.nitroTimer > 0);

  // 3. Animated Windshield Wipers When Raining
  if (weather.rainIntensity > 0.12) {
    drawWindshieldWipers(ctx, w, h, dashTopY, world.elapsedTime, weather.rainIntensity);
  }

  // 4. Sleek Windshield A-Pillars & Top Roof Headliner Frame
  const pillarTopW = compact ? 18 : 34;
  const pillarBotW = compact ? 42 : 76;
  ctx.fillStyle = '#0C1018';

  // Left A-pillar
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(pillarTopW + 38, 0);
  ctx.lineTo(pillarBotW, dashTopY + 32);
  ctx.lineTo(0, dashTopY + 32);
  ctx.closePath();
  ctx.fill();

  // Right A-pillar
  ctx.beginPath();
  ctx.moveTo(w, 0);
  ctx.lineTo(w - pillarTopW - 38, 0);
  ctx.lineTo(w - pillarBotW, dashTopY + 32);
  ctx.lineTo(w, dashTopY + 32);
  ctx.closePath();
  ctx.fill();

  // Subtle pillar inner bevel highlight
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pillarTopW + 36, 0);
  ctx.lineTo(pillarBotW - 2, dashTopY + 24);
  ctx.moveTo(w - pillarTopW - 36, 0);
  ctx.lineTo(w - pillarBotW + 2, dashTopY + 24);
  ctx.stroke();

  // Top headliner edge strip
  const roofH = compact ? 10 : 14;
  ctx.fillStyle = '#0B0F16';
  ctx.fillRect(0, 0, w, roofH);

  // 5. Live Center Rear-View Mirror (positioned cleanly in the open top-center gap between HUD sides!)
  if (w >= 540) {
    drawRearViewMirror(ctx, world, w, roofH, vibY * 0.4);
  }

  // 6. Sculpted Dashboard Cowl & Carbon Fiber Lower Trim
  drawDashboard(
    ctx,
    w,
    h,
    cx,
    dashTopY,
    livery.body,
    livery.accent,
    speedKmh,
    gear,
    rpmFrac,
    player.health,
    player.nitroTimer > 0,
    player.isAirborne,
    weather.nightFactor
  );

  // 7. Interactive Rotating Sports Steering Wheel
  const wheelAngle = steerNorm * 0.85; // ~48 deg max turn
  drawSteeringWheel(
    ctx,
    cx,
    h + (compact ? 26 : 36) + vibY,
    Math.min(compact ? 115 : 158, w * 0.22),
    wheelAngle,
    livery.body,
    player.nitroTimer > 0,
    weather.nightFactor
  );

  // 8. Nitro Peripheral Cockpit Cabin Blue Glow
  if (player.nitroTimer > 0) {
    const nGrad = ctx.createRadialGradient(w * 0.5, h * 0.92, 20, w * 0.5, h * 0.92, w * 0.55);
    nGrad.addColorStop(0, 'rgba(56, 189, 248, 0.16)');
    nGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = nGrad;
    ctx.fillRect(0, dashTopY - 80, w, h - dashTopY + 80);
  }

  ctx.restore();
}

function drawCarHood(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cx: number,
  hoodTopY: number,
  dashTopY: number,
  livery: { body: string; bodyDark: string; stripe: string },
  nightFactor: number,
  nitroActive: boolean
): void {
  const hoodHalfTop = Math.min(w * 0.28, 300);
  const hoodHalfBot = Math.min(w * 0.46, 520);
  const baseY = Math.min(h, dashTopY + 34);

  ctx.save();

  // Main painted hood trapezoid
  const hoodGrad = ctx.createLinearGradient(0, hoodTopY, 0, baseY);
  hoodGrad.addColorStop(0, livery.body);
  hoodGrad.addColorStop(0.55, livery.body);
  hoodGrad.addColorStop(1, livery.bodyDark);

  ctx.fillStyle = hoodGrad;
  ctx.beginPath();
  ctx.moveTo(cx - hoodHalfTop, hoodTopY + 8);
  ctx.quadraticCurveTo(cx, hoodTopY - 8, cx + hoodHalfTop, hoodTopY + 8);
  ctx.lineTo(cx + hoodHalfBot, baseY);
  ctx.lineTo(cx - hoodHalfBot, baseY);
  ctx.closePath();
  ctx.fill();

  // Twin racing stripes along hood center
  const drawStripe = (offsetTop: number, widthTop: number, offsetBot: number, widthBot: number) => {
    ctx.fillStyle = livery.stripe;
    ctx.beginPath();
    ctx.moveTo(cx + offsetTop, hoodTopY - 1);
    ctx.lineTo(cx + offsetTop + widthTop, hoodTopY - 1);
    ctx.lineTo(cx + offsetBot + widthBot, baseY);
    ctx.lineTo(cx + offsetBot, baseY);
    ctx.closePath();
    ctx.fill();
  };

  drawStripe(-38, 22, -58, 34);
  drawStripe(16, 22, 24, 34);

  // Sculpted hood power-bulge creases & vents
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(cx - hoodHalfTop * 0.62, hoodTopY + 6);
  ctx.lineTo(cx - hoodHalfBot * 0.58, baseY);
  ctx.moveTo(cx + hoodHalfTop * 0.62, hoodTopY + 6);
  ctx.lineTo(cx + hoodHalfBot * 0.58, baseY);
  ctx.stroke();

  // Dark sporty hood air vents
  ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
  const ventY0 = hoodTopY + (baseY - hoodTopY) * 0.24;
  const ventY1 = hoodTopY + (baseY - hoodTopY) * 0.46;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx + side * 78, ventY0);
    ctx.lineTo(cx + side * 116, ventY0 + 3);
    ctx.lineTo(cx + side * 134, ventY1);
    ctx.lineTo(cx + side * 90, ventY1 - 2);
    ctx.closePath();
    ctx.fill();
  }

  // Soft glossy sky/nitro reflection across hood
  const sheen = ctx.createLinearGradient(cx - hoodHalfBot, hoodTopY, cx + hoodHalfBot, hoodTopY);
  sheen.addColorStop(0, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.32, nitroActive ? 'rgba(125, 211, 252, 0.24)' : 'rgba(255,255,255,0.16)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0.04)');
  sheen.addColorStop(0.68, nitroActive ? 'rgba(125, 211, 252, 0.22)' : 'rgba(255,255,255,0.14)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.beginPath();
  ctx.moveTo(cx - hoodHalfTop, hoodTopY + 8);
  ctx.quadraticCurveTo(cx, hoodTopY - 8, cx + hoodHalfTop, hoodTopY + 8);
  ctx.lineTo(cx + hoodHalfBot, baseY);
  ctx.lineTo(cx - hoodHalfBot, baseY);
  ctx.closePath();
  ctx.fill();

  // Night hood dimming so it sits naturally in dark weather
  if (nightFactor > 0.05) {
    ctx.fillStyle = `rgba(6, 10, 22, ${nightFactor * 0.58})`;
    ctx.beginPath();
    ctx.moveTo(cx - hoodHalfTop, hoodTopY + 8);
    ctx.quadraticCurveTo(cx, hoodTopY - 8, cx + hoodHalfTop, hoodTopY + 8);
    ctx.lineTo(cx + hoodHalfBot, baseY);
    ctx.lineTo(cx - hoodHalfBot, baseY);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

function drawWindshieldWipers(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  dashTopY: number,
  elapsed: number,
  rainIntensity: number
): void {
  const speed = 2.6 + rainIntensity * 2.4;
  // Smooth asymmetric wiper sweep (0 = parked right-low, 1 = swept left-high)
  const sweep = 0.5 - 0.5 * Math.cos(elapsed * speed);
  const armLen = Math.min(h * 0.44, w * 0.34);
  const baseY = dashTopY + 12;

  ctx.save();
  ctx.lineCap = 'round';

  for (const pivotX of [w * 0.27, w * 0.64]) {
    const angle = -0.18 - sweep * 1.48; // sweeps upward & left across windshield
    const tipX = pivotX + Math.cos(angle) * armLen;
    const tipY = baseY + Math.sin(angle) * armLen;
    const midX = pivotX + Math.cos(angle) * (armLen * 0.45);
    const midY = baseY + Math.sin(angle) * (armLen * 0.45);

    // Subtle wiped moisture arc sheen
    ctx.strokeStyle = `rgba(226, 232, 240, ${0.07 * rainIntensity})`;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(midX, midY);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();

    // Matte black wiper arm
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(pivotX, baseY);
    ctx.lineTo(midX, midY);
    ctx.stroke();

    // Rubber blade
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(midX, midY);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();
  }

  ctx.restore();
}

function drawRearViewMirror(
  ctx: CanvasRenderingContext2D,
  world: GameWorld,
  w: number,
  roofH: number,
  vibY: number
): void {
  const mw = Math.max(168, Math.min(238, w * 0.21));
  const mh = 52;
  const mx = (w - mw) * 0.5;
  const my = roofH + 10 + vibY;
  const r = 10;

  ctx.save();

  // Mirror mounting stalk
  ctx.fillStyle = '#0B0F16';
  ctx.fillRect(w * 0.5 - 6, 0, 12, my + 4);

  // Outer matte black mirror housing + soft drop shadow
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 5;
  ctx.fillStyle = '#0E131D';
  ctx.beginPath();
  ctx.roundRect(mx - 4, my - 4, mw + 8, mh + 8, r + 3);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  // Clip inside mirror glass
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(mx, my, mw, mh, r);
  ctx.clip();

  const night = world.weather.nightFactor;
  const sunset = world.weather.sunsetFactor;
  const horizonY = my + mh * 0.4;

  // Rear sky inside mirror
  const skyGrad = ctx.createLinearGradient(0, my, 0, horizonY);
  if (night > 0.5) {
    skyGrad.addColorStop(0, '#070D1C');
    skyGrad.addColorStop(1, '#172546');
  } else if (sunset > 0.3) {
    skyGrad.addColorStop(0, '#433878');
    skyGrad.addColorStop(1, '#FB923C');
  } else {
    skyGrad.addColorStop(0, '#2B7AC9');
    skyGrad.addColorStop(1, '#BAE6FD');
  }
  ctx.fillStyle = skyGrad;
  ctx.fillRect(mx, my, mw, mh * 0.42);

  // Rear coastal ground
  ctx.fillStyle = night > 0.5 ? '#121E18' : '#4E6E46';
  ctx.fillRect(mx, horizonY, mw, mh - (horizonY - my));

  // Rear asphalt trapezoid receding into mirror vanishing point
  const vpX = mx + mw * 0.5 - (world.player.x / 220) * (mw * 0.14);
  ctx.fillStyle = night > 0.5 ? '#151A24' : '#262C38';
  ctx.beginPath();
  ctx.moveTo(vpX - 18, horizonY);
  ctx.lineTo(vpX + 18, horizonY);
  ctx.lineTo(mx + mw * 0.94, my + mh + 2);
  ctx.lineTo(mx + mw * 0.06, my + mh + 2);
  ctx.closePath();
  ctx.fill();

  // Rear center amber divider line
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.7)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(vpX, horizonY);
  ctx.lineTo(mx + mw * 0.5 - (world.player.x / 220) * (mw * 0.25), my + mh);
  ctx.stroke();

  // Live Pursuing Police Car in the Rear-View Mirror!
  const pol = world.police;
  if (pol.active && pol.state === 'chasing') {
    const prox = computePoliceProximity(world);
    const visibleProx = Math.max(0.08, prox);
    const carScale = 0.34 + visibleProx * 0.92;
    const relLat = (pol.x - world.player.x) / 220;
    const carX = vpX + relLat * mw * 0.42;
    const carY = horizonY + 8 + visibleProx * (mh * 0.46);
    const cw = 32 * carScale;
    const ch = 15 * carScale;
    const redOn = Math.sin(pol.sirenPhase * 16) > 0;

    // Headlight glow cones
    const hlGrad = ctx.createRadialGradient(carX, carY, 2, carX, carY, cw * 1.25);
    hlGrad.addColorStop(0, 'rgba(224, 242, 254, 0.5)');
    hlGrad.addColorStop(1, 'rgba(224, 242, 254, 0)');
    ctx.fillStyle = hlGrad;
    ctx.beginPath();
    ctx.arc(carX, carY, cw * 1.25, 0, Math.PI * 2);
    ctx.fill();

    // Police cruiser silhouette (black hood, white cabin, grille)
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(carX - cw * 0.5, carY - ch * 0.4, cw, ch * 0.72);
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(carX - cw * 0.36, carY - ch * 0.85, cw * 0.72, ch * 0.48);
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(carX - cw * 0.3, carY - ch * 0.76, cw * 0.6, ch * 0.34);

    // Bright headlights
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(carX - cw * 0.45, carY - ch * 0.16, cw * 0.2, ch * 0.24);
    ctx.fillRect(carX + cw * 0.25, carY - ch * 0.16, cw * 0.2, ch * 0.24);

    // Flashing Red & Blue Siren Lightbar!
    const leftColor = redOn ? '#FF2D55' : '#38BDF8';
    const rightColor = redOn ? '#38BDF8' : '#FF2D55';
    ctx.fillStyle = leftColor;
    ctx.fillRect(carX - cw * 0.28, carY - ch * 1.05, cw * 0.26, ch * 0.22);
    ctx.fillStyle = rightColor;
    ctx.fillRect(carX + cw * 0.02, carY - ch * 1.05, cw * 0.26, ch * 0.22);

    // Siren bloom reflecting inside mirror glass
    const sR = 24 * carScale;
    const gL = ctx.createRadialGradient(carX - cw * 0.16, carY - ch, 1, carX - cw * 0.16, carY - ch, sR);
    gL.addColorStop(0, redOn ? 'rgba(239, 68, 68, 0.78)' : 'rgba(56, 189, 248, 0.78)');
    gL.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gL;
    ctx.beginPath();
    ctx.arc(carX - cw * 0.16, carY - ch, sR, 0, Math.PI * 2);
    ctx.fill();

    const gR = ctx.createRadialGradient(carX + cw * 0.16, carY - ch, 1, carX + cw * 0.16, carY - ch, sR);
    gR.addColorStop(0, redOn ? 'rgba(56, 189, 248, 0.78)' : 'rgba(239, 68, 68, 0.78)');
    gR.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gR;
    ctx.beginPath();
    ctx.arc(carX + cw * 0.16, carY - ch, sR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle mirror glass reflection streak
  ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
  ctx.beginPath();
  ctx.moveTo(mx + 14, my);
  ctx.lineTo(mx + 42, my);
  ctx.lineTo(mx + 22, my + mh);
  ctx.lineTo(mx - 6, my + mh);
  ctx.closePath();
  ctx.fill();

  ctx.restore();

  // Crisp metallic mirror rim
  ctx.strokeStyle =
    pol.active && pol.state === 'chasing' && computePoliceProximity(world) > 0.55
      ? Math.sin(pol.sirenPhase * 16) > 0
        ? 'rgba(248, 113, 113, 0.75)'
        : 'rgba(56, 189, 248, 0.75)'
      : 'rgba(255, 255, 255, 0.2)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(mx, my, mw, mh, r);
  ctx.stroke();

  ctx.restore();
}

function drawDashboard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cx: number,
  dashTopY: number,
  liveryColor: string,
  liveryAccent: string,
  speedKmh: number,
  gear: number,
  rpmFrac: number,
  health: number,
  nitroActive: boolean,
  isAirborne: boolean,
  nightFactor: number
): void {
  const binnacleW = Math.min(w * 0.36, 330);
  const binnacleLift = 34;

  ctx.save();

  // Main upper sculpted Alcantara dashboard shell
  const dashGrad = ctx.createLinearGradient(0, dashTopY - binnacleLift, 0, h);
  dashGrad.addColorStop(0, nightFactor > 0.4 ? '#131823' : '#1B2230');
  dashGrad.addColorStop(0.28, '#10151F');
  dashGrad.addColorStop(1, '#080B11');

  ctx.fillStyle = dashGrad;
  ctx.beginPath();
  ctx.moveTo(-20, h + 10);
  ctx.lineTo(-20, dashTopY + 12);
  ctx.quadraticCurveTo(w * 0.22, dashTopY - 8, cx - binnacleW * 0.56, dashTopY - 4);
  ctx.quadraticCurveTo(cx - binnacleW * 0.44, dashTopY - binnacleLift, cx, dashTopY - binnacleLift);
  ctx.quadraticCurveTo(cx + binnacleW * 0.44, dashTopY - binnacleLift, cx + binnacleW * 0.56, dashTopY - 4);
  ctx.quadraticCurveTo(w * 0.78, dashTopY - 8, w + 20, dashTopY + 12);
  ctx.lineTo(w + 20, h + 10);
  ctx.closePath();
  ctx.fill();

  // Accent contrast stitch line across the dashboard edge
  ctx.strokeStyle = nitroActive ? 'rgba(56, 189, 248, 0.75)' : liveryAccent;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, dashTopY + 14);
  ctx.quadraticCurveTo(w * 0.22, dashTopY - 4, cx - binnacleW * 0.54, dashTopY);
  ctx.moveTo(cx + binnacleW * 0.54, dashTopY);
  ctx.quadraticCurveTo(w * 0.78, dashTopY - 4, w, dashTopY + 14);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Recessed Digital Instrument Cluster Screen inside Binnacle
  const screenW = Math.min(binnacleW * 0.78, 250);
  const screenH = Math.max(54, Math.min(72, h - dashTopY - 22));
  const sx = cx - screenW * 0.5;
  const sy = dashTopY - binnacleLift + 16;

  ctx.fillStyle = '#070B12';
  ctx.beginPath();
  ctx.roundRect(sx, sy, screenW, screenH, 12);
  ctx.fill();
  ctx.strokeStyle = nitroActive ? 'rgba(56, 189, 248, 0.65)' : 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Segmented RPM Shift-Light Bar across top of instrument cluster
  const segCount = 16;
  const segGap = 3;
  const barX = sx + 14;
  const barW = screenW - 28;
  const segW = (barW - segGap * (segCount - 1)) / segCount;
  const barY = sy + 9;
  const litSegs = Math.round(rpmFrac * segCount);

  for (let i = 0; i < segCount; i++) {
    const lit = i < litSegs;
    let color = 'rgba(255, 255, 255, 0.1)';
    if (lit) {
      if (nitroActive) {
        color = '#38BDF8';
      } else if (i >= 13) {
        color = '#EF4444';
      } else if (i >= 10) {
        color = '#F59E0B';
      } else {
        color = '#34D399';
      }
    }
    ctx.fillStyle = color;
    ctx.fillRect(barX + i * (segW + segGap), barY, segW, 6);
  }

  // Digital Telemetry Readouts: Gear | Speed km/h | Hull %
  const midY = sy + screenH * 0.64;

  // Gear indicator (left)
  ctx.fillStyle = nitroActive ? '#38BDF8' : liveryColor;
  ctx.font = '700 22px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(isAirborne ? 'AIR' : `G${gear}`, sx + 16, midY);

  // Speedometer (center)
  ctx.fillStyle = nitroActive ? '#7DD3FC' : '#F8FAFC';
  ctx.font = '700 26px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${speedKmh}`, cx, midY - 2);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 9px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('KM/H', cx, midY + 14);

  // Hull health readout (right)
  const hpColor = health > 60 ? '#34D399' : health > 30 ? '#FBBF24' : '#F87171';
  ctx.fillStyle = hpColor;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.round((health / MAX_PLAYER_HEALTH) * 100)}%`, sx + screenW - 14, midY - 3);
  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 9px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('HULL', sx + screenW - 14, midY + 11);

  ctx.restore();
}

function drawSteeringWheel(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  radius: number,
  angle: number,
  liveryColor: string,
  nitroActive: boolean,
  nightFactor: number
): void {
  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.rotate(angle);

  const rimThickness = Math.max(15, radius * 0.135);

  // Subtle shift paddles behind the spokes
  ctx.fillStyle = '#1E293B';
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(-radius * 0.72, -radius * 0.28, radius * 0.22, radius * 0.34, 5);
  ctx.roundRect(radius * 0.5, -radius * 0.28, radius * 0.22, radius * 0.34, 5);
  ctx.fill();
  ctx.stroke();

  // Three brushed-aluminum metallic steering spokes
  const spokeGrad = ctx.createLinearGradient(-radius, 0, radius, 0);
  spokeGrad.addColorStop(0, '#1E293B');
  spokeGrad.addColorStop(0.5, '#334155');
  spokeGrad.addColorStop(1, '#1E293B');
  ctx.fillStyle = spokeGrad;

  // Left & Right horizontal spokes
  ctx.beginPath();
  ctx.moveTo(-radius + 8, -11);
  ctx.lineTo(-radius * 0.26, -15);
  ctx.lineTo(-radius * 0.26, 15);
  ctx.lineTo(-radius + 8, 12);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(radius - 8, -11);
  ctx.lineTo(radius * 0.26, -15);
  ctx.lineTo(radius * 0.26, 15);
  ctx.lineTo(radius - 8, 12);
  ctx.closePath();
  ctx.fill();

  // Bottom vertical spoke
  ctx.beginPath();
  ctx.moveTo(-16, radius * 0.22);
  ctx.lineTo(16, radius * 0.22);
  ctx.lineTo(12, radius - 8);
  ctx.lineTo(-12, radius - 8);
  ctx.closePath();
  ctx.fill();

  // Leather steering wheel outer rim shadow + body
  ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
  ctx.shadowBlur = 18;
  ctx.strokeStyle = nightFactor > 0.5 ? '#111622' : '#181F2C';
  ctx.lineWidth = rimThickness;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Subtle top specular highlight on leather rim
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, 0, radius - rimThickness * 0.28, -Math.PI * 0.85, -Math.PI * 0.15);
  ctx.stroke();

  // Iconic 12-o'clock motorsport center alignment band (turns with steering!)
  ctx.strokeStyle = nitroActive ? '#38BDF8' : liveryColor;
  ctx.lineWidth = rimThickness + 1;
  ctx.beginPath();
  ctx.arc(0, 0, radius, -Math.PI * 0.5 - 0.085, -Math.PI * 0.5 + 0.085);
  ctx.stroke();

  // Center horn hub
  const hubR = radius * 0.3;
  const hubGrad = ctx.createRadialGradient(-4, -6, 3, 0, 0, hubR);
  hubGrad.addColorStop(0, '#273142');
  hubGrad.addColorStop(1, '#0D121B');
  ctx.fillStyle = hubGrad;
  ctx.beginPath();
  ctx.arc(0, 0, hubR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Subtle center emblem ring
  ctx.strokeStyle = nitroActive ? '#38BDF8' : liveryColor;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, 0, hubR * 0.42, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}
