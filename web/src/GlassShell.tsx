import { useEffect, useRef } from "react";
import { SilverSeal } from "./SilverSeal";
import "./glass-shell.css";

const vertex = `
attribute vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }
`;

const fragment = `
precision mediump float;
uniform float time;
uniform float size;
uniform float dark;
vec3 studio(vec3 ray) {
  float upper = pow(max(0.0, dot(ray, normalize(vec3(-0.45, 0.78, 0.45)))), 9.0);
  float strip = pow(max(0.0, dot(ray, normalize(vec3(0.86, -0.18, 0.31)))), 16.0);
  vec3 base = mix(vec3(0.83, 0.88, 0.93), vec3(0.22, 0.25, 0.29), dark);
  return base + upper * vec3(0.46, 0.49, 0.52) + strip * 0.62;
}
vec3 rotateMesh(vec3 p) {
  float c = cos(time), s = sin(time);
  return vec3(c*p.x + s*p.z, p.y*0.94 - (c*p.z-s*p.x)*0.34, p.y*0.34 + (c*p.z-s*p.x)*0.94);
}
// Repeated subdivisions of the octahedron projected onto a sphere.
float lattice(vec3 p, float divisions, float width) {
  vec3 q = abs(p);
  q = q / (q.x + q.y + q.z) * divisions;
  vec3 edge = abs(q - floor(q + 0.5));
  return 1.0 - smoothstep(0.0, width, min(min(edge.x, edge.y), edge.z));
}
void main() {
  vec2 p = (gl_FragCoord.xy / size - 0.5) * 2.12;
  float r2 = dot(p,p);
  if (r2 > 1.0) { gl_FragColor = vec4(0.0); return; }
  vec3 normal = vec3(p, sqrt(1.0-r2));
  vec3 incident = vec3(0.0, 0.0, -1.0);
  vec3 inside = refract(incident, normal, 1.0/1.43);
  vec3 exitPoint = normalize(normal - 2.0 * dot(normal, inside) * inside);
  vec3 transmitted = refract(inside, -exitPoint, 1.43);
  float fresnel = 0.13 + 0.87 * pow(1.0-normal.z, 4.0);
  vec3 color = mix(studio(-transmitted), studio(reflect(incident, normal)), fresnel);
  vec3 nearMesh = rotateMesh(normal);
  vec3 farMesh = rotateMesh(exitPoint);
  float pixel = 2.0 / size;
  float front = lattice(nearMesh, 4.0, max(0.079, 4.2*pixel));
  float fine = lattice(nearMesh, 8.0, max(0.05, 5.2*pixel)) * smoothstep(72.0, 180.0, size);
  float rear = lattice(farMesh, 4.0, max(0.06, 3.9*pixel));
  color = mix(color, vec3(0.21, 0.29, 0.39), front * (1.0-dark) * 0.43);
  color += vec3(0.40, 0.43, 0.47) * (front*dark*0.56 + fine*0.13 + rear*0.14);
  float edge = 1.0 - smoothstep(0.36, 0.92, normal.z);
  float rim = smoothstep(0.90, 0.98, r2) * (1.0-smoothstep(0.982, 1.0, r2));
  color = mix(color, vec3(0.43, 0.48, 0.53), edge * 0.28);
  color = mix(color, vec3(0.86, 0.92, 0.98), rim * 0.74);
  gl_FragColor = vec4(color, (1.0 - smoothstep(1.0 - 4.0*pixel, 1.0, r2)) * (0.65+0.35*edge));
}
`;

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  gl.deleteShader(shader);
  return null;
}

function prepare(gl: WebGLRenderingContext) {
  const plane = compile(gl, gl.VERTEX_SHADER, vertex);
  const surface = compile(gl, gl.FRAGMENT_SHADER, fragment);
  const program = gl.createProgram();
  const buffer = gl.createBuffer();
  if (plane && surface && program && buffer) {
    gl.attachShader(program, plane);
    gl.attachShader(program, surface);
    gl.linkProgram(program);
  }
  if (plane) gl.deleteShader(plane);
  if (surface) gl.deleteShader(surface);
  const dispose = () => {
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
  };
  if (!plane || !surface || !program || !buffer || !gl.getProgramParameter(program, gl.LINK_STATUS)) {
    dispose();
    return null;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "position");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  return {
    time: gl.getUniformLocation(program, "time"),
    size: gl.getUniformLocation(program, "size"),
    dark: gl.getUniformLocation(program, "dark"),
    dispose,
  };
}

export function GlassShell({ vault = false }: { vault?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const node = canvas.current!;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const slow = matchMedia("(prefers-reduced-data: reduce)");
    const device = navigator as Navigator & { deviceMemory?: number; connection?: EventTarget & { saveData?: boolean } };
    let stop: (() => void) | undefined;

    function start() {
      stop?.();
      stop = undefined;
      if (reduced.matches || slow.matches || device.connection?.saveData ||
        (device.deviceMemory ?? 8) <= 2 || (navigator.hardwareConcurrency || 8) <= 2) return;

      let gl: WebGLRenderingContext | null = null;
      try {
        gl = node.getContext("webgl", {
          alpha: true, antialias: false, depth: false, premultipliedAlpha: false,
          failIfMajorPerformanceCaveat: true, powerPreference: "low-power",
        });
      } catch { /* The static shell is already present. */ }
      if (!gl) return;
      const gpu = gl;
      const scene = prepare(gpu);
      if (!scene) return;
      let frame = 0, last = 0, angle = 0, side = 0;
      let visible = false;
      const draw = (now: number) => {
        frame = requestAnimationFrame(draw);
        if (now - last < 33 || !side) return;
        angle = (angle + Math.min(now - last, 45) * .00017) % (Math.PI * 2);
        last = now;
        gpu.uniform1f(scene.time, angle);
        gpu.drawArrays(gpu.TRIANGLES, 0, 3);
        if (!node.dataset.rendering) node.dataset.rendering = "webgl";
      };
      function schedule() {
        cancelAnimationFrame(frame);
        if (visible && !document.hidden && !gpu.isContextLost()) frame = requestAnimationFrame(draw);
      }
      const visibility = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; schedule(); });
      const resize = new ResizeObserver(([entry]) => {
        side = Math.min(288, Math.round(entry.contentRect.width * Math.min(devicePixelRatio, 1.45)));
        if (!side) return;
        node.width = node.height = side;
        gpu.viewport(0, 0, side, side);
        gpu.uniform1f(scene.size, side);
        gpu.uniform1f(scene.dark, Number(vault));
      });
      visibility.observe(node);
      resize.observe(node);
      document.addEventListener("visibilitychange", schedule);
      stop = () => {
        cancelAnimationFrame(frame);
        visibility.disconnect();
        resize.disconnect();
        document.removeEventListener("visibilitychange", schedule);
        delete node.dataset.rendering;
        scene.dispose();
      };
    }
    function lost(event: Event) {
      event.preventDefault();
      stop?.();
      stop = undefined;
    }
    node.addEventListener("webglcontextlost", lost);
    node.addEventListener("webglcontextrestored", start);
    reduced.addEventListener("change", start);
    slow.addEventListener("change", start);
    device.connection?.addEventListener("change", start);
    start();
    return () => {
      stop?.();
      node.removeEventListener("webglcontextlost", lost);
      node.removeEventListener("webglcontextrestored", start);
      reduced.removeEventListener("change", start);
      slow.removeEventListener("change", start);
      device.connection?.removeEventListener("change", start);
    };
  }, [vault]);

  return <div className={"glass-shell" + (vault ? " glass-shell--vault" : "")} aria-hidden="true">
    <svg className="glass-shell-grid" viewBox="0 0 100 100" fill="none">
      <circle cx="50" cy="50" r="46"/>
      <ellipse cx="50" cy="50" rx="33" ry="46" transform="rotate(-25 50 50)"/>
      <ellipse cx="50" cy="50" rx="46" ry="25" transform="rotate(-25 50 50)"/>
      <path d="M5 46 30 24 61 10 92 32 75 58 93 66 64 87 30 91 18 67 5 46 50 47 30 24 75 58 64 87 50 47 61 10M18 67 50 47 75 58 30 91"/>
    </svg>
    <canvas ref={canvas} width="1" height="1" />
    <SilverSeal />
  </div>;
}
