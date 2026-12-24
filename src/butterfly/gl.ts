export type GL = WebGL2RenderingContext;

export interface Program {
  use(): void;
  set(values: Record<string, number | number[] | Float32Array | Texture>): void;
}

export interface Texture {
  id: WebGLTexture;
  width: number;
  height: number;
}

export interface Target extends Texture {
  buffer: WebGLFramebuffer;
}

export interface Mesh {
  draw(copies?: number): void;
}

export function program(gl: GL, vertex: string, fragment: string): Program {
  const id = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, `#version 300 es\nprecision highp float;\nprecision highp sampler2D;\n${source}`);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "shader");
    gl.attachShader(id, shader);
  }
  gl.linkProgram(id);
  if (!gl.getProgramParameter(id, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(id) ?? "program");

  const places = new Map<string, { at: WebGLUniformLocation; type: number; unit: number }>();
  let units = 0;
  for (let i = 0; i < gl.getProgramParameter(id, gl.ACTIVE_UNIFORMS); i++) {
    const { name, type } = gl.getActiveUniform(id, i)!;
    places.set(name.replace("[0]", ""), { at: gl.getUniformLocation(id, name)!, type, unit: type === gl.SAMPLER_2D || type === gl.SAMPLER_2D_SHADOW ? units++ : 0 });
  }
  return {
    use: () => gl.useProgram(id),
    set(values) {
      for (const [name, value] of Object.entries(values)) {
        const place = places.get(name);
        if (!place) continue;
        const { at, type, unit } = place;
        if (typeof value === "number") type === gl.INT ? gl.uniform1i(at, value) : gl.uniform1f(at, value);
        else if ("id" in value) {
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(gl.TEXTURE_2D, value.id);
          gl.uniform1i(at, unit);
        } else if (type === gl.FLOAT_VEC2) gl.uniform2fv(at, value);
        else if (type === gl.FLOAT_VEC3) gl.uniform3fv(at, value);
        else if (type === gl.FLOAT_VEC4) gl.uniform4fv(at, value);
        else if (type === gl.FLOAT_MAT3) gl.uniformMatrix3fv(at, false, value);
        else if (type === gl.FLOAT_MAT4) gl.uniformMatrix4fv(at, false, value);
        else gl.uniform1fv(at, value);
      }
    },
  };
}

/** Depth seen from the lamp, compared in hardware. */
export function depthMap(gl: GL, size: number): Target {
  const id = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, id);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
  for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
  for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  const buffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, id, 0);
  gl.drawBuffers([gl.NONE]);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { id, width: size, height: size, buffer };
}

/** Every mesh here has one attribute of three numbers, which the vertex shaders read as they like. */
export function mesh(gl: GL, points: number[], index: number[]): Mesh {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return {
    draw(copies = 1) {
      gl.bindVertexArray(vao);
      gl.drawElementsInstanced(gl.TRIANGLES, index.length, gl.UNSIGNED_SHORT, 0, copies);
    },
  };
}

/** A sheet of points from 0 to 1 in both directions. */
export function sheet(gl: GL, columns: number, rows: number): Mesh {
  const points: number[] = [];
  const index: number[] = [];
  for (let y = 0; y <= rows; y++) for (let x = 0; x <= columns; x++) points.push(x / columns, y / rows, 0);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const a = y * (columns + 1) + x;
      index.push(a, a + 1, a + columns + 1, a + 1, a + columns + 2, a + columns + 1);
    }
  }
  return mesh(gl, points, index);
}

export function floats(gl: GL, width: number, height: number, data: Float32Array): Texture {
  const id = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, id);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, width, height, 0, gl.RGBA, gl.FLOAT, data);
  for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, side, gl.NEAREST);
  return { id, width, height };
}

export function target(gl: GL, width: number, height: number, { fine = false, mips = false, depth = false } = {}): Target {
  const id = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, id);
  const levels = mips ? Math.floor(Math.log2(Math.max(width, height))) + 1 : 1;
  gl.texStorage2D(gl.TEXTURE_2D, levels, fine ? gl.RGBA16F : gl.RGBA8, width, height);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
  const sharp = mips && gl.getExtension("EXT_texture_filter_anisotropic");
  if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  const buffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, id, 0);
  if (depth) {
    gl.bindRenderbuffer(gl.RENDERBUFFER, gl.createRenderbuffer());
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, gl.getParameter(gl.RENDERBUFFER_BINDING));
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { id, width, height, buffer };
}

export const FLAT = `
layout(location = 0) in vec3 point;
out vec2 uv;
void main() { uv = point.xy; gl_Position = vec4(point.xy * 2.0 - 1.0, 0.0, 1.0); }`;
