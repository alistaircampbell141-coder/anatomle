import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

const MODEL_URL = "/models/anatomy-male.glb";

const rimVertex = /* glsl */ `
  varying vec3 vN; varying vec3 vV;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`;
const rimFragment = /* glsl */ `
  uniform vec3 color; uniform float power; uniform float intensity; uniform float base;
  varying vec3 vN; varying vec3 vV;
  void main() {
    float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), power);
    gl_FragColor = vec4(color, base + f * intensity);
  }`;

function rimMaterial(color: string, power: number, intensity: number, base: number) {
  return new THREE.ShaderMaterial({
    uniforms: {
      color: { value: new THREE.Color(color) },
      power: { value: power },
      intensity: { value: intensity },
      base: { value: base },
    },
    vertexShader: rimVertex,
    fragmentShader: rimFragment,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

const GROUPS = new Set(["skin", "skeleton", "muscles", "organs", "vessels", "nerves"]);

function groupOf(obj: THREE.Object3D): string | null {
  let o: THREE.Object3D | null = obj.parent;
  while (o) {
    if (GROUPS.has(o.name)) return o.name;
    o = o.parent;
  }
  return null;
}

interface Props {
  /** organ key → hex heat colour for every guessed organ */
  heat: Record<string, string>;
  labels: Record<string, string>;
  revealKey: string | null;
  focusKey: string | null;
  showSkeleton: boolean;
  showSkin: boolean;
}

export default function AnatomyViewer({
  heat,
  labels,
  revealKey,
  focusKey,
  showSkeleton,
  showSkin,
}: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(0);
  const [failed, setFailed] = useState(false);
  const [hover, setHover] = useState<{ label: string; x: number; y: number } | null>(null);

  const api = useRef<{
    organs: Map<string, THREE.Mesh>;
    centers: Map<string, THREE.Vector3>;
    skin: THREE.Object3D[];
    skeleton: THREE.Object3D[];
    ghost: THREE.Material;
    focus: THREE.Vector3 | null;
    focusDist: number;
    reveal: THREE.Mesh | null;
    controls: OrbitControls | null;
    camera: THREE.PerspectiveCamera | null;
  }>({
    organs: new Map(),
    centers: new Map(),
    skin: [],
    skeleton: [],
    ghost: new THREE.MeshStandardMaterial({
      color: "#7a6f60",
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      roughness: 0.8,
    }),
    focus: null,
    focusDist: 2.6,
    reveal: null,
    controls: null,
    camera: null,
  });
  const latest = useRef({ heat, labels, revealKey, focusKey, showSkeleton, showSkin });
  latest.current = { heat, labels, revealKey, focusKey, showSkeleton, showSkin };
  const [ready, setReady] = useState(false);

  // ---- scene bootstrap (once) ----
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const a = api.current;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, mount.clientWidth / mount.clientHeight, 0.01, 50);
    camera.position.set(0, 1.05, 3.4);
    a.camera = camera;

    scene.add(new THREE.HemisphereLight("#fff4e0", "#2a2018", 1.4));
    const key = new THREE.DirectionalLight("#ffffff", 1.6);
    key.position.set(1.5, 3, 2.5);
    scene.add(key);
    const fill = new THREE.DirectionalLight("#ffd9b0", 0.6);
    fill.position.set(-2, 1, -1.5);
    scene.add(fill);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.0, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.35;
    controls.maxDistance = 5;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.7;
    controls.addEventListener("start", () => {
      controls.autoRotate = false;
      a.focus = null;
    });
    a.controls = controls;

    const skinMat = rimMaterial("#f3e6cc", 2.4, 0.55, 0.015);
    const boneMat = rimMaterial("#d9c9a8", 1.6, 0.35, 0.03);

    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    let disposed = false;
    loader.load(
      MODEL_URL,
      (gltf) => {
        if (disposed) return;
        const root = gltf.scene;
        root.updateMatrixWorld(true);
        root.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          const g = groupOf(obj);
          if (!obj.geometry.attributes.normal) obj.geometry.computeVertexNormals();
          if (g === "organs" || g === "nerves") {
            obj.material = a.ghost;
            obj.renderOrder = 2;
            a.organs.set(obj.name, obj);
            const c = new THREE.Box3().setFromObject(obj).getCenter(new THREE.Vector3());
            a.centers.set(obj.name, c);
          } else if (g === "skin") {
            obj.material = skinMat;
            obj.renderOrder = 4;
            a.skin.push(obj);
          } else if (g === "skeleton") {
            obj.material = boneMat;
            obj.renderOrder = 3;
            a.skeleton.push(obj);
          } else {
            obj.visible = false;
          }
        });
        scene.add(root);
        setReady(true);
      },
      (e) => {
        if (e.total) setLoading(Math.round((e.loaded / e.total) * 100));
      },
      () => setFailed(true),
    );

    // hover tooltips (guessed organs only — unguessed names stay secret)
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const onMove = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      ndc.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const hits = ray.intersectObjects([...a.organs.values()], false);
      const hit = hits.find((h) => latest.current.labels[h.object.name]);
      setHover(
        hit
          ? { label: latest.current.labels[hit.object.name], x: ev.clientX - rect.left, y: ev.clientY - rect.top }
          : null,
      );
    };
    const onLeave = () => setHover(null);
    renderer.domElement.addEventListener("pointermove", onMove);
    renderer.domElement.addEventListener("pointerleave", onLeave);

    const ro = new ResizeObserver(() => {
      const w = mount.clientWidth;
      const h = mount.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    });
    ro.observe(mount);

    const clock = new THREE.Clock();
    const tmp = new THREE.Vector3();
    renderer.setAnimationLoop(() => {
      const t = clock.getElapsedTime();
      if (a.focus) {
        controls.target.lerp(a.focus, 0.06);
        tmp.copy(camera.position).sub(controls.target).normalize().multiplyScalar(a.focusDist).add(controls.target);
        camera.position.lerp(tmp, 0.06);
        if (camera.position.distanceTo(tmp) < 0.002) a.focus = null;
      }
      if (a.reveal) {
        const m = a.reveal.material as THREE.MeshStandardMaterial;
        m.emissiveIntensity = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(t * 4));
      }
      controls.update();
      renderer.render(scene, camera);
    });

    return () => {
      disposed = true;
      renderer.setAnimationLoop(null);
      ro.disconnect();
      renderer.domElement.removeEventListener("pointermove", onMove);
      renderer.domElement.removeEventListener("pointerleave", onLeave);
      controls.dispose();
      renderer.dispose();
      mount.removeChild(renderer.domElement);
      a.organs.clear();
      a.centers.clear();
      a.skin = [];
      a.skeleton = [];
    };
  }, []);

  // ---- heat colouring ----
  useEffect(() => {
    if (!ready) return;
    const a = api.current;
    a.reveal = null;
    a.organs.forEach((mesh, k) => {
      const prev = mesh.material;
      const colour = heat[k] ?? (k === revealKey ? "#8b0015" : null);
      if (colour) {
        const isReveal = k === revealKey;
        mesh.material = new THREE.MeshStandardMaterial({
          color: colour,
          emissive: isReveal ? "#ff2a3c" : colour,
          emissiveIntensity: isReveal ? 0.5 : 0.18,
          roughness: 0.5,
          metalness: 0.05,
        });
        mesh.renderOrder = 1;
        if (isReveal) a.reveal = mesh;
      } else {
        mesh.material = a.ghost;
        mesh.renderOrder = 2;
      }
      if (prev !== a.ghost && prev !== mesh.material) (prev as THREE.Material).dispose();
    });
  }, [ready, heat, revealKey]);

  // ---- layers ----
  useEffect(() => {
    if (!ready) return;
    api.current.skeleton.forEach((m) => (m.visible = showSkeleton));
    api.current.skin.forEach((m) => (m.visible = showSkin));
  }, [ready, showSkeleton, showSkin]);

  // ---- camera focus ----
  useEffect(() => {
    if (!ready) return;
    const a = api.current;
    if (focusKey && a.centers.has(focusKey)) {
      a.focus = a.centers.get(focusKey)!.clone();
      a.focusDist = 1.1;
    } else {
      a.focus = new THREE.Vector3(0, 1.0, 0);
      a.focusDist = 3.4;
    }
    if (a.controls) a.controls.autoRotate = !focusKey;
  }, [ready, focusKey]);

  return (
    <div className="absolute inset-0" data-testid="anatomy-viewer">
      <div ref={mountRef} className="absolute inset-0 cursor-grab active:cursor-grabbing" />
      {!ready && !failed && (
        <div
          className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3"
          data-testid="viewer-loading"
        >
          <div className="font-mono text-[11px] uppercase tracking-[0.3em] text-[var(--ink-muted)]">
            Preparing specimen
          </div>
          <div className="h-px w-48 bg-[var(--rule)]">
            <div className="h-px bg-[var(--accent-red)] transition-[width] duration-300" style={{ width: `${loading}%` }} />
          </div>
          <div className="font-mono text-xs text-[var(--ink-muted)]">{loading}%</div>
        </div>
      )}
      {failed && (
        <div className="absolute inset-0 flex items-center justify-center font-mono text-xs text-[var(--ink-muted)]" data-testid="viewer-error">
          The specimen could not be loaded. Guessing still works.
        </div>
      )}
      {hover && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-[130%] border border-[var(--rule)] bg-[var(--paper)] px-2 py-1 font-mono text-[11px] uppercase tracking-widest text-[var(--ink)]"
          style={{ left: hover.x, top: hover.y }}
          data-testid="viewer-tooltip"
        >
          {hover.label}
        </div>
      )}
    </div>
  );
}
