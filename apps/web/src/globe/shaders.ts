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

in highp vec2 vUv;
in highp vec3 vNormal;
in mediump float vFacing;

uniform sampler2D uMap;
uniform bool uBorders;
uniform bool uDemo;
uniform int uHover;

out vec4 outColor;

void main() {
  vec3 mask = texture(uMap, vUv).rgb;

  // Tierra y costa reconstruidas desde el SDF impar del canal rojo.
  float landWidth = fwidth(mask.r);
  float landAa = clamp(landWidth * 0.75, 0.003, 0.14);
  float land = smoothstep(0.5 - landAa, 0.5 + landAa, mask.r);
  float coast = 1.0 - smoothstep(landAa * 0.25, landAa * 1.35, abs(mask.r - 0.5));

  // Unión de países de ejemplo (ESP, MEX, JPN) en el canal azul.
  float demoWidth = fwidth(mask.b);
  float demoAa = clamp(demoWidth * 0.75, 0.003, 0.14);
  float demo = uDemo ? min(land, smoothstep(0.5 - demoAa, 0.5 + demoAa, mask.b)) : 0.0;
  float demoEdge = uDemo && uBorders
    ? (1.0 - smoothstep(demoAa * 0.25, demoAa * 1.35, abs(mask.b - 0.5))) * land
    : 0.0;

  // Fronteras interiores continuas a partir de una sola muestra uniforme.
  vec3 normal = normalize(vNormal);
  float texelsPerPixel = clamp(
    length(fwidth(normal)) * float(textureSize(uMap, 0).x) * 0.159155,
    0.015,
    4.0
  );
  float borderLo = mix(0.60, 0.44, smoothstep(0.30, 1.05, texelsPerPixel));
  float borderAa = clamp(fwidth(mask.g) * 0.7, 0.035, 0.16);
  float interiorBorder = smoothstep(borderLo - borderAa, borderLo + borderAa, mask.g);
  float borders = uBorders
    ? max(
        demoEdge,
        interiorBorder
          * land
          * (uDemo ? smoothstep(0.28, 0.48, abs(mask.b - 0.5)) : 1.0)
      )
    : 0.0;

  // Retícula sutil en océanos.
  float lon = atan(-normal.z, normal.x);
  float lat = asin(clamp(normal.y, -1.0, 1.0));
  float sinLon = sin(lon * 6.0);
  float sinLat = sin(lat * 6.0);
  float meridian = 1.0 - smoothstep(0.0, max(fwidth(sinLon) * 1.15, 0.001), abs(sinLon));
  float parallel = 1.0 - smoothstep(0.0, max(fwidth(sinLat) * 1.15, 0.001), abs(sinLat));
  float graticule = max(meridian * smoothstep(1.38, 1.18, abs(lat)), parallel)
    * (1.0 - land)
    * 0.16;

  // Resaltado hover para los tres países de ejemplo.
  float hovered = (
    (uHover == 1 && lon > -0.35 && lon < 0.12 && lat > 0.46 && lat < 0.78) ||
    (uHover == 2 && lon > -2.1 && lon < -1.48 && lat > 0.23 && lat < 0.58) ||
    (uHover == 3 && lon > 2.12 && lon < 2.7 && lat > 0.41 && lat < 0.82)
  ) ? 1.0 : 0.0;

  vec3 color = mix(vec3(0.845, 0.872, 0.87), vec3(0.54, 0.59, 0.58), graticule);
  color = mix(color, vec3(0.928, 0.91, 0.868), land);
  color = mix(color, mix(vec3(0.773, 0.373, 0.243), vec3(0.675, 0.285, 0.168), hovered), demo);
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
