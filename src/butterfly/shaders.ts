import { FAN } from "./pattern.ts";

const LIGHT = `
uniform vec3 eye;
uniform vec3 key;
uniform vec3 keyColor;
uniform vec3 sky;
uniform vec3 floorColor;
uniform mat4 lamp;
uniform highp sampler2DShadow dark;

float lit(vec3 world, float spread) {
  vec4 l = lamp * vec4(world, 1.0);
  vec3 q = l.xyz * 0.5 + 0.5;
  float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2832;
  float sum = 0.0;
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 2.39996 + turn;
    vec2 o = vec2(cos(a), sin(a)) * sqrt((float(i) + 0.5) / 12.0) * spread;
    sum += texture(dark, vec3(q.xy + o, q.z - 0.0035));
  }
  return sum / 12.0;
}
vec3 around(vec3 n) { return mix(floorColor * 0.62, sky, smoothstep(-0.75, 0.9, n.z)); }
vec3 film(vec3 c) { return clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0); }
vec3 show(vec3 c) { return pow(film(c * 0.86), vec3(1.0 / 2.2)); }`;

const PLACE = `
uniform mat4 view;
uniform mat3 turn;
uniform vec3 place;`;

const FLEX = `
uniform float side;
uniform vec3 hinge;
uniform vec4 wing;
uniform vec2 give;
vec3 flex(vec2 p) {
  float c = cos(wing.y), z = sin(wing.y);
  p = vec2(c * p.x - z * p.y, z * p.x + c * p.y);
  float aft = max(0.0, 0.25 - p.y);
  float a = wing.x + wing.z * p.x * p.x * 0.34 + wing.w * aft * (0.4 + p.x);
  float lift = give.x * p.x * (1.0 - 0.75 * p.x) + give.y * sin(p.x * 5.0 + p.y * 3.0) * p.x;
  return vec3(p.x * cos(a) - lift * sin(a), p.y, p.x * sin(a) + lift * cos(a));
}`;

export const WING_VERTEX = `
layout(location = 0) in vec3 point;
uniform vec4 box;
out vec3 world;
out vec3 tx;
out vec3 ty;
out vec2 uv;
out float root;
${PLACE}${FAN}${FLEX}
void main() {
  float s, k;
  vec2 p = fan(point.x, point.y * 1.075, s, k);
  uv = (p - box.xy) / box.zw;
  root = length(p);
  vec3 a = flex(p);
  vec3 dx = (flex(p + vec2(0.01, 0.0)) - a) * 100.0;
  vec3 dy = (flex(p + vec2(0.0, 0.01)) - a) * 100.0;
  vec3 mirror = vec3(side, 1.0, 1.0);
  world = place + turn * ((hinge + a) * mirror);
  tx = turn * (dx * mirror);
  ty = turn * (dy * mirror);
  gl_Position = view * vec4(world, 1.0);
}`;

export const WING_FRAGMENT = `
in vec3 world;
in vec3 tx;
in vec3 ty;
in vec2 uv;
in float root;
out vec4 result;
uniform sampler2D skin;
uniform sampler2D relief;
uniform sampler2D nearSkin;
uniform sampler2D nearRelief;
uniform vec4 inset;
uniform float closer;
uniform float side;
uniform vec4 shineInk;
uniform vec4 underside;
uniform float hush;
${LIGHT}

vec3 bump(vec3 x, vec3 y) { return clamp(1.0 - x * x - y, 0.0, 1.0); }
vec3 spectrum(float nm) {
  float x = clamp((nm - 400.0) / 300.0, 0.0, 1.0);
  vec3 a = bump(vec3(3.54585104, 2.93225262, 2.41593945) * (x - vec3(0.69549072, 0.49228336, 0.27699880)), vec3(0.02312639, 0.15225084, 0.52607955));
  vec3 b = bump(vec3(3.90307140, 3.21182957, 3.96587128) * (x - vec3(0.11748627, 0.86755042, 0.66077860)), vec3(0.84897130, 0.88445281, 0.73949448));
  return a + b * vec3(0.55, 1.0, 1.0);
}

void main() {
  vec2 q = (uv - inset.xy) / inset.zw;
  vec2 rim2 = smoothstep(vec2(0.0), vec2(0.08), q) * smoothstep(vec2(0.0), vec2(0.08), 1.0 - q);
  float fine = closer * rim2.x * rim2.y;
  vec4 ink = mix(texture(skin, uv), texture(nearSkin, q), fine);
  vec4 deep = mix(texture(relief, uv), texture(nearRelief, q), fine);
  if (ink.a < 0.012) discard;
  vec3 pigment = pow(ink.rgb, vec3(2.2));
  vec3 X = normalize(tx), Y = normalize(ty);
  vec3 flat_ = normalize(cross(X, Y)) * side;
  vec3 V = normalize(eye - world);
  float face = dot(flat_, V) >= 0.0 ? 1.0 : -1.0;
  vec3 n = normalize(flat_ - deep.x * X - deep.y * Y) * face;

  if (face < 0.0) {
    float gray = dot(pigment, vec3(0.3, 0.59, 0.11));
    pigment = mix(pigment, underside.rgb * (0.35 + 1.5 * gray), underside.a);
  }

  float near = smoothstep(0.02, 0.3, root);
  float shadow = lit(world, 0.011);
  float facing = dot(n, key);
  float front = max(0.0, facing * 0.85 + 0.15);
  float through = max(0.0, -dot(flat_ * face, key));
  vec3 ambient = around(n) * mix(0.42, 1.0, near);
  vec3 color = pigment * (keyColor * front * shadow + ambient);
  color += pigment * mix(pigment, vec3(1.0), 0.15) * keyColor * through * 0.55 * mix(0.35, 1.0, shadow);

  float power = deep.a * (face > 0.0 ? 1.0 : 0.16);
  vec3 glow = vec3(0.0);
  if (power > 0.002) {
    float nm = deep.z * 1000.0;
    vec3 lamps[4] = vec3[4](key, normalize(vec3(-0.75, -0.1, 0.72)), normalize(vec3(0.72, 0.45, 0.66)), normalize(vec3(0.0, -0.35, 0.95)));
    float amount[4] = float[4](1.5 * mix(0.3, 1.0, shadow), 0.8, 0.8, 0.7);
    for (int i = 0; i < 4; i++) {
      vec3 H = normalize(lamps[i] + V);
      float c = clamp(dot(V, H), 0.0, 1.0);
      float tilt = max(0.0, dot(n, H));
      float lobe = 0.26 * pow(tilt, 7.0) + 1.3 * pow(tilt, 44.0);
      vec3 hue = spectrum(nm * sqrt(1.0 - (1.0 - c * c) * 0.45) * mix(0.962, 1.03, pow(tilt, 34.0)));
      hue = mix(hue, vec3(dot(hue, vec3(0.33)) * 1.2 + 0.25), shineInk.a);
      glow += hue * shineInk.rgb * lobe * amount[i];
    }
    glow *= power * mix(0.55, 1.0, near);
  }
  color = color * (1.0 - 0.45 * min(1.0, power) * step(0.0, face)) + glow;

  float rim = pow(1.0 - abs(dot(n, V)), 3.0);
  color += (pigment * 0.7 + 0.012) * sky * rim * 0.6;
  vec3 H = normalize(key + V);
  float gloss = pow(max(0.0, dot(n, H)), 26.0) * shadow;
  color += keyColor * gloss * (0.012 + 0.05 * dot(pigment, vec3(0.33)));

  float clear = 1.0 - ink.a;
  float film_ = gloss * 0.5 + pow(1.0 - abs(dot(flat_, V)), 4.0) * 0.35;
  vec3 seen = show(color);
  float a = ink.a;
  vec3 light = clear > 0.5 ? vec3(film_) * 0.55 : vec3(0.0);
  result = vec4(seen * a + light, min(1.0, a + max(light.r, light.g))) * hush;
}`;

export const SHADE_FRAGMENT = `
in vec2 uv;
out vec4 result;
uniform sampler2D skin;
uniform float weight;
void main() {
  if (textureLod(skin, uv, 3.0).a < 0.42) discard;
  result = vec4(weight);
}`;

const LUMP = `
uniform vec3 middle;
uniform vec3 radii;
uniform vec4 bend;
uniform float rings;
vec3 lump(vec2 q) {
  float v = q.y * 3.14159265, a = q.x * 6.2831853;
  float along = cos(v);
  float r = sin(v);
  if (bend.x > 0.0) r = pow(max(r, 0.0), 0.62) * mix(1.0, 0.62, smoothstep(0.35, 1.0, q.y)) * (1.0 + 0.045 * sin(q.y * rings * 6.2831853));
  vec3 p = vec3(cos(a) * r, along, sin(a) * r) * radii;
  float back = max(0.0, 0.5 - along * 0.5);
  p.z -= bend.y * back * back;
  p.x += bend.z * back * back;
  return middle + p;
}`;

export const BODY_VERTEX = `
layout(location = 0) in vec3 point;
out vec3 world;
out vec3 normal;
out vec2 at;
${PLACE}${LUMP}
void main() {
  at = point.xy;
  vec2 q = vec2(point.x, clamp(point.y, 0.004, 0.996));
  vec3 p = lump(q);
  vec3 n = cross(lump(q + vec2(0.0, 0.004)) - p, lump(q + vec2(0.004, 0.0)) - p);
  world = place + turn * p;
  normal = turn * n;
  gl_Position = view * vec4(world, 1.0);
}`;

export const BODY_FRAGMENT = `
in vec3 world;
in vec3 normal;
in vec2 at;
out vec4 result;
uniform vec3 coat;
uniform vec3 stripe;
uniform float wet;
uniform float rings;
uniform float hush;
${LIGHT}
void main() {
  vec3 n = normalize(normal);
  vec3 V = normalize(eye - world);
  if (dot(n, V) < 0.0) n = -n;
  float shadow = lit(world, 0.008);
  float ring = rings > 0.0 ? smoothstep(0.55, 0.95, sin(at.y * rings * 6.2831853)) : 0.0;
  vec3 c = mix(coat, stripe, ring * 0.7);
  vec3 color = c * (keyColor * max(0.0, dot(n, key)) * shadow + around(n));
  vec3 H = normalize(key + V);
  color += keyColor * pow(max(0.0, dot(n, H)), mix(12.0, 190.0, wet)) * mix(0.0, 1.6, wet) * shadow;
  color += sky * pow(1.0 - max(0.0, dot(n, V)), 3.0) * mix(0.06, 0.5, wet);
  result = vec4(show(color), 1.0) * hush;
}`;

export const FUR_VERTEX = `
layout(location = 0) in vec3 point;
out vec3 world;
out vec3 thread;
out float high;
out float luck;
out float thin;
${PLACE}${LUMP}
uniform vec3 eye;
uniform vec4 fur;
uniform float pixel;
uniform float salt;
float hash(float n) { return fract(sin(n * 12.9898 + salt) * 43758.5453); }
void main() {
  float id = float(gl_InstanceID);
  float a = hash(id), b = hash(id + 0.31), c = hash(id + 0.67), d = hash(id + 0.93);
  vec2 q = vec2(a, clamp(acos(1.0 - 2.0 * mix(fur.z, fur.w, b)) / 3.14159265, 0.01, 0.99));
  vec3 p = lump(q);
  vec3 n = normalize(cross(lump(q + vec2(0.0, 0.004)) - p, lump(q + vec2(0.004, 0.0)) - p));
  if (dot(n, p - middle) < 0.0) n = -n;
  vec3 dir = normalize(n * (0.62 + 0.5 * c) + vec3((d - 0.5) * 0.7, -fur.y, (c - 0.35) * 0.45));
  float length_ = fur.x * (0.55 + 0.75 * d * c + 0.25 * b);
  float h = point.y;
  vec3 back = vec3(0.0, -1.0, -0.15);
  p += dir * length_ * h + back * length_ * h * h * 0.42 * fur.y;
  world = place + turn * p;
  thread = normalize(turn * (dir + back * 0.84 * fur.y * h));
  high = h;
  luck = hash(id + 0.17);
  vec3 across = normalize(cross(thread, eye - world));
  float wide = 0.0021 * (1.0 - 0.85 * h);
  float dot_ = pixel * length(eye - world);
  thin = min(1.0, wide / dot_);
  world += across * (point.x - 0.5) * max(wide, dot_);
  gl_Position = view * vec4(world, 1.0);
}`;

export const FUR_FRAGMENT = `
in vec3 world;
in vec3 thread;
in float high;
in float luck;
in float thin;
out vec4 result;
uniform vec3 coat;
uniform vec3 tips;
uniform float hush;
${LIGHT}
void main() {
  vec3 T = normalize(thread), V = normalize(eye - world), H = normalize(key + V);
  float shadow = lit(world + T * 0.004, 0.01);
  vec3 c = mix(coat, tips, smoothstep(0.15, 1.0, high * 0.75 + luck * 0.5)) * (0.7 + 0.6 * luck);
  float d = sqrt(max(0.0, 1.0 - pow(dot(T, key), 2.0)));
  float g = pow(sqrt(max(0.0, 1.0 - pow(dot(T, H), 2.0))), 60.0);
  float deep = mix(0.22, 1.0, high);
  vec3 color = c * (keyColor * d * 0.8 * shadow + around(vec3(0.0, 0.0, 0.6))) * deep + (c * 0.5 + 0.06) * keyColor * g * 0.55 * shadow * deep;
  float a = thin * (1.0 - smoothstep(0.75, 1.0, high) * 0.75);
  result = vec4(show(color) * a, a) * hush;
}`;

/** Antennae and legs: a ribbon that always faces the eye and is shaded as if it were round. */
export const TUBE_VERTEX = `
layout(location = 0) in vec3 point;
uniform mat4 view;
uniform vec3 path[4];
uniform vec4 girth;
uniform float corner;
uniform vec3 eye;
uniform float pixel;
out vec3 world;
out vec3 away;
out vec3 thread;
out vec2 at;
out float thin;
vec3 walk(float v) {
  if (corner > 0.5) {
    float k = v * 3.0;
    vec3 a = mix(path[0], path[1], clamp(k, 0.0, 1.0));
    if (k > 1.0) a = mix(path[1], path[2], k - 1.0);
    if (k > 2.0) a = mix(path[2], path[3], k - 2.0);
    return a;
  }
  float w = 1.0 - v;
  return path[0] * w * w * w + path[1] * 3.0 * w * w * v + path[2] * 3.0 * w * v * v + path[3] * v * v * v;
}
void main() {
  float v = point.y;
  world = walk(v);
  thread = normalize(walk(min(1.0, v + 0.01)) - walk(max(0.0, v - 0.01)));
  float r = corner > 0.5 ? mix(girth.x, girth.y, smoothstep(0.0, 0.8, v)) : girth.x + girth.y * smoothstep(0.84, 0.95, v) * sqrt(max(0.0, 1.0 - pow(max(0.0, (v - 0.955) / 0.045), 2.0)));
  away = normalize(cross(thread, eye - world));
  float dot_ = pixel * length(eye - world) * 0.75;
  thin = min(1.0, r / dot_);
  at = vec2(point.x * 2.0 - 1.0, v);
  world += away * at.x * max(r, dot_);
  gl_Position = view * vec4(world, 1.0);
}`;

export const TUBE_FRAGMENT = `
in vec3 world;
in vec3 away;
in vec3 thread;
in vec2 at;
in float thin;
out vec4 result;
uniform vec3 coat;
uniform vec3 stripe;
uniform vec4 girth;
uniform float hush;
${LIGHT}
void main() {
  vec3 V = normalize(eye - world);
  vec3 up = normalize(cross(normalize(away), normalize(thread)));
  if (dot(up, V) < 0.0) up = -up;
  vec3 n = normalize(normalize(away) * at.x + up * sqrt(max(0.02, 1.0 - at.x * at.x)));
  float shadow = lit(world, 0.006);
  vec3 c = mix(coat, stripe, smoothstep(0.3, 0.8, sin(at.y * girth.z)) * girth.w);
  vec3 color = c * (keyColor * max(0.0, dot(n, key)) * shadow + around(n));
  color += keyColor * pow(max(0.0, dot(n, normalize(key + V))), 60.0) * 0.35 * shadow;
  float a = thin * (1.0 - smoothstep(0.82, 1.0, abs(at.x)));
  result = vec4(show(color) * a, a) * hush;
}`;

export const PLAIN_FRAGMENT = `
out vec4 result;
uniform float weight;
void main() { result = vec4(weight); }`;

export const GROUND_VERTEX = `
layout(location = 0) in vec3 point;
uniform mat4 view;
uniform vec4 field;
out vec2 uv;
void main() {
  uv = point.xy;
  gl_Position = view * vec4(field.xy + (point.xy * 2.0 - 1.0) * field.zw, 0.0, 1.0);
}`;

export const GROUND_FRAGMENT = `
in vec2 uv;
out vec4 result;
uniform sampler2D shade;
uniform vec4 ink;
uniform float hush;
void main() {
  vec2 e = 1.0 / vec2(textureSize(shade, 0));
  float a = 0.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) a += textureLod(shade, uv + vec2(x, y) * e * 3.0, 2.0).r * (3.0 - abs(float(x))) * (3.0 - abs(float(y)));
  a = clamp(a / 81.0, 0.0, 1.0);
  vec2 edge = smoothstep(0.0, 0.08, uv) * smoothstep(0.0, 0.08, 1.0 - uv);
  a *= ink.a * edge.x * edge.y * hush;
  result = vec4(ink.rgb * a, a);
}`;

export const BACKDROP_FRAGMENT = `
in vec2 uv;
out vec4 result;
uniform vec3 wall[2];
uniform vec4 pool;
uniform float ratio;
float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.31); }
void main() {
  vec2 q = (uv - pool.xy) * vec2(ratio, 1.0);
  float far = length(q * vec2(0.85, 1.0)) / pool.z;
  vec3 c = mix(wall[0], wall[1], smoothstep(0.0, 1.0, far));
  result = vec4(c + (hash(gl_FragCoord.xy) - 0.5) * 0.012, 1.0);
}`;
