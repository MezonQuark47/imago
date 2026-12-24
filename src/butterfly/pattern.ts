/** Rays of the wing fan. Shared by the painter, the wing itself and its shadow, so that they can never disagree. */
export const FAN = `
uniform sampler2D ray;
uniform vec4 tail;
vec2 fan(float u, float t, out float s, out float k) {
  float x = clamp(u, 0.0, 1.0) * 256.0;
  int i = int(min(floor(x), 255.0));
  float f = x - float(i);
  vec4 a = mix(texelFetch(ray, ivec2(i, 0), 0), texelFetch(ray, ivec2(i + 1, 0), 0), f);
  vec4 b = mix(texelFetch(ray, ivec2(i, 1), 0), texelFetch(ray, ivec2(i + 1, 1), 0), f);
  vec2 d = a.xy - vec2(0.0, b.x);
  vec2 p = vec2(0.0, b.x) + d * t + vec2(-d.y, d.x) * b.y * t * (1.0 - t);
  float past = max(0.0, dot(p, tail.xy) - tail.z);
  s = a.z;
  k = a.w;
  return p + vec2(tail.y, -tail.x) * tail.w * past * past;
}`;

export const PAINT_VERTEX = `
layout(location = 0) in vec3 point;
uniform vec4 box;
out vec2 plane;
out vec3 at;
${FAN}
void main() {
  float s, k;
  float t = point.y * 1.08;
  plane = fan(point.x, t, s, k);
  at = vec3(s, t, t * k);
  gl_Position = vec4((plane - box.xy) / box.zw * 2.0 - 1.0, 0.0, 1.0);
}`;

/** Paints a wing scale by scale: every scale has one color, taken at its own center, as on a real wing. */
export const PAINT_FRAGMENT = `
in vec2 plane;
in vec3 at;
layout(location = 0) out vec4 result;

uniform float relief;
uniform vec4 box;
uniform vec2 size;
uniform float seed;
uniform vec2 along;
uniform float rows;

uniform float cells[9];
uniform float cellCount;
uniform vec4 lines[11];
uniform float lineCount;
uniform vec4 closing;

uniform vec3 ground[3];
uniform vec4 groundAt;
uniform vec4 veil;
uniform vec4 bandA[3];
uniform vec4 bandB[3];
uniform vec4 bandC[3];
uniform vec4 barA[3];
uniform vec4 barB[3];
uniform vec4 eyeA[4];
uniform vec4 eyeB[4];
uniform vec4 eyeC[4];
uniform vec4 spotA[3];
uniform vec4 spotB[3];
uniform vec4 border;
uniform vec4 borderB;
uniform vec4 shine;
uniform vec4 vein;
uniform vec4 fringe[2];
uniform float glass;

float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1137) + seed * 0.071); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.31); }
float noise(vec2 p) {
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y) * 2.0 - 1.0;
}
float cloud(vec2 p) { return noise(p) * 0.55 + noise(p * 2.13 + 7.7) * 0.3 + noise(p * 4.4 + 3.1) * 0.15; }

struct Spot { vec3 color; float shine; float wave; float open; };

float lineAway(int i, float s, float r, float steep) {
  vec4 l = lines[i];
  float path = mix(l.x, l.y, smoothstep(l.z - 0.05, l.z + 0.3, r));
  return abs(s - path) / steep + (l.w > 0.0 ? 0.03 * (1.0 - smoothstep(l.w, l.w + 0.035, r)) : 0.0) + (r < l.w ? 9.0 : 0.0);
}

float crossAway(float s, float r) {
  if (s < closing.x || s > closing.y) return 9.0;
  float x = (s - closing.x) / (closing.y - closing.x);
  return abs(r - closing.z + closing.w * sin(x * 3.1416)) * 0.8;
}

Spot paint(vec2 p, vec3 c, float steepS, float steepT, float luck) {
  float s = c.x, r = c.z, bare = c.z;
  float d = (1.0 - c.y) / steepT;
  float rough = cloud(p * 7.0 + seed);
  float fine = noise(p * 46.0) * 0.3 + (luck - 0.5) * 0.8;
  r += 0.014 * rough + 0.004 * fine;

  int cell = -1;
  int count = int(cellCount);
  float x = s < cells[0] ? 1.0 - clamp((cells[0] - s) / 0.07, 0.0, 1.0) : 0.0, w = 0.1;
  for (int i = 0; i < count - 1; i++) {
    if (s >= cells[i] && s < cells[i + 1]) {
      cell = i;
      x = 2.0 * (s - cells[i]) / (cells[i + 1] - cells[i]) - 1.0;
      w = (cells[i + 1] - cells[i]) / steepS;
    }
  }
  float own = hash(vec2(float(cell) + 3.0, 5.0)) * 2.0 - 1.0;

  float g = 2.0 * smoothstep(groundAt.x - groundAt.y, groundAt.x + groundAt.y, r + 0.05 * rough);
  float part = g < 1.0 ? g : g - 1.0;
  part = mix(part, step(luck, part), groundAt.z);
  vec3 color = g < 1.0 ? mix(ground[0], ground[1], part) : mix(ground[1], ground[2], part);
  float shiny = shine.w;
  float open = glass;

  for (int i = 0; i < 3; i++) {
    vec4 a = barA[i], b = barB[i];
    if (b.w <= 0.0) continue;
    float edge = min(min(r - a.x, a.y - r) * 0.9, min(s - a.z, a.w - s) / steepS) + 0.012 * rough + 0.004 * fine;
    if (edge > 0.0) { color = b.rgb; shiny = 0.03; open = 0.0; }
  }

  for (int i = 0; i < 3; i++) {
    vec4 a = bandA[i], b = bandB[i], e = bandC[i];
    if (a.y <= 0.0) continue;
    float middle = a.x + a.z * own + a.w * (x * x - 0.33) + e.w * (s - 0.55);
    float taper = smoothstep(e.x - 0.04, e.x + 0.04, s) * (1.0 - smoothstep(e.y - 0.04, e.y + 0.04, s));
    float inside = a.y * taper - abs(r - middle);
    float soft = e.z * 0.09;
    if (taper > 0.02 && inside + soft * (luck - 0.5) * taper > 0.0) { color = b.rgb; shiny = b.w; open = 0.0; }
  }

  color = mix(color, veil.rgb, veil.a * step(luck, 1.15 * (1.0 - smoothstep(0.0, groundAt.w, r + 0.06 * rough))));

  float costal = cell < 0 && s < cells[0] ? mix(0.3, 1.0, smoothstep(cells[0] - 0.12, cells[0], s)) : 1.0;
  float inner = 1.0 - smoothstep(cells[count - 1] - 0.02, cells[count - 1] + 0.05, s);
  float reach = border.w * costal * inner * (1.0 + borderB.y * (1.0 - smoothstep(cells[0], cells[0] + 0.2, s)));
  reach *= 1.0 + borderB.x * (0.5 - x * x) + 0.16 * own;
  if (d + 0.005 * fine + 0.012 * rough * borderB.w < reach) { color = border.rgb; shiny = borderB.z; open = 0.0; }

  for (int i = 0; i < 3; i++) {
    vec4 a = spotA[i], b = spotB[i];
    if (a.y <= 0.0 || cell < 0) continue;
    float size = a.y * (1.0 + 0.22 * hash(vec2(float(cell), float(i) + 9.0))) * min(1.0, w / 0.12);
    vec2 q = vec2(x * w * 0.5, (r - a.x) * 0.95);
    float e = length(q / vec2(size, size * abs(a.z)));
    if (a.w > 0.0) e = max(e, 2.0 - length((q + vec2(0.0, size * abs(a.z) * a.w)) / vec2(size, size * abs(a.z))) - 0.16);
    if (e + 0.16 * fine < 1.0) { color = b.rgb; shiny = b.w; open = 0.0; }
  }

  float line = crossAway(s, bare);
  int all = int(lineCount);
  for (int i = 0; i < all; i++) line = min(line, lineAway(i, s, bare, steepS));
  float lead = d * (s < cells[0] ? 1.0 : 9.0);
  line = min(line, lead * 0.8);
  float thick = 0.0034 * (1.35 - 0.6 * bare);
  float dye = 1.0 - smoothstep(thick * 0.5, thick * 1.3 + vein.a, line - vein.a * luck);
  color = mix(color, vein.rgb, dye * 0.92);
  open *= 1.0 - dye;
  shiny *= 1.0 - 0.75 * dye;

  for (int i = 0; i < 4; i++) {
    vec4 a = eyeA[i], b = eyeB[i], iris = eyeC[i];
    if (a.z <= 0.0) continue;
    vec2 out1 = normalize(a.xy);
    vec2 q = p - a.xy;
    q = vec2(dot(q, out1) / a.w, dot(q, vec2(-out1.y, out1.x))) / a.z;
    float e = length(q) + 0.035 * fine + 0.03 * rough;
    if (e > 1.12) continue;
    open = 0.0;
    if (e > 1.0) { color = mix(color, vec3(0.012, 0.009, 0.008), 0.8); shiny = 0.0; }
    else if (e > 0.76 - 0.1 * q.x) { color = b.rgb; shiny = 0.0; }
    else {
      color = vec3(0.01, 0.009, 0.012);
      shiny = 0.0;
      float moon = smoothstep(0.2, 0.34, length(q - vec2(0.12, 0.0))) * (1.0 - smoothstep(0.44, 0.66, length(q + vec2(0.04, 0.0)))) * (1.0 - 0.75 * smoothstep(-0.1, 0.5, q.x));
      if (luck < moon * 1.15) { color = iris.rgb; shiny = iris.w; }
      if (length(q - vec2(0.02, 0.06)) < b.w) { color = vec3(0.86, 0.88, 0.9); shiny = 0.3; }
    }
  }

  if (c.y > 1.0) {
    float light = cell < 0 ? 0.0 : 0.85 * (1.0 - smoothstep(0.16, 0.52, abs(x)));
    color = luck < light ? fringe[0].rgb : fringe[1].rgb;
    shiny = 0.0;
    open = 0.0;
  }
  float nm = mix(shine.x, shine.y, smoothstep(0.15, 0.95, r + 0.1 * rough)) * (1.0 + 0.012 * own);
  return Spot(color, shiny * shine.z, nm, open);
}

float height(vec2 p, vec3 c, float steepS) {
  float s = c.x, r = c.z, h = 0.0;
  int all = int(lineCount);
  for (int i = 0; i < all; i++) {
    float away = lineAway(i, s, r, steepS) / 0.0075;
    h += exp(-away * away) * 0.0042 * (1.3 - 0.7 * r);
  }
  float away = crossAway(s, r) / 0.007;
  h += exp(-away * away) * 0.003;
  int count = int(cellCount);
  for (int i = 0; i < count - 1; i++) {
    if (s < cells[i] || s >= cells[i + 1]) continue;
    float x = 2.0 * (s - cells[i]) / (cells[i + 1] - cells[i]) - 1.0;
    float w = (cells[i + 1] - cells[i]) / steepS;
    float fold = (hash(vec2(float(i), 2.0)) - 0.35) * 1.1;
    h += fold * w * 0.16 * (1.0 - x * x) * smoothstep(0.35, 0.72, r);
  }
  return h + 0.006 * cloud(p * 4.0 + 11.0) + 0.0009 * noise(p * 28.0);
}

struct Scale { vec2 id; vec2 middle; vec2 at; float under; };

// The scale that lies on top here. Rows overlap like tiles on a roof, with the tips towards the edge of the wing.
Scale scaleAt(vec2 q) {
  float under = 1.0;
  Scale one = Scale(floor(q), q, vec2(0.0, 1.0), 1.0);
  for (int k = 1; k >= 0; k--) {
    float j = floor(q.y) - float(k);
    float shift = 0.5 * mod(j, 2.0) + 0.3 * hash(vec2(j, 1.0));
    float i = floor(q.x - shift);
    float luck = hash(vec2(i, j));
    float dx = q.x - shift - i - 0.5;
    float dy = q.y - j;
    float tip = 1.62 + 0.3 * (luck - 0.5) - 1.1 * dx * dx - 0.07 * abs(fract(dx * 3.0 + 0.5) - 0.5);
    if (dy < tip) return Scale(vec2(i, j), vec2(i + 0.5 + shift, j + 0.75), vec2(dx, dy / tip), under);
    under = smoothstep(0.0, 0.3, dy - tip);
  }
  return one;
}

void main() {
  vec2 unit = box.zw / size;
  vec3 ax = dFdx(at) / unit.x, ay = dFdy(at) / unit.y;
  float steepS = max(1e-4, length(vec2(ax.x, ay.x)));
  float steepT = max(1e-4, length(vec2(ax.y, ay.y)));
  vec2 across = vec2(-along.y, along.x);

  vec2 q = vec2(dot(plane, across) * 1.22, dot(plane, along)) * rows;
  q += 0.45 * vec2(noise(plane * 17.0), noise(plane * 13.0 + 5.0));
  Scale one = scaleAt(q);
  float luck = hash(one.id + 0.5);
  float turn = hash(one.id + 17.0);
  // Below a few pixels a scale has no shape of its own, only a color.
  float close = smoothstep(7.0, 16.0, 1.0 / (unit.x * rows));

  vec2 away = (one.middle - q) / rows;
  away = across * away.x / 1.22 + along * away.y;
  Spot look = paint(plane + away, at + ax * away.x + ay * away.y, steepS, steepT, luck);

  if (relief > 0.5) {
    float e = unit.x * 1.5;
    float h = height(plane, at, steepS);
    vec2 slope = vec2(height(plane + vec2(e, 0), at + ax * e, steepS) - h, height(plane + vec2(0, e), at + ay * e, steepS) - h) / e;
    slope *= smoothstep(0.0, 0.12, at.y);
    slope += (vec2(luck, turn) - 0.5) * 0.12;
    slope += close * (across * -0.75 * one.at.x + along * (0.16 - 0.5 * smoothstep(0.7, 1.0, one.at.y)));
    float ridges = 1.0 + close * 0.22 * sin(one.at.x * 74.0);
    result = vec4(slope, look.wave / 1000.0, look.shine * (0.8 + 0.4 * turn) * ridges * mix(1.0, 0.35 + 0.65 * one.under, close));
    return;
  }

  float dx = one.at.x;
  float shade = mix(0.8, 1.1, smoothstep(0.2, 0.93, one.at.y)) * (1.0 - 1.8 * dx * dx * dx * dx);
  shade *= mix(mix(0.7, 0.42, close), 1.0, one.under);
  shade *= 1.0 + close * (0.09 * sin(dx * 74.0) + 0.2 * smoothstep(0.86, 1.0, one.at.y));
  vec3 color = look.color * shade * (0.86 + 0.28 * hash(one.id + 7.0));

  float end = 1.0 + (0.0065 + 0.0045 * hash(one.id + 21.0)) * steepT;
  float cover = 1.0 - smoothstep(-0.7, 0.7, (at.y - end) / (steepT * unit.x));
  cover *= smoothstep(-0.001, 0.0, at.x) * (1.0 - look.open * 0.93);
  result = vec4(pow(max(color, 0.0), vec3(1.0 / 2.2)), cover);
}`;
