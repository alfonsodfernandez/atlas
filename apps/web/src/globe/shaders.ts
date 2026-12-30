export const earthVertex = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;

uniform mat4 uMvp;
uniform vec3 uEye;

out highp vec2 vUv;
out highp vec3 vNormal;
out mediump float vFacing;

void main() {
  vUv = aUv;
  vNormal = aNormal;
  vFacing = max(dot(aNormal, normalize(uEye - aPosition)), 0.0);
  gl_Position = uMvp * vec4(aPosition, 1.0);
}`;

export const earthFragment = `#version 300 es
precision highp float;

in vec2 vUv;
in vec3 vNormal;
in mediump float vFacing;

uniform sampler2D uMap;
uniform sampler2D uIds;
uniform sampler2D uPalette;
uniform bool uBorders;

out vec4 outColor;

void main() {
  // Tierra y costa reconstruidas desde el SDF impar de R; frontera mipmapeada en G.
  vec2 mask = texture(uMap, vUv).rg;
  float landAa = clamp(fwidth(mask.r) * 0.75, 0.003, 0.14);
  float land = smoothstep(0.5 - landAa, 0.5 + landAa, mask.r);
  float coast = 1.0 - smoothstep(landAa * 0.25, landAa * 1.35, abs(mask.r - 0.5));

  // Lectura uniforme 2×2 sobre IDs R8 con envoltura horizontal en ±180°.
  ivec2 idSize = textureSize(uIds, 0);
  vec2 tc = vUv * vec2(idSize) - 0.5;
  ivec2 p0 = ivec2(floor(tc));
  vec2 fc = fract(tc);
  ivec4 cornerIds;
  for (int idx = 0; idx < 4; idx++)
    cornerIds[idx] = int(
      texelFetch(
        uIds,
        ivec2(
          (p0.x + (idx & 1) + idSize.x) % idSize.x,
          clamp(p0.y + (idx >> 1), 0, idSize.y - 1)
        ),
        0
      ).r * 255.0 + 0.5
    );
  vec4 fcPair = vec4(1.0 - fc, fc);
  vec4 weights = fcPair.xzxz * fcPair.yyww;
  vec4 groupSums;
  for (int idx = 0; idx < 4; idx++)
    groupSums[idx] = dot(weights, vec4(equal(cornerIds, ivec4(cornerIds[idx]))));
  float maxW = max(max(groupSums.x, groupSums.y), max(groupSums.z, groupSums.w));

  // Relleno subpíxel antialiasizado desde la LUT GPU 256×1 (pre-mezclada con tierra).
  float fillAa = clamp(fwidth(maxW) * 0.9, 0.03, 0.45);
  vec4 blendWeights = weights * smoothstep(maxW - fillAa, maxW + fillAa, groupSums);
  vec3 fillSum = vec3(0.0);
  for (int idx = 0; idx < 4; idx++)
    fillSum += texelFetch(uPalette, ivec2(cornerIds[idx], 0), 0).rgb * blendWeights[idx];
  vec3 countryRgb = fillSum / dot(blendWeights, vec4(1.0));

  // Fronteras interiores híbridas: analíticas de cerca, mipmapeadas de lejos.
  vec3 normal = normalize(vNormal);
  float texelsPerPixel = clamp(
    length(fwidth(normal)) * float(idSize.x) * 0.159155,
    0.015,
    4.0
  );
  float fineBorder = 1.0 - smoothstep(0.55, 0.72, maxW);
  float coarseBorder = smoothstep(0.36, 0.82, mask.g) * 0.72;
  float interiorBorder = mix(fineBorder, coarseBorder, smoothstep(0.65, 1.35, texelsPerPixel));
  float borders = uBorders ? interiorBorder * land : 0.0;

  // Retícula sutil en océanos.
  float lat = asin(clamp(normal.y, -1.0, 1.0));
  vec2 sinGrid = sin(vec2(atan(-normal.z, normal.x), lat) * 6.0);
  vec2 gridLine = 1.0 - smoothstep(vec2(0.0), max(fwidth(sinGrid) * 1.15, 0.001), abs(sinGrid));
  float graticule = max(gridLine.x * smoothstep(1.38, 1.18, abs(lat)), gridLine.y)
    * (1.0 - land)
    * 0.16;

  vec3 color = mix(vec3(0.845, 0.872, 0.87), vec3(0.54, 0.59, 0.58), graticule);
  color = mix(color, countryRgb, land);
  color = mix(color, vec3(0.24, 0.27, 0.25), borders * 0.46);
  color = mix(color, vec3(0.2, 0.23, 0.21), coast * 0.62);

  outColor = vec4(
    mix(
      color * (0.88 + 0.12 * sqrt(vFacing)),
      vec3(0.22, 0.25, 0.23),
      (1.0 - smoothstep(0.0, 0.12, vFacing)) * 0.2
    ),
    1.0
  );
}`;

export const routeVertex = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aTan;
layout(location = 2) in float aSide;
layout(location = 3) in float aProg;
layout(location = 4) in float aPhase;
layout(location = 5) in float aKind;
layout(location = 6) in float aEmph;

uniform mat4 uMvp;
uniform vec2 uViewport;

out float vSide;
out float vProg;
out float vPhase;
out float vKind;
out float vEmph;

void main() {
  vec4 clip = uMvp * vec4(aPos, 1.0);
  vec4 clipNext = uMvp * vec4(aPos + aTan * 0.012, 1.0);
  vec2 ndcA = clip.xy / max(abs(clip.w), 1e-4);
  vec2 ndcB = clipNext.xy / max(abs(clipNext.w), 1e-4);
  vec2 scrDir = (ndcB - ndcA) * uViewport;
  float scrLen = max(length(scrDir), 1e-4);
  scrDir /= scrLen;
  vec2 perp = vec2(-scrDir.y, scrDir.x);
  float widthPx = (aKind > 0.5 ? 2.1 : 1.7) * (aEmph > 1.1 ? 1.35 : 1.0);
  vec2 ofsNdc = perp * aSide * (widthPx * 0.5 + 0.9) * 2.0 / uViewport;
  vSide = aSide;
  vProg = aProg;
  vPhase = aPhase;
  vKind = aKind;
  vEmph = aEmph;
  gl_Position = vec4(clip.xy + ofsNdc * clip.w, clip.z, clip.w);
}`;

export const routeFragment = `#version 300 es
precision highp float;

in float vSide;
in float vProg;
in float vPhase;
in float vKind;
in float vEmph;

uniform float uTime;
uniform float uPulse;

out vec4 outColor;

void main() {
  float edge = 1.0 - smoothstep(0.45, 1.0, abs(vSide));
  float fadeEnds = smoothstep(0.0, 0.05, vProg) * smoothstep(1.0, 0.95, vProg);
  vec3 rgb;
  float alpha;
  if (vKind < 0.5) {
    float dash = 1.0 - smoothstep(0.55, 0.72, fract(vProg * 14.0));
    rgb = vec3(0.184, 0.271, 0.22);
    alpha = edge * dash * (0.78 * min(vEmph, 1.0));
  } else {
    float baseA = 0.74 * clamp(vEmph, 0.0, 1.25);
    float trail = fract(vProg - uTime * 0.34 + vPhase);
    float beam = smoothstep(0.58, 0.98, trail) * smoothstep(1.0, 0.96, trail);
    float glow = mix(0.22 * sin(vProg * 3.14159), beam, uPulse);
    rgb = mix(vec3(0.165, 0.267, 0.302), vec3(0.851, 0.408, 0.212), clamp(glow * 1.1, 0.0, 1.0));
    alpha = edge * (0.35 + 0.65 * fadeEnds) * clamp(baseA + beam * uPulse * 0.35, 0.0, 0.96);
  }
  if (vEmph < 0.5) alpha *= 0.38;
  if (alpha < 0.02) discard;
  outColor = vec4(rgb, alpha);
}`;

export const markerVertex = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in float aRad;
layout(location = 3) in float aFlag;

uniform mat4 uMvp;
uniform vec3 uEye;
uniform float uDpr;

out float vFlag;
out float vBoxPx;

void main() {
  float vis = dot(normalize(aNorm), normalize(uEye - aPos));
  if (vis < 0.04) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vFlag = aFlag;
    vBoxPx = 1.0;
    return;
  }
  float boxPx = aRad * 2.0 + 4.0;
  vFlag = aFlag;
  vBoxPx = boxPx;
  gl_Position = uMvp * vec4(aPos, 1.0);
  gl_PointSize = boxPx * uDpr;
}`;

export const markerFragment = `#version 300 es
precision highp float;

in float vFlag;
in float vBoxPx;

out vec4 outColor;

void main() {
  int bits = int(vFlag + 0.5);
  bool isCluster = (bits & 1) != 0;
  bool isBase = (bits & 2) != 0;
  bool isHot = (bits & 4) != 0;
  bool isDim = (bits & 8) != 0;

  float d = length(gl_PointCoord - 0.5) * vBoxPx;
  float outerR = vBoxPx * 0.5 - 1.2;
  float coreR = outerR - 1.8;
  float halo = 1.0 - smoothstep(outerR - 0.8, outerR + 0.8, d);
  if (halo < 0.02) discard;

  vec3 accent = (isBase || isHot) ? vec3(0.71, 0.31, 0.176) : vec3(0.11, 0.129, 0.118);
  vec3 paper = vec3(0.973, 0.961, 0.933);
  vec3 rgb = paper;
  if (isCluster) {
    float ring = 1.0 - smoothstep(coreR - 0.6, coreR + 0.6, d);
    float innerGap = 1.0 - smoothstep(coreR - 2.9, coreR - 2.0, d);
    float center = 1.0 - smoothstep(coreR - 4.5, coreR - 3.6, d);
    rgb = mix(paper, accent, ring);
    rgb = mix(rgb, paper, innerGap);
    rgb = mix(rgb, accent, center);
  } else {
    float core = 1.0 - smoothstep(coreR - 0.65, coreR + 0.65, d);
    rgb = mix(paper, accent, core);
  }
  float alpha = halo * (isDim ? 0.38 : 0.96);
  outColor = vec4(rgb, alpha);
}`;
