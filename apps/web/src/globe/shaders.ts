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
