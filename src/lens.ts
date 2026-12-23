// The camera of the ride: shadows gather in corners, the sun draws beams through the crowns. A half-size pass finds both from depth and the sun's shadow map.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const screen = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => new FullScreenQuad(new THREE.ShaderMaterial({
  uniforms, fragmentShader, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
}));

export function makeLens(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, sun: THREE.DirectionalLight) {
  const full = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1) });
  const small = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const size = new THREE.Vector2(), towards = new THREE.Vector3();
  const shared = { depth: { value: full.depthTexture }, size: { value: size }, unproject: { value: camera.projectionMatrixInverse } };
  const AT = `uniform sampler2D depth; uniform vec2 size; uniform mat4 unproject; varying vec2 vUv;
vec3 at(vec2 uv) { vec4 p = unproject * vec4(vec3(uv, texture2D(depth, uv).x) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }`;
  const air = { ...shared, shade: { value: null as THREE.Texture | null }, shadow: { value: sun.shadow.matrix }, world: { value: camera.matrixWorld }, towards: { value: towards }, zoom: { value: 1 } };
  const find = screen(`${AT}
uniform highp sampler2DShadow shade; uniform mat4 shadow, world; uniform vec3 towards; uniform float zoom;
void main() {
  vec2 px = 1.0 / size, uv = (floor(gl_FragCoord.xy) * 2.0 + 0.5) * px;
  vec3 p = at(uv), r = at(uv + vec2(px.x, 0.0)) - p, l = p - at(uv - vec2(px.x, 0.0)), u = at(uv + vec2(0.0, px.y)) - p, d = p - at(uv - vec2(0.0, px.y));
  vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d)); // the nearer neighbours lie on the same surface
  float far = -p.z, noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), hidden = 0.0;
  if (far < 30.0) {
    vec2 reach = min(0.55 * zoom / far, 0.3) * vec2(size.y / size.x, 1.0) * 0.5;
    for (int i = 0; i < 12; i++) {
      float t = (float(i) + noise) / 12.0, a = float(i) * 2.39996 + noise * 6.2832;
      vec3 v = at(uv + reach * t * vec2(cos(a), sin(a))) - p;
      hidden += max(0.0, dot(v, n) - 0.004 * far - 0.004) / (dot(v, v) + 0.02) * smoothstep(0.8, 0.3, length(v));
    }
    hidden *= 0.13 * smoothstep(30.0, 15.0, far);
  }
  vec3 ray = normalize(p), from = world[3].xyz, dir = mat3(world) * ray;
  float len = min(length(p), 42.0), lit = 0.0;
  for (int i = 0; i < 20; i++) {
    float t = len * (float(i) + noise) / 20.0;
    vec3 c = (shadow * vec4(from + dir * t, 1.0)).xyz, edge = abs(c - 0.5);
    lit += mix(0.35, texture(shade, c), smoothstep(0.5, 0.44, max(edge.x, max(edge.y, edge.z)))) * exp(-0.03 * t);
  }
  float facing = max(dot(ray, towards), 0.0);
  gl_FragColor = vec4(clamp(1.0 - hidden, 0.0, 1.0), lit * len / 20.0 * (0.18 + 1.8 * facing * facing * facing), far, 1.0);
}`, air);
  const look = { ...shared, map: { value: full.texture }, found: { value: small.texture }, beam: { value: new THREE.Color() }, plain: { value: false } };
  const show = screen(`${AT}
uniform sampler2D map, found; uniform vec3 beam; uniform bool plain;
void main() {
  vec3 c = texture2D(map, vUv).rgb;
  if (!plain) {
    float far = -at(vUv).z, sum = 0.0; vec2 s = vec2(0.0), near = vec2(0.0); ivec2 o = ivec2(gl_FragCoord.xy) / 2, last = textureSize(found, 0) - 1;
    for (int y = -2; y < 3; y++) for (int x = -2; x < 3; x++) { // smooth the noise, but not across the edge of an object
      vec4 f = texelFetch(found, clamp(o + ivec2(x, y), ivec2(0), last), 0);
      float w = exp(-abs(f.z - far) / (0.02 * far + 0.02)) + 1e-4;
      s += f.xy * w; sum += w;
    }
    s /= sum;
    c = c * mix(s.x, 1.0, 0.45 * smoothstep(0.3, 1.5, dot(c, vec3(0.3, 0.6, 0.1)))) + beam * s.y; // full sun washes corners out
  }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`, look);
  return {
    beam: look.beam.value,
    /** For weak graphics cards: no corner shadows and no beams, the colours stay. */
    simple: false,
    resize() { renderer.getDrawingBufferSize(size); full.setSize(size.x, size.y); small.setSize(Math.ceil(size.x / 2), Math.ceil(size.y / 2)); },
    /** Builds the shaders of the whole scene in parallel, without holding up the page. */
    async compile() {
      const all: Promise<unknown>[] = [];
      for (const [target, what] of [[full, scene], [small, find], [null, show]] as const) {
        renderer.setRenderTarget(target);
        all.push(renderer.compileAsync(what instanceof THREE.Scene ? what : new THREE.Mesh(new THREE.PlaneGeometry().deleteAttribute('normal'), what.material), camera));
      }
      // what casts shadows is drawn a second time, with materials three.js makes only then: the same ones, made now
      const worn = new Map<THREE.Mesh | THREE.Sprite | THREE.Points, THREE.Material>(), fog = scene.fog, dark = new Map<THREE.Material, THREE.MeshDepthMaterial>();
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh || o instanceof THREE.Sprite || o instanceof THREE.Points)) return;
        const m = o.material as THREE.MeshStandardMaterial;
        worn.set(o, m);
        if (!dark.has(m)) dark.set(m, new THREE.MeshDepthMaterial({ map: m.map ?? null, alphaTest: m.alphaTest ? 0.5 : 0, side: m.shadowSide ?? (m.side === THREE.DoubleSide ? THREE.DoubleSide : THREE.BackSide) }));
        o.material = (o.castShadow ? dark.get(m) : undefined) as never;
      });
      scene.fog = null;
      renderer.setRenderTarget(small);
      all.push(renderer.compileAsync(scene, camera));
      scene.fog = fog;
      for (const [o, m] of worn) o.material = m as never;
      renderer.setRenderTarget(null);
      await Promise.all(all);
    },
    /** Draws beside the screen, for what the graphics card has not met yet. */
    warm() { renderer.setRenderTarget(full); renderer.render(scene, camera); renderer.setRenderTarget(null); },
    render() {
      renderer.setRenderTarget(full);
      renderer.render(scene, camera);
      look.plain.value = this.simple || !sun.shadow.map;
      if (!look.plain.value) {
        air.shade.value = sun.shadow.map!.depthTexture;
        air.zoom.value = camera.projectionMatrix.elements[5]!;
        towards.copy(sun.position).sub(sun.target.position).transformDirection(camera.matrixWorldInverse);
        renderer.setRenderTarget(small);
        find.render(renderer);
      }
      renderer.setRenderTarget(null);
      show.render(renderer);
    },
  };
}
