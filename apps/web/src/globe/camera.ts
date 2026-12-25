import { MAX_TILT } from './geometry';
import {
  angularDistance,
  cameraPose,
  clamp,
  countryRange,
  degrees,
  describePosition,
  homeRange,
  lookAt,
  multiply,
  perspective,
  pickEllipsoid,
  radians,
  wrapLongitude,
  type CameraPose,
  type GeoPoint,
  type Orbit,
  type PositionDescription,
} from './math';

export interface Transition {
  from: Orbit;
  to: Orbit;
  t0: number;
  dur: number;
  lift: number;
}

export const MIN_RANGE = 0.14;
export const MAX_RANGE = 9.4;
export const MAX_PIXELS = 3_686_400;
export const AUTO_FRAME_INTERVAL = 1000 / 30;
export const HOME_LONGITUDE = -3;
export const HOME_LATITUDE = 34;
export const DETAIL_RANGE = 1.15;

export interface CameraState {
  orbit: Orbit;
  pose: CameraPose;
  pos: PositionDescription;
  view: Float32Array;
  proj: Float32Array;
  mvp: Float32Array;
  pickA: GeoPoint;
  pickB: GeoPoint;
  anim: Transition | null;
  vx: number;
  vy: number;
  dragAt: number;
  w: number;
  h: number;
  intro: boolean;
  moved: boolean;
  auto: boolean;
  reduced: boolean;
}

export function createCameraState(
  auto: boolean,
  reduced: boolean,
): CameraState {
  return {
    orbit: {
      longitude: HOME_LONGITUDE,
      latitude: HOME_LATITUDE,
      range: 2,
      tilt: 0,
    },
    pose: { eye: [0, 0, 0], target: [0, 0, 0], up: [0, 0, 0] },
    pos: { longitude: 0, latitude: 0, heightM: 0 },
    view: new Float32Array(16),
    proj: new Float32Array(16),
    mvp: new Float32Array(16),
    pickA: { longitude: 0, latitude: 0 },
    pickB: { longitude: 0, latitude: 0 },
    anim: null,
    vx: 0,
    vy: 0,
    dragAt: 0,
    w: 1,
    h: 1,
    intro: true,
    moved: false,
    auto,
    reduced,
  };
}

export function describeCamera(cam: CameraState, host: HTMLElement): void {
  const described = describePosition(
    cameraPose(cam.orbit, cam.pose).eye,
    cam.pos,
  );
  const data = host.dataset;
  data.cameraHeight = described.heightM.toFixed(2);
  data.cameraLongitude = described.longitude.toFixed(5);
  data.cameraLatitude = described.latitude.toFixed(5);
  data.cameraPitch = (-90 + degrees(cam.orbit.tilt)).toFixed(2);
}

export function pickGlobe(
  cam: CameraState,
  canvas: HTMLCanvasElement,
  x: number,
  y: number,
  out: GeoPoint,
): GeoPoint | null {
  const r = canvas.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return null;
  return pickEllipsoid(
    cameraPose(cam.orbit, cam.pose),
    cam.w / cam.h,
    ((x - r.left) / r.width) * 2 - 1,
    1 - ((y - r.top) / r.height) * 2,
    out,
  );
}

export function isCoasting(cam: CameraState, pointerCount: number): boolean {
  return !cam.reduced && pointerCount === 0 && Math.hypot(cam.vx, cam.vy) > 0.8;
}

export function resizeCamera(
  cam: CameraState,
  host: HTMLElement,
  canvas: HTMLCanvasElement,
  gl: WebGL2RenderingContext | null,
  lost: boolean,
): void {
  const size = host.getBoundingClientRect();
  cam.w = Math.max(size.width, 1);
  cam.h = Math.max(size.height, 1);
  const dpr = Math.min(
    window.devicePixelRatio || 1,
    2,
    Math.sqrt(MAX_PIXELS / (cam.w * cam.h)),
  );
  const width = Math.max(1, Math.floor(cam.w * dpr));
  const height = Math.max(1, Math.floor(cam.h * dpr));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  if (!lost) gl?.viewport(0, 0, width, height);
  if (!cam.moved) {
    const range = homeRange(cam.w / cam.h);
    if (cam.anim) cam.anim.to.range = range;
    else cam.orbit.range = range * (cam.intro && !cam.reduced ? 1.055 : 1);
  }
  describeCamera(cam, host);
}

export function computeCameraMvp(cam: CameraState): CameraPose {
  const nextPose = cameraPose(cam.orbit, cam.pose);
  perspective(
    cam.proj,
    cam.w / cam.h,
    Math.max(0.01, cam.orbit.range * 0.05),
    cam.orbit.range + 3,
  );
  lookAt(cam.view, nextPose.eye, nextPose.target, nextPose.up);
  multiply(cam.mvp, cam.proj, cam.view);
  return nextPose;
}

export function stepCamera(
  cam: CameraState,
  host: HTMLElement,
  time: number,
  lastFrame: number,
  coast: boolean,
  rotating: boolean,
): boolean {
  const o = cam.orbit;
  if (cam.anim) {
    const tr = cam.anim;
    if (!tr.t0) tr.t0 = time;
    const p = clamp((time - tr.t0) / tr.dur, 0, 1);
    const ease = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
    o.longitude = wrapLongitude(
      tr.from.longitude +
        wrapLongitude(tr.to.longitude - tr.from.longitude) * ease,
    );
    o.latitude = tr.from.latitude + (tr.to.latitude - tr.from.latitude) * ease;
    const baseRange = tr.from.range + (tr.to.range - tr.from.range) * ease;
    o.range = clamp(
      baseRange + tr.lift * 4 * p * (1 - p),
      MIN_RANGE,
      MAX_RANGE,
    );
    o.tilt = tr.from.tilt + (tr.to.tilt - tr.from.tilt) * ease;
    if (p === 1) cam.anim = null;
    describeCamera(cam, host);
    return true;
  }
  if (coast) {
    const dt = lastFrame ? Math.max(0.016, (time - lastFrame) / 1000) : 0.016;
    const s = Math.min(dt, 0.05);
    o.longitude = wrapLongitude(o.longitude + cam.vx * s);
    o.latitude = clamp(o.latitude + cam.vy * s, -85, 85);
    const decay = Math.exp(-dt * 8);
    cam.vx *= decay;
    cam.vy *= decay;
    if (Math.hypot(cam.vx, cam.vy) < 1) {
      cam.vx = 0;
      cam.vy = 0;
    }
    describeCamera(cam, host);
    return true;
  }
  if (rotating && lastFrame) {
    o.longitude = wrapLongitude(
      o.longitude + Math.min((time - lastFrame) / 1_000, 0.1) * 0.3,
    );
  }
  return false;
}

/** Returns true when reducedMotion snapped immediately and caller should flush change hooks. */
export function moveCameraTo(
  cam: CameraState,
  to: Orbit,
  dur = 850,
  lift = 0,
): boolean {
  cam.vx = 0;
  cam.vy = 0;
  if (cam.reduced) {
    Object.assign(cam.orbit, to);
    cam.anim = null;
    return true;
  }
  cam.anim = { from: { ...cam.orbit }, to, t0: 0, dur, lift };
  return false;
}

export function goToTarget(
  cam: CameraState,
  longitude: number,
  latitude: number,
  range?: number,
  span?: number,
): boolean {
  const targetLon = wrapLongitude(longitude);
  const targetLat = clamp(latitude, -85, 85);
  const targetRange =
    range !== undefined
      ? clamp(range, MIN_RANGE, MAX_RANGE)
      : countryRange(span ?? 16, cam.w / cam.h);
  const dist = angularDistance(
    cam.orbit.longitude,
    cam.orbit.latitude,
    targetLon,
    targetLat,
  );
  return moveCameraTo(
    cam,
    {
      longitude: targetLon,
      latitude: targetLat,
      range: targetRange,
      tilt: 0,
    },
    Math.round(700 + Math.min(dist, Math.PI) * 180),
    Math.min(1.5, dist * 0.6),
  );
}

export function zoomCameraAt(
  cam: CameraState,
  canvas: HTMLCanvasElement,
  x: number,
  y: number,
  nextRange: number,
): void {
  const before = pickGlobe(cam, canvas, x, y, cam.pickA);
  cam.orbit.range = clamp(nextRange, MIN_RANGE, MAX_RANGE);
  const after = before ? pickGlobe(cam, canvas, x, y, cam.pickB) : null;
  if (before && after) {
    cam.orbit.longitude = wrapLongitude(
      cam.orbit.longitude + wrapLongitude(before.longitude - after.longitude),
    );
    cam.orbit.latitude = clamp(
      cam.orbit.latitude + (before.latitude - after.latitude),
      -85,
      85,
    );
  }
}

export function dragCamera(
  cam: CameraState,
  canvas: HTMLCanvasElement,
  prevX: number,
  prevY: number,
  nextX: number,
  nextY: number,
  dx: number,
  dy: number,
): void {
  const before = pickGlobe(cam, canvas, prevX, prevY, cam.pickA);
  const after = before ? pickGlobe(cam, canvas, nextX, nextY, cam.pickB) : null;
  const rawLon =
    before && after ? wrapLongitude(before.longitude - after.longitude) : 0;
  const rawLat = before && after ? before.latitude - after.latitude : 0;
  let dLon: number;
  let dLat: number;
  if (before && after && Math.abs(rawLon) < 25 && Math.abs(rawLat) < 25) {
    dLon = rawLon;
    dLat = rawLat;
  } else {
    const scale = Math.max(0.001, Math.min(1, cam.orbit.range / 3));
    dLon =
      (-dx * 0.3 * scale) /
      Math.max(0.25, Math.cos(radians(cam.orbit.latitude)));
    dLat = dy * 0.25 * scale;
  }
  cam.orbit.longitude = wrapLongitude(cam.orbit.longitude + dLon);
  cam.orbit.latitude = clamp(cam.orbit.latitude + dLat, -85, 85);
  const now = performance.now();
  const dt = Math.max(0.008, (now - cam.dragAt) / 1000);
  if (cam.dragAt && dt < 0.12) {
    cam.vx = clamp(cam.vx * 0.45 + (dLon / dt) * 0.55, -120, 120);
    cam.vy = clamp(cam.vy * 0.45 + (dLat / dt) * 0.55, -120, 120);
  }
  cam.dragAt = now;
}

export function rotateCamera(cam: CameraState, direction: number): void {
  const step = clamp(cam.orbit.range * 4.5, 0.8, 12);
  if (Math.abs(direction) === 2)
    cam.orbit.latitude = clamp(
      cam.orbit.latitude - Math.sign(direction) * step,
      -85,
      85,
    );
  else cam.orbit.longitude += Math.sign(direction) * step;
}

export function tiltCamera(cam: CameraState, dy?: number, factor = 0): void {
  if (dy === undefined) cam.orbit.tilt = cam.orbit.tilt > 0.01 ? 0 : MAX_TILT;
  else {
    cam.orbit.tilt = clamp(cam.orbit.tilt + dy * factor, 0, MAX_TILT);
    cam.vx = 0;
    cam.vy = 0;
  }
}
