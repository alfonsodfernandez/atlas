import { createEarthMesh, MAX_TILT } from './geometry';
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
import { copy } from '../texts';
import { earthFragment, earthVertex } from './shaders';
import type { GlobeHandle, GlobeProps, GlobeStatus } from './types';

interface Graphics {
  program: WebGLProgram;
  mvpUniform: WebGLUniformLocation | null;
  eyeUniform: WebGLUniformLocation | null;
  bordersUniform: WebGLUniformLocation | null;
  demoUniform: WebGLUniformLocation | null;
  hoverUniform: WebGLUniformLocation | null;
  sphereVao: WebGLVertexArrayObject;
  texture: WebGLTexture | null;
  indexCount: number;
}
type Pointer = {
  x: number;
  y: number;
  startX: number;
  startY: number;
  moved: boolean;
  button: number;
};
interface MapSource {
  blob: Blob;
  detail: boolean;
}
interface Transition {
  longitude: number;
  latitude: number;
  range: number;
  tilt: number;
  target: Orbit;
  started: number;
  duration: number;
  arcLift: number;
}

// Regional overview: the SDF mask has no street-level detail.
const MIN_RANGE = 0.14;
const MAX_RANGE = 9.4;
const MAX_PIXELS = 3_686_400;
const AUTO_FRAME_INTERVAL = 1000 / 30;
const HOME_LONGITUDE = -3;
const HOME_LATITUDE = 34;
const DETAIL_RANGE = 1.15;

const HOVER_ID: Record<string, number> = { ES: 1, MX: 2, JP: 3 };

function classifyDemoCountry(
  longitude: number,
  latitude: number,
): string | null {
  if (longitude > -20 && longitude < 7 && latitude > 26 && latitude < 45)
    return 'ES';
  if (longitude > -120 && longitude < -85 && latitude > 13 && latitude < 34)
    return 'MX';
  if (longitude > 120 && longitude < 155 && latitude > 23 && latitude < 47)
    return 'JP';
  return null;
}

/** One opaque cartographic globe, drawn only when needed. */
export default function createGlobeRenderer(
  host: HTMLElement,
  options: GlobeProps,
): GlobeHandle {
  const canvas = document.createElement('canvas');
  const abort = new AbortController();
  const cleanup: Array<() => void> = [];
  const gpuCleanup: Array<() => void> = [];
  const pointers = new Map<number, Pointer>();
  const view = new Float32Array(16);
  const projection = new Float32Array(16);
  const mvp = new Float32Array(16);
  const pose: CameraPose = {
    eye: [0, 0, 0],
    target: [0, 0, 0],
    up: [0, 0, 0],
  };
  const position: PositionDescription = {
    longitude: 0,
    latitude: 0,
    heightM: 0,
  };
  const pickA: GeoPoint = { longitude: 0, latitude: 0 };
  const pickB: GeoPoint = { longitude: 0, latitude: 0 };
  const orbit: Orbit = {
    longitude: HOME_LONGITUDE,
    latitude: HOME_LATITUDE,
    range: 2,
    tilt: 0,
  };
  const onAnimationFrame = (time: number) => frame(time);

  let autoRotate = options.autoRotate;
  let bordersVisible = options.bordersVisible;
  let demoVisible = options.demoVisible;
  let reducedMotion = options.reducedMotion;
  let gl: WebGL2RenderingContext | null = null;
  let gpu: Graphics | null = null;
  let activeMap: MapSource | null = null;
  let pendingMap: MapSource | null = null;
  let pickMask: Uint8Array | null = null;
  let pickW = 0;
  let pickH = 0;
  let hover: string | null = null;
  let uploading = false;
  let detailFetching = false;
  let detailRetryAt = 0;
  let intro = true;
  let anim: Transition | null = null;
  let vx = 0;
  let vy = 0;
  let dragAt = 0;
  let loaded = false;
  let ready = false;
  let dead = false;
  let lost = false;
  let visible = true;
  let raf = 0;
  let lastFrame = 0;
  let dirty = true;
  let frames = 0;
  let dpr = 1;
  let cssWidth = 1;
  let cssHeight = 1;
  let moved = false;
  let status: GlobeStatus = { state: 'loading' };

  const report = (state: GlobeStatus['state'], message?: string): void => {
    if (dead) return;
    const next: GlobeStatus = {
      state,
      ...(message ? { message } : {}),
    };
    if (
      status.state === state &&
      status.message === next.message &&
      host.dataset.engineState === state
    )
      return;
    status = next;
    host.dataset.engineState = state;
    host.setAttribute('aria-busy', String(state === 'loading'));
    options.onStatus(next);
  };

  const shader = (type: number, source: string): WebGLShader => {
    const context = gl!;
    const created = context.createShader(type);
    if (!created) throw new Error();
    context.shaderSource(created, source);
    context.compileShader(created);
    if (!context.getShaderParameter(created, context.COMPILE_STATUS)) {
      context.deleteShader(created);
      throw new Error();
    }
    return created;
  };

  const program = (vertex: string, fragment: string): WebGLProgram => {
    const context = gl!;
    const created = context.createProgram();
    if (!created) throw new Error();
    gpuCleanup.push(() => context.deleteProgram(created));
    let a: WebGLShader | undefined;
    let b: WebGLShader | undefined;
    try {
      a = shader(context.VERTEX_SHADER, vertex);
      b = shader(context.FRAGMENT_SHADER, fragment);
      context.attachShader(created, a);
      context.attachShader(created, b);
      context.linkProgram(created);
      if (!context.getProgramParameter(created, context.LINK_STATUS))
        throw new Error();
    } finally {
      if (a) context.deleteShader(a);
      if (b) context.deleteShader(b);
    }
    return created;
  };

  const buffer = (target: number, data: ArrayBufferView): WebGLBuffer => {
    const context = gl!;
    const created = context.createBuffer();
    if (!created) throw new Error();
    gpuCleanup.push(() => context.deleteBuffer(created));
    context.bindBuffer(target, created);
    context.bufferData(target, data, context.STATIC_DRAW);
    return created;
  };

  const vao = (): WebGLVertexArrayObject => {
    const context = gl!;
    const created = context.createVertexArray();
    if (!created) throw new Error();
    gpuCleanup.push(() => context.deleteVertexArray(created));
    context.bindVertexArray(created);
    return created;
  };

  const releaseGraphics = (): void => {
    for (const fn of gpuCleanup.splice(0)) fn();
    gpu = null;
  };

  const createGraphics = (): void => {
    const context = gl!;
    releaseGraphics();
    const compiled = program(earthVertex, earthFragment);
    const mesh = createEarthMesh();
    const sphereVao = vao();
    buffer(context.ARRAY_BUFFER, mesh.vertices);
    buffer(context.ELEMENT_ARRAY_BUFFER, mesh.indices);
    for (const [location, length, offset] of [
      [0, 3, 0],
      [1, 3, 12],
      [2, 2, 24],
    ]) {
      context.enableVertexAttribArray(location!);
      context.vertexAttribPointer(
        location!,
        length!,
        context.FLOAT,
        false,
        32,
        offset!,
      );
    }
    const graphics: Graphics = {
      program: compiled,
      mvpUniform: context.getUniformLocation(compiled, 'uMvp'),
      eyeUniform: context.getUniformLocation(compiled, 'uEye'),
      bordersUniform: context.getUniformLocation(compiled, 'uBorders'),
      demoUniform: context.getUniformLocation(compiled, 'uDemo'),
      hoverUniform: context.getUniformLocation(compiled, 'uHover'),
      sphereVao,
      texture: null,
      indexCount: mesh.indices.length,
    };
    gpu = graphics;
    gpuCleanup.push(() => {
      if (graphics.texture) context.deleteTexture(graphics.texture);
    });
    context.useProgram(compiled);
    context.uniform1i(context.getUniformLocation(compiled, 'uMap'), 0);
    context.uniform1i(graphics.demoUniform, Number(demoVisible));
    context.uniform1i(graphics.bordersUniform, Number(bordersVisible));
    context.uniform1i(
      graphics.hoverUniform,
      hover ? (HOVER_ID[hover] ?? 0) : 0,
    );
    context.clearColor(243 / 255, 239 / 255, 230 / 255, 1);
    context.disable(context.BLEND);
    context.disable(context.DEPTH_TEST);
    context.enable(context.CULL_FACE);
    context.cullFace(context.BACK);
  };

  const extractPickMask = (bitmap: ImageBitmap): void => {
    try {
      const w = bitmap.width;
      const h = bitmap.height;
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(bitmap, 0, 0, w, h);
      const rgba = ctx.getImageData(0, 0, w, h).data;
      const total = w * h;
      const byteLen = Math.ceil(total / 8);
      const mask =
        pickMask && pickMask.length === byteLen
          ? pickMask.fill(0)
          : new Uint8Array(byteLen);
      for (let i = 0; i < total; i += 1) {
        if (rgba[i * 4 + 2]! >= 128) mask[i >> 3]! |= 1 << (i & 7);
      }
      pickMask = mask;
      pickW = w;
      pickH = h;
    } catch {
      /* picking degrades gracefully */
    }
  };

  const pickAt = (x: number, y: number, out: GeoPoint): GeoPoint | null => {
    const r = canvas.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    return pickEllipsoid(
      cameraPose(orbit, pose),
      cssWidth / cssHeight,
      ((x - r.left) / r.width) * 2 - 1,
      1 - ((y - r.top) / r.height) * 2,
      out,
    );
  };

  const demoAt = (p: GeoPoint | null): string | null => {
    if (!p || !demoVisible || !pickMask || pickW === 0 || pickH === 0)
      return null;
    const x =
      Math.floor(((((p.longitude + 180) % 360) + 360) % 360) * (pickW / 360)) %
      pickW;
    const y = clamp(
      Math.floor(((90 - p.latitude) * pickH) / 180),
      0,
      pickH - 1,
    );
    const i = y * pickW + x;
    return (pickMask[i >> 3]! & (1 << (i & 7))) !== 0
      ? classifyDemoCountry(p.longitude, p.latitude)
      : null;
  };

  const scheduleFrame = (): void => {
    if (!raf && !dead && !lost && loaded && gpu && visible && !document.hidden)
      raf = requestAnimationFrame(onAnimationFrame);
  };

  const redraw = (): void => {
    dirty = true;
    scheduleFrame();
  };

  const setHover = (code: string | null): void => {
    if (hover === code) return;
    hover = code;
    host.dataset.hoveredCountry = code ?? '';
    if (gpu && !lost) {
      gl!.uniform1i(gpu.hoverUniform, code ? (HOVER_ID[code] ?? 0) : 0);
      redraw();
    }
    options.onHoverCountry?.(code);
  };

  const updateCursor = (x: number, y: number): void => {
    if (pointers.size > 0) {
      canvas.style.cursor = 'grabbing';
      return;
    }
    const hit = pickAt(x, y, pickA);
    const code = demoAt(hit);
    setHover(code);
    canvas.style.cursor = code ? 'pointer' : hit ? 'grab' : 'default';
  };

  const zoomAt = (x: number, y: number, nextRange: number): void => {
    const before = pickAt(x, y, pickA);
    orbit.range = clamp(nextRange, MIN_RANGE, MAX_RANGE);
    const after = before ? pickAt(x, y, pickB) : null;
    if (before && after) {
      orbit.longitude = wrapLongitude(
        orbit.longitude + wrapLongitude(before.longitude - after.longitude),
      );
      orbit.latitude = clamp(
        orbit.latitude + (before.latitude - after.latitude),
        -85,
        85,
      );
    }
  };

  const uploadTexture = async (
    source: MapSource,
    graphics: Graphics,
  ): Promise<boolean> => {
    const context = gl;
    if (!context || lost) return false;
    const bitmap = await createImageBitmap(source.blob, {
      imageOrientation: 'none',
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
    });
    try {
      if (abort.signal.aborted || gpu !== graphics || context.isContextLost())
        return false;
      const limit = context.getParameter(context.MAX_TEXTURE_SIZE) as number;
      if (
        bitmap.width > limit ||
        bitmap.height > limit ||
        bitmap.width * bitmap.height > 8_388_608
      )
        throw new Error();
      extractPickMask(bitmap);
      const texture = context.createTexture();
      if (!texture) throw new Error();
      try {
        context.activeTexture(context.TEXTURE0);
        context.bindTexture(context.TEXTURE_2D, texture);
        context.texParameteri(
          context.TEXTURE_2D,
          context.TEXTURE_WRAP_S,
          context.REPEAT,
        );
        context.texParameteri(
          context.TEXTURE_2D,
          context.TEXTURE_WRAP_T,
          context.CLAMP_TO_EDGE,
        );
        context.texParameteri(
          context.TEXTURE_2D,
          context.TEXTURE_MIN_FILTER,
          context.LINEAR_MIPMAP_LINEAR,
        );
        context.texParameteri(
          context.TEXTURE_2D,
          context.TEXTURE_MAG_FILTER,
          context.LINEAR,
        );
        context.texImage2D(
          context.TEXTURE_2D,
          0,
          context.RGB8,
          context.RGB,
          context.UNSIGNED_BYTE,
          bitmap,
        );
        context.generateMipmap(context.TEXTURE_2D);
        if (context.isContextLost()) return false;
        if (context.getError() !== context.NO_ERROR) throw new Error();
        const previous = graphics.texture;
        graphics.texture = texture;
        if (previous) context.deleteTexture(previous);
      } finally {
        if (graphics.texture !== texture) {
          context.deleteTexture(texture);
          context.bindTexture(context.TEXTURE_2D, graphics.texture);
        }
      }
      activeMap = source;
      host.dataset.mapDetail = source.detail ? 'detail' : 'base';
      loaded = true;
      if (source.detail) {
        detailFetching = false;
        detailRetryAt = 0;
        if (ready && status.message === copy.errors.detailUnavailable)
          report('ready');
      }
      redraw();
      return true;
    } finally {
      bitmap.close();
    }
  };

  const uploadMaps = async (): Promise<void> => {
    if (uploading || lost || !gpu || dead || gl?.isContextLost()) return;
    uploading = true;
    try {
      while (pendingMap && !lost && !dead && gpu && !gl?.isContextLost()) {
        const source = pendingMap;
        const graphics = gpu;
        try {
          if (!(await uploadTexture(source, graphics))) break;
          if (pendingMap === source) pendingMap = null;
        } catch {
          if (pendingMap === source) pendingMap = null;
          if (abort.signal.aborted) break;
          if (source.detail && activeMap && !activeMap.detail) {
            detailFetching = false;
            detailRetryAt = performance.now() + 15_000;
            if (!loaded) pendingMap = activeMap;
            else report('ready', copy.errors.detailUnavailable);
          } else {
            report('error', copy.errors.mapLoad);
          }
        }
      }
    } finally {
      uploading = false;
      if (pendingMap && !lost && !dead && gpu && !gl?.isContextLost())
        void uploadMaps();
    }
  };

  const queueMap = (source: MapSource): void => {
    if (dead || (activeMap?.detail && !source.detail)) return;
    if (!pendingMap || source.detail || !pendingMap.detail) pendingMap = source;
    void uploadMaps();
  };

  const loadTexture = async (): Promise<void> => {
    try {
      const response = await fetch(
        `${import.meta.env.BASE_URL}maps/atlas-map.png?v=${__ATLAS_MAP_V__}`,
        { signal: abort.signal },
      );
      if (!response.ok) throw new Error();
      const blob = await response.blob();
      if (abort.signal.aborted) return;
      queueMap({ blob, detail: false });
    } catch {
      if (!abort.signal.aborted) report('error', copy.errors.mapLoad);
    }
  };

  const loadDetail = (): void => {
    if (
      !ready ||
      !moved ||
      orbit.range > DETAIL_RANGE ||
      detailFetching ||
      activeMap?.detail ||
      pendingMap?.detail ||
      performance.now() < detailRetryAt
    )
      return;
    detailFetching = true;
    void fetch(
      `${import.meta.env.BASE_URL}maps/atlas-map-detail.png?v=${__ATLAS_DETAIL_V__}`,
      { signal: abort.signal },
    )
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const blob = await response.blob();
        if (!abort.signal.aborted) queueMap({ blob, detail: true });
      })
      .catch(() => {
        detailFetching = false;
        detailRetryAt = performance.now() + 15_000;
        if (!abort.signal.aborted && !lost && ready)
          report('ready', copy.errors.detailUnavailable);
      });
  };

  const coasting = (): boolean =>
    !reducedMotion && pointers.size === 0 && Math.hypot(vx, vy) > 0.8;

  const describe = (): void => {
    const described = describePosition(cameraPose(orbit, pose).eye, position);
    const data = host.dataset;
    data.cameraHeight = described.heightM.toFixed(2);
    data.cameraLongitude = described.longitude.toFixed(5);
    data.cameraLatitude = described.latitude.toFixed(5);
    data.cameraPitch = (-90 + degrees(orbit.tilt)).toFixed(2);
  };

  const interact = (): void => {
    anim = null;
    vx = 0;
    vy = 0;
    intro = false;
    moved = true;
    autoRotate = false;
    options.onInteraction();
  };

  const changed = (): void => {
    orbit.longitude = wrapLongitude(orbit.longitude);
    describe();
    redraw();
    loadDetail();
  };

  const resize = (): void => {
    if (dead) return;
    const size = host.getBoundingClientRect();
    cssWidth = Math.max(size.width, 1);
    cssHeight = Math.max(size.height, 1);
    dpr = Math.min(
      window.devicePixelRatio || 1,
      2,
      Math.sqrt(MAX_PIXELS / (cssWidth * cssHeight)),
    );
    const width = Math.max(1, Math.floor(cssWidth * dpr));
    const height = Math.max(1, Math.floor(cssHeight * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    if (!lost) gl?.viewport(0, 0, width, height);
    perspective(
      projection,
      cssWidth / cssHeight,
      Math.max(0.01, orbit.range * 0.05),
      orbit.range + 3,
    );
    if (!moved) {
      const range = homeRange(cssWidth / cssHeight);
      if (anim) anim.target.range = range;
      else orbit.range = range * (intro && !reducedMotion ? 1.055 : 1);
    }
    describe();
    redraw();
  };

  const moveTo = (target: Orbit, duration = 850, arcLift = 0): void => {
    vx = 0;
    vy = 0;
    if (reducedMotion) {
      orbit.longitude = target.longitude;
      orbit.latitude = target.latitude;
      orbit.range = target.range;
      orbit.tilt = target.tilt;
      anim = null;
      changed();
      return;
    }
    anim = {
      longitude: orbit.longitude,
      latitude: orbit.latitude,
      range: orbit.range,
      tilt: orbit.tilt,
      target,
      started: 0,
      duration,
      arcLift,
    };
    redraw();
  };

  const draw = (): void => {
    const context = gl;
    const graphics = gpu;
    if (!context || !graphics || context.isContextLost()) return;
    const nextPose = cameraPose(orbit, pose);
    perspective(
      projection,
      cssWidth / cssHeight,
      Math.max(0.01, orbit.range * 0.05),
      orbit.range + 3,
    );
    lookAt(view, nextPose.eye, nextPose.target, nextPose.up);
    multiply(mvp, projection, view);
    context.clear(context.COLOR_BUFFER_BIT);
    context.uniformMatrix4fv(graphics.mvpUniform, false, mvp);
    context.uniform3fv(graphics.eyeUniform, nextPose.eye);
    context.drawElements(
      context.TRIANGLES,
      graphics.indexCount,
      context.UNSIGNED_SHORT,
      0,
    );
    if (frames === 0) host.dataset.drawCalls = '1';
    frames += 1;
    host.dataset.frameCount = String(frames);
  };

  const frame = (time: number): void => {
    raf = 0;
    if (dead || lost || !visible || document.hidden) return;
    const animating = anim !== null;
    const coast = coasting();
    const rotating =
      ready && autoRotate && !reducedMotion && !animating && !coast;
    if (
      !dirty &&
      !animating &&
      !coast &&
      (!rotating || time - lastFrame < AUTO_FRAME_INTERVAL - 2)
    ) {
      if (rotating) scheduleFrame();
      return;
    }
    dirty = false;
    if (anim) {
      const tr = anim;
      if (!tr.started) tr.started = time;
      const p = clamp((time - tr.started) / tr.duration, 0, 1);
      const ease = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      orbit.longitude = wrapLongitude(
        tr.longitude + wrapLongitude(tr.target.longitude - tr.longitude) * ease,
      );
      orbit.latitude = tr.latitude + (tr.target.latitude - tr.latitude) * ease;
      const baseRange = tr.range + (tr.target.range - tr.range) * ease;
      orbit.range = clamp(
        baseRange + tr.arcLift * 4 * p * (1 - p),
        MIN_RANGE,
        MAX_RANGE,
      );
      orbit.tilt = tr.tilt + (tr.target.tilt - tr.tilt) * ease;
      if (p === 1) anim = null;
      describe();
      loadDetail();
    } else if (coast) {
      const dt = lastFrame ? Math.max(0.016, (time - lastFrame) / 1000) : 0.016;
      const step = Math.min(dt, 0.05);
      orbit.longitude = wrapLongitude(orbit.longitude + vx * step);
      orbit.latitude = clamp(orbit.latitude + vy * step, -85, 85);
      const decay = Math.exp(-dt * 8);
      vx *= decay;
      vy *= decay;
      if (Math.hypot(vx, vy) < 1) {
        vx = 0;
        vy = 0;
      }
      describe();
      loadDetail();
    }
    if (rotating && lastFrame)
      orbit.longitude = wrapLongitude(
        orbit.longitude + Math.min((time - lastFrame) / 1_000, 0.1) * 0.3,
      );
    lastFrame = time;
    try {
      draw();
      if (rotating) {
        const [x, , z] = pose.eye;
        host.dataset.cameraLongitude = degrees(Math.atan2(-z, x)).toFixed(5);
      }
      if (loaded && !ready) {
        ready = true;
        report('ready');
        if (intro) {
          intro = false;
          if (!reducedMotion)
            moveTo(
              {
                longitude: HOME_LONGITUDE,
                latitude: HOME_LATITUDE,
                range: homeRange(cssWidth / cssHeight),
                tilt: 0,
              },
              1_100,
              0,
            );
        }
        loadDetail();
      }
    } catch {
      ready = false;
      report('error', copy.errors.render);
      return;
    }
    if (anim || coasting() || (ready && autoRotate && !reducedMotion))
      scheduleFrame();
  };

  const installEvents = (): void => {
    const listen = (
      target: EventTarget,
      name: string,
      handler: EventListener,
      listenerOptions?: AddEventListenerOptions,
    ): void => {
      target.addEventListener(name, handler, listenerOptions);
      cleanup.push(() =>
        target.removeEventListener(name, handler, listenerOptions),
      );
    };
    const pointerDown = (event: PointerEvent): void => {
      if (event.button !== 0 && event.button !== 1) return;
      event.preventDefault();
      interact();
      canvas.focus({ preventScroll: true });
      canvas.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
        startX: event.clientX,
        startY: event.clientY,
        moved: false,
        button: event.button,
      });
      canvas.style.cursor = 'grabbing';
    };
    const pointerMove = (event: PointerEvent): void => {
      const previous = pointers.get(event.pointerId);
      if (!previous) {
        if (event.pointerType === 'mouse' && ready)
          updateCursor(event.clientX, event.clientY);
        return;
      }
      const dx = event.clientX - previous.x;
      const dy = event.clientY - previous.y;
      if (
        !previous.moved &&
        Math.hypot(
          event.clientX - previous.startX,
          event.clientY - previous.startY,
        ) > 5
      )
        previous.moved = true;

      if (pointers.size >= 2) {
        let partner: Pointer | undefined;
        for (const pointer of pointers.values()) {
          if (pointer !== previous) {
            partner = pointer;
            break;
          }
        }
        if (!partner) return;
        const previousDistance = Math.hypot(
          previous.x - partner.x,
          previous.y - partner.y,
        );
        const nextDistance = Math.hypot(
          event.clientX - partner.x,
          event.clientY - partner.y,
        );
        if (nextDistance > 1 && previousDistance > 1) {
          zoomAt(
            (event.clientX + partner.x) * 0.5,
            (event.clientY + partner.y) * 0.5,
            (orbit.range * previousDistance) / nextDistance,
          );
        }
        orbit.tilt = clamp(orbit.tilt + dy * 0.003, 0, MAX_TILT);
        vx = 0;
        vy = 0;
      } else if (previous.button === 1 || event.shiftKey) {
        orbit.tilt = clamp(orbit.tilt + dy * 0.006, 0, MAX_TILT);
        vx = 0;
        vy = 0;
      } else {
        const before = pickAt(previous.x, previous.y, pickA);
        const after = before
          ? pickAt(event.clientX, event.clientY, pickB)
          : null;
        const rawLon =
          before && after
            ? wrapLongitude(before.longitude - after.longitude)
            : 0;
        const rawLat = before && after ? before.latitude - after.latitude : 0;
        let dLon: number;
        let dLat: number;
        if (before && after && Math.abs(rawLon) < 25 && Math.abs(rawLat) < 25) {
          dLon = rawLon;
          dLat = rawLat;
        } else {
          const scale = Math.max(0.001, Math.min(1, orbit.range / 3));
          dLon =
            (-dx * 0.3 * scale) /
            Math.max(0.25, Math.cos(radians(orbit.latitude)));
          dLat = dy * 0.25 * scale;
        }
        orbit.longitude = wrapLongitude(orbit.longitude + dLon);
        orbit.latitude = clamp(orbit.latitude + dLat, -85, 85);
        const now = performance.now();
        const dt = Math.max(0.008, (now - dragAt) / 1000);
        if (dragAt && dt < 0.12) {
          vx = clamp(vx * 0.45 + (dLon / dt) * 0.55, -120, 120);
          vy = clamp(vy * 0.45 + (dLat / dt) * 0.55, -120, 120);
        }
        dragAt = now;
      }
      previous.x = event.clientX;
      previous.y = event.clientY;
      changed();
    };
    const pointerUp = (event: PointerEvent): void => {
      const pointer = pointers.get(event.pointerId);
      const wasSingleTap =
        pointer &&
        !pointer.moved &&
        pointer.button === 0 &&
        pointers.size === 1;
      pointers.delete(event.pointerId);
      if (canvas.hasPointerCapture(event.pointerId))
        canvas.releasePointerCapture(event.pointerId);
      if (wasSingleTap && ready) {
        vx = 0;
        vy = 0;
        const hit = pickAt(event.clientX, event.clientY, pickA);
        const country = demoAt(hit);
        if (country) {
          setHover(country);
          options.onSelectCountry?.(country);
        } else if (hit) {
          options.onSelectCountry?.(null);
        }
      } else if (pointers.size === 0 && performance.now() - dragAt > 80) {
        vx = 0;
        vy = 0;
      } else if (coasting()) {
        lastFrame = 0;
        scheduleFrame();
      }
      if (event.pointerType === 'mouse' && ready)
        updateCursor(event.clientX, event.clientY);
      else canvas.style.cursor = 'default';
    };
    const pointerLeave = (): void => {
      if (pointers.size === 0) {
        setHover(null);
        canvas.style.cursor = 'default';
      }
    };
    listen(canvas, 'pointerdown', pointerDown as EventListener);
    listen(canvas, 'pointermove', pointerMove as EventListener);
    listen(canvas, 'pointerup', pointerUp as EventListener);
    listen(canvas, 'pointercancel', pointerUp as EventListener);
    listen(canvas, 'lostpointercapture', pointerUp as EventListener);
    listen(canvas, 'pointerleave', pointerLeave as EventListener);
    listen(canvas, 'dblclick', ((event: MouseEvent) => {
      if (!ready) return;
      const hit = pickAt(event.clientX, event.clientY, pickA);
      if (!hit) return;
      event.preventDefault();
      interact();
      moveTo(
        {
          longitude: hit.longitude,
          latitude: hit.latitude,
          range: clamp(orbit.range * 0.52, MIN_RANGE, MAX_RANGE),
          tilt: orbit.tilt,
        },
        420,
        0,
      );
    }) as EventListener);
    listen(
      canvas,
      'wheel',
      ((event: WheelEvent) => {
        event.preventDefault();
        interact();
        const delta =
          event.deltaY *
          (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? cssHeight : 1);
        zoomAt(
          event.clientX,
          event.clientY,
          orbit.range * Math.exp(clamp(delta, -300, 300) * 0.0015),
        );
        changed();
      }) as EventListener,
      { passive: false },
    );
    listen(canvas, 'webglcontextlost', ((event: Event) => {
      event.preventDefault();
      lost = true;
      gpuCleanup.length = 0;
      gpu = null;
      cancelAnimationFrame(raf);
      raf = 0;
      ready = false;
      loaded = false;
      report('error', copy.errors.contextLost);
    }) as EventListener);
    listen(canvas, 'webglcontextrestored', (() => {
      if (dead) return;
      try {
        lost = false;
        createGraphics();
        resize();
        if (activeMap) queueMap(activeMap);
        else void uploadMaps();
      } catch {
        releaseGraphics();
        report('error', copy.errors.contextRestore);
      }
    }) as EventListener);
    listen(document, 'visibilitychange', (() => {
      lastFrame = 0;
      if (document.hidden) {
        cancelAnimationFrame(raf);
        raf = 0;
      } else redraw();
    }) as EventListener);
    const resizeObserver = new ResizeObserver(() => resize());
    resizeObserver.observe(host);
    cleanup.push(() => resizeObserver.disconnect());
    const intersection = new IntersectionObserver((entries) => {
      const entry = entries[entries.length - 1];
      visible = entry?.isIntersecting ?? true;
      lastFrame = 0;
      if (!visible) {
        cancelAnimationFrame(raf);
        raf = 0;
      } else redraw();
    });
    intersection.observe(host);
    cleanup.push(() => intersection.disconnect());
  };

  const data = host.dataset;
  data.testid = 'atlas-globe';
  data.engine = 'native-webgl2';
  data.frameCount = '0';
  data.drawCalls = '0';
  data.mapDetail = 'base';
  data.hoveredCountry = '';
  canvas.setAttribute('aria-label', copy.canvasLabel);
  canvas.tabIndex = -1;
  Object.assign(canvas.style, {
    display: 'block',
    width: '100%',
    height: '100%',
    touchAction: 'none',
  });
  host.append(canvas);
  report('loading');
  try {
    gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: 'low-power',
    });
    if (!gl) throw new Error();
    void loadTexture();
    createGraphics();
    installEvents();
    resize();
  } catch {
    abort.abort();
    releaseGraphics();
    report('error', copy.errors.webgl);
  }

  return {
    home(): void {
      interact();
      moved = false;
      moveTo(
        {
          longitude: HOME_LONGITUDE,
          latitude: HOME_LATITUDE,
          range: homeRange(cssWidth / cssHeight),
          tilt: 0,
        },
        850,
        0,
      );
    },
    goTo(
      longitude: number,
      latitude: number,
      range?: number,
      span?: number,
    ): void {
      if (
        !Number.isFinite(longitude) ||
        !Number.isFinite(latitude) ||
        (range !== undefined && !Number.isFinite(range)) ||
        (span !== undefined && !Number.isFinite(span))
      )
        return;
      interact();
      const targetLon = wrapLongitude(longitude);
      const targetLat = clamp(latitude, -85, 85);
      const targetRange =
        range !== undefined
          ? clamp(range, MIN_RANGE, MAX_RANGE)
          : countryRange(span ?? 16, cssWidth / cssHeight);
      const dist = angularDistance(
        orbit.longitude,
        orbit.latitude,
        targetLon,
        targetLat,
      );
      const arcLift = Math.min(1.5, dist * 0.6);
      const duration = Math.round(700 + Math.min(dist, Math.PI) * 180);
      moveTo(
        {
          longitude: targetLon,
          latitude: targetLat,
          range: targetRange,
          tilt: 0,
        },
        duration,
        arcLift,
      );
    },
    zoomIn(): void {
      interact();
      orbit.range = clamp(orbit.range * 0.78, MIN_RANGE, MAX_RANGE);
      changed();
    },
    zoomOut(): void {
      interact();
      orbit.range = clamp(orbit.range * 1.28, MIN_RANGE, MAX_RANGE);
      changed();
    },
    rotate(direction: number): void {
      interact();
      const step = clamp(orbit.range * 4.5, 0.8, 12);
      if (Math.abs(direction) === 2)
        orbit.latitude = clamp(
          orbit.latitude - Math.sign(direction) * step,
          -85,
          85,
        );
      else orbit.longitude += Math.sign(direction) * step;
      changed();
    },
    tilt(): void {
      interact();
      orbit.tilt = orbit.tilt > 0.01 ? 0 : MAX_TILT;
      changed();
    },
    setAutoRotate(value: boolean): void {
      autoRotate = value;
      lastFrame = 0;
      if (value) {
        redraw();
      } else if (!dirty && !anim && !coasting()) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    },
    setBordersVisible(value: boolean): void {
      bordersVisible = value;
      if (gpu && !lost) gl!.uniform1i(gpu.bordersUniform, Number(value));
      redraw();
    },
    setDemoVisible(value: boolean): void {
      demoVisible = value;
      if (!value) setHover(null);
      if (gpu && !lost) gl!.uniform1i(gpu.demoUniform, Number(value));
      redraw();
    },
    setHoveredCountry(code: string | null): void {
      if (code !== null && !demoVisible) return;
      setHover(code);
    },
    setReducedMotion(value: boolean): void {
      reducedMotion = value;
      if (value) {
        intro = false;
        vx = 0;
        vy = 0;
        if (anim) moveTo(anim.target);
      }
      lastFrame = 0;
      redraw();
    },
    destroy(): void {
      if (dead) return;
      dead = true;
      abort.abort();
      cancelAnimationFrame(raf);
      for (const fn of cleanup.splice(0)) fn();
      pointers.clear();
      releaseGraphics();
      activeMap = null;
      pendingMap = null;
      pickMask = null;
      pickW = 0;
      pickH = 0;
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
    },
  };
}
