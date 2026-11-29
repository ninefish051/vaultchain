"use client";

import { useEffect, useRef } from "react";
import { STAGE_FADE } from "./stage";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/**
 * The homepage display stand rendered in WebGL: a black stand with a gold rim, lit by one overhead
 * spotlight (with a visible, soft light cone and real shadows), and up to three real cards on it.
 * Loaded lazily by HeroShowcase; it calls onReady after the first frame with every texture settled,
 * and onFail when WebGL is unavailable, so the 2D stand stays in place until then.
 */
export default function HeroStage3D({
  images,
  onReady,
  onFail,
  onPick,
}: {
  /** [centre, left, right]; missing entries are skipped */
  images: string[];
  onReady: () => void;
  onFail: () => void;
  /** a card on the stand was clicked or tapped (index into images) */
  onPick?: (index: number) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const cb = useRef({ onReady, onFail, onPick });
  cb.current = { onReady, onFail, onPick };
  const key = images.join("|");

  useEffect(() => {
    const el = host.current;
    if (!el) return;

    let renderer: THREE.WebGLRenderer;
    try {
      // low-power: stay on the integrated GPU; a decorative scene must not wake the discrete one (heat, fans)
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "low-power" });
    } catch {
      cb.current.onFail();
      return;
    }
    const BG = 0x0b0b0c; // ink-900, same as the banner, so the canvas has no visible edge
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    renderer.setClearColor(BG, 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = "block";
    renderer.domElement.setAttribute("aria-hidden", "true");
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(BG, 9, 17);
    // a faint environment so metal and the card coating have something to reflect; the spot does the real lighting
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.12;

    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);

    // ---------------------------------------------------------------- floor and stand
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: 0x0e0e10, roughness: 0.92 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const standMat = new THREE.MeshStandardMaterial({ color: 0x1b1b1e, metalness: 0.25, roughness: 0.5 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.45, 2.55, 0.16, 128), standMat);
    base.position.y = 0.08;
    const top = new THREE.Mesh(new THREE.CylinderGeometry(2.12, 2.17, 0.22, 128), standMat);
    top.position.y = 0.27;
    const stand = new THREE.Group(); // narrowed on phones, where only the centre card stands on it
    scene.add(stand);
    for (const m of [base, top]) {
      m.castShadow = true;
      m.receiveShadow = true;
      stand.add(m);
    }
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xe8b84a, metalness: 1, roughness: 0.28, emissive: 0x3a2808, emissiveIntensity: 0.6 });
    for (const [r, y] of [
      [2.12, 0.38],
      [2.45, 0.16],
    ] as const) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.012, 8, 160), goldMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = y;
      stand.add(ring);
    }
    const STAND_TOP = 0.38;

    // ---------------------------------------------------------------- lights
    scene.add(new THREE.HemisphereLight(0x9aa4b4, 0x000000, 0.12));
    // soft key from the front-left so the card faces stay readable without a hotspot
    const fill = new THREE.DirectionalLight(0xfff1dc, 0.55);
    fill.position.set(-4, 2.5, 6);
    scene.add(fill);

    const spotPos = new THREE.Vector3(0, 6.2, 1.2);
    const spotTarget = new THREE.Vector3(0, 0.6, 0.1);
    const SPOT = 120;
    const spot = new THREE.SpotLight(0xffe2b4, SPOT, 0, 0.44, 0.85, 2);
    spot.position.copy(spotPos);
    spot.target.position.copy(spotTarget);
    spot.castShadow = true;
    spot.shadow.mapSize.set(512, 512);
    spot.shadow.bias = -0.0004;
    spot.shadow.normalBias = 0.02;
    spot.shadow.camera.near = 3;
    spot.shadow.camera.far = 12;
    scene.add(spot, spot.target);

    const BEAM = 0.45;
    // the visible beam: an open cone, brightest along its axis, fading at the source and toward the floor
    const beamLen = spotPos.distanceTo(spotTarget) + 0.4;
    const beamGeo = new THREE.ConeGeometry(Math.tan(0.44) * beamLen * 0.9, beamLen, 64, 1, true);
    beamGeo.translate(0, -beamLen / 2, 0);
    beamGeo.rotateX(-Math.PI / 2);
    const beamMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { color: { value: new THREE.Color(0xffdcaa) }, strength: { value: BEAM } },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vV; varying float vH;
        void main() {
          vH = uv.y;
          vN = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vV = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 color; uniform float strength;
        varying vec3 vN; varying vec3 vV; varying float vH;
        void main() {
          float core = pow(abs(dot(normalize(vN), normalize(vV))), 3.0);
          float along = smoothstep(0.0, 0.75, vH) * (1.0 - smoothstep(0.82, 1.0, vH));
          gl_FragColor = vec4(color * core * along * strength, 1.0);
        }`,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.copy(spotPos);
    beam.lookAt(spotTarget);
    scene.add(beam);

    // a few slow motes of dust inside the beam
    const MOTES = 70;
    const motePos = new Float32Array(MOTES * 3);
    const moteSeed = new Float32Array(MOTES);
    for (let i = 0; i < MOTES; i++) {
      const h = Math.random();
      const y = 0.7 + h * 3.4;
      const r = Math.tan(0.36) * (spotPos.y - y) * Math.sqrt(Math.random());
      const a = Math.random() * Math.PI * 2;
      motePos.set([Math.cos(a) * r, y, 0.1 + Math.sin(a) * r * 0.6], i * 3);
      moteSeed[i] = Math.random() * 100;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute("position", new THREE.BufferAttribute(motePos.slice(), 3));
    const moteMat = new THREE.PointsMaterial({ color: 0xffe6bf, size: 0.025, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
    const motes = new THREE.Points(moteGeo, moteMat);
    scene.add(motes);

    // ---------------------------------------------------------------- cards
    const W = 1.5;
    const H = (W * 88) / 63;
    const cardGeo = roundedCard(W, H, 0.075, 0.025);
    const edgeMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1c, metalness: 0.3, roughness: 0.5 });
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin("anonymous");

    type Slot = { x: number; z: number; rotY: number; rotZ: number; scale: number; side: boolean };
    const SLOTS: Slot[] = [
      { x: 0, z: 0.35, rotY: 0, rotZ: 0, scale: 1, side: false },
      { x: -1.5, z: -0.4, rotY: 0.36, rotZ: 0.1, scale: 0.78, side: true },
      { x: 1.5, z: -0.4, rotY: -0.36, rotZ: -0.1, scale: 0.78, side: true },
    ];
    const cards: { group: THREE.Group; mesh: THREE.Mesh; shadow: THREE.Mesh; slot: Slot; baseY: number; lift: number }[] = [];
    // soft contact shadow under each card; it fades and spreads as the card rises, tightens as it comes down
    const blob = document.createElement("canvas");
    blob.width = blob.height = 128;
    const bctx = blob.getContext("2d")!;
    const grad = bctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, "rgba(0,0,0,1)");
    grad.addColorStop(0.55, "rgba(0,0,0,0.45)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    bctx.fillStyle = grad;
    bctx.fillRect(0, 0, 128, 128);
    const blobTex = new THREE.CanvasTexture(blob);
    const shadowGeo = new THREE.PlaneGeometry(W * 1.25, 0.55);
    shadowGeo.rotateX(-Math.PI / 2);
    const pending: Promise<void>[] = [];

    images.slice(0, 3).forEach((src, i) => {
      const slot = SLOTS[i]!;
      const face = new THREE.MeshPhysicalMaterial({
        color: 0x2a2a2e,
        roughness: 0.5,
        metalness: 0,
        clearcoat: 1,
        clearcoatRoughness: 0.18,
        alphaTest: 0.5,
      });
      pending.push(
        new Promise<void>((resolve) => {
          loader.load(
            corsUrl(src),
            (tex) => {
              tex.colorSpace = THREE.SRGBColorSpace;
              tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
              face.map = tex;
              face.color.set(0xffffff);
              face.needsUpdate = true;
              resolve();
            },
            undefined,
            () => resolve(), // keep the plain dark card
          );
        }),
      );
      const mesh = new THREE.Mesh(cardGeo, [face, edgeMat]);
      mesh.castShadow = true;
      const group = new THREE.Group();
      group.add(mesh);
      group.scale.setScalar(slot.scale);
      const baseY = STAND_TOP + 0.12 + (H * slot.scale) / 2;
      group.position.set(slot.x, baseY, slot.z);
      group.rotation.set(0, slot.rotY, slot.rotZ);
      scene.add(group);
      const shadow = new THREE.Mesh(shadowGeo, new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: 0.6 }));
      shadow.position.set(slot.x, STAND_TOP + 0.003, slot.z + 0.05);
      shadow.scale.setScalar(slot.scale);
      shadow.renderOrder = 1;
      scene.add(shadow);
      cards.push({ group, mesh, shadow, slot, baseY, lift: 0 });
    });

    // ---------------------------------------------------------------- layout
    let narrow = false;
    function resize() {
      const w = el!.clientWidth;
      const h = el!.clientHeight;
      if (!w || !h) return;
      narrow = w / h < 1.1; // the stand is square on phones (below sm), 5:4 elsewhere
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      camera.aspect = w / h;
      // phones: centre card only, framed closer
      for (const c of cards) c.shadow.visible = c.group.visible = !(narrow && c.slot.side);
      stand.scale.set(narrow ? 0.72 : 1, 1, narrow ? 0.72 : 1);
      if (narrow) camera.position.set(0, 1.75, 7.4);
      else camera.position.set(0, 1.8, 8.2);
      camera.lookAt(0, 1.2, 0);
      camera.updateProjectionMatrix();
      if (!running) renderer.render(scene, camera);
    }

    // ---------------------------------------------------------------- motion
    // The light is alive: it breathes on a slow rhythm, drifts across the stand when nobody is pointing,
    // follows the pointer, and swings onto a card under the pointer (which lifts into it, brighter).
    const pointer = { x: 0, y: 0, inside: false };
    const ndc = new THREE.Vector2();
    const ray = new THREE.Raycaster();
    let hovered = -1;
    function toNdc(e: PointerEvent | MouseEvent) {
      const r = el!.getBoundingClientRect();
      pointer.x = (e.clientX - r.left) / r.width - 0.5;
      pointer.y = (e.clientY - r.top) / r.height - 0.5;
      ndc.set(pointer.x * 2, -pointer.y * 2);
    }
    function pick() {
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObjects(cards.filter((c) => c.group.visible).map((c) => c.mesh), false)[0];
      return hit ? cards.findIndex((c) => c.mesh === hit.object) : -1;
    }
    function onMove(e: PointerEvent) {
      if (e.pointerType === "touch") return;
      toNdc(e);
      pointer.inside = true;
      lastInput = performance.now();
    }
    function onLeave() {
      pointer.inside = false;
      pointer.x = 0;
      pointer.y = 0;
      hovered = -1;
      el!.style.cursor = "";
    }
    function onClick(e: MouseEvent) {
      toNdc(e);
      const i = pick();
      if (i >= 0) cb.current.onPick?.(i);
    }
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("click", onClick);

    const clock = new THREE.Clock();
    const live = motePos.slice();
    const aim = new THREE.Vector3(0, 0.6, 0.1);
    let boost = 1;
    // Frame budget: the motion is slow, so 30 fps looks the same as the display's 60–120 Hz at a
    // fraction of the GPU work; after a few seconds without the pointer it idles at 20 fps.
    let lastInput = 0;
    let lastDraw = 0;
    function tick(now: number) {
      const fps = now - lastInput < 4000 ? 30 : 20;
      if (now - lastDraw < 1000 / fps - 2) return;
      lastDraw = now;
      frame();
    }
    let prevT = 0;
    function frame() {
      const t = clock.getElapsedTime();
      const dt = Math.min(0.1, t - prevT);
      prevT = t;
      // per-frame easing written for 60 fps, scaled to the real frame time
      const ease = (f: number) => 1 - Math.pow(1 - f, dt * 60);

      if (pointer.inside) {
        hovered = pick();
        el!.style.cursor = hovered >= 0 && cb.current.onPick ? "pointer" : "";
      }
      // where the light wants to point
      let ax: number;
      let az = 0.1;
      if (hovered >= 0) {
        ax = cards[hovered]!.group.position.x;
        az = cards[hovered]!.group.position.z;
      } else if (pointer.inside) ax = pointer.x * 2.6;
      else ax = Math.sin(t * 0.3) * (narrow ? 0.3 : 1.05) + Math.sin(t * 0.71) * 0.12;
      aim.x += (ax - aim.x) * ease(hovered >= 0 ? 0.07 : 0.035);
      aim.z += (az - aim.z) * ease(0.035);
      spot.target.position.set(aim.x, 0.6, aim.z);
      spot.position.set(spotPos.x + aim.x * 0.8, spotPos.y, spotPos.z);
      beam.position.copy(spot.position);
      beam.lookAt(spot.target.position);
      motes.position.x = aim.x * 0.7;

      // rhythm: a slow breath with a faint second beat; brighter while a card is picked out
      boost += ((hovered >= 0 ? 1.45 : 1) - boost) * ease(0.06);
      const pulse = 1 + 0.15 * Math.sin(t * 1.3) + 0.06 * Math.sin(t * 3.1 + 1.3);
      spot.intensity = SPOT * pulse * boost;
      beamMat.uniforms.strength!.value = BEAM * (0.85 + 0.15 * pulse) * pulse * boost;
      moteMat.opacity = 0.45 * pulse * boost;

      cards.forEach((c, i) => {
        const g = c.group;
        c.lift += ((hovered === i ? 0.22 : 0) - c.lift) * ease(0.08);
        const float = c.slot.side ? Math.sin(t * 0.7 + i) * 0.02 : Math.sin(t * 0.9) * 0.045;
        g.position.y = c.baseY + float + c.lift;
        // shadow follows the height: higher = fainter and wider; pushed away from where the light is aimed
        const h = float + 0.045 + c.lift; // 0 … ~0.25 above the resting point
        const sh = c.shadow;
        (sh.material as THREE.MeshBasicMaterial).opacity = Math.max(0.12, 0.62 - h * 1.7) * (0.9 + 0.1 * pulse);
        sh.scale.set(c.slot.scale * (1 + h * 1.4), 1, c.slot.scale * (1 + h * 1.1));
        sh.position.x = c.slot.x + (c.slot.x - aim.x) * 0.06;
        g.scale.setScalar(c.slot.scale * (1 + c.lift * 0.25));
        const k = c.slot.side ? 0.4 : 1;
        g.rotation.y += (c.slot.rotY + pointer.x * 0.32 * k - g.rotation.y) * ease(0.06);
        g.rotation.x += (pointer.y * 0.18 * k - g.rotation.x) * ease(0.06);
      });
      for (let i = 0; i < MOTES; i++) {
        const s = moteSeed[i]!;
        live[i * 3] = motePos[i * 3]! + Math.sin(t * 0.15 + s) * 0.12;
        live[i * 3 + 1] = motePos[i * 3 + 1]! + Math.sin(t * 0.1 + s * 2) * 0.18;
        live[i * 3 + 2] = motePos[i * 3 + 2]! + Math.cos(t * 0.12 + s) * 0.08;
      }
      (moteGeo.attributes.position as THREE.BufferAttribute).copyArray(live).needsUpdate = true;
      renderer.render(scene, camera);
    }

    // only animate while on screen and the tab is visible; reduced motion renders still frames
    let running = false;
    let onScreen = true;
    function sync() {
      const want = !reduced && onScreen && document.visibilityState === "visible";
      if (want !== running) {
        running = want;
        renderer.setAnimationLoop(want ? tick : null);
      }
    }
    const io = new IntersectionObserver(([e]) => {
      onScreen = !!e?.isIntersecting;
      sync();
    });
    io.observe(el);
    document.addEventListener("visibilitychange", sync);
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    let disposed = false;
    Promise.all(pending).then(() => {
      if (disposed) return;
      resize();
      renderer.render(scene, camera);
      sync();
      requestAnimationFrame(() => !disposed && cb.current.onReady());
    });

    return () => {
      disposed = true;
      renderer.setAnimationLoop(null);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", sync);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("click", onClick);
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        for (const mat of mats) {
          (mat as THREE.MeshStandardMaterial).map?.dispose();
          mat.dispose();
        }
      });
      blobTex.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // the beam runs off the top of the frame; fade the canvas top so it dissolves instead of stopping at an edge
  return <div ref={host} className={`absolute inset-0 ${STAGE_FADE}`} />;
}

/**
 * The same image is already on the page as a plain <img> (loaded without CORS), and the browser would reuse
 * that copy, which WebGL may not read. A marker query gives the texture its own CORS-mode request.
 */
function corsUrl(src: string) {
  return src + (src.includes("?") ? "&" : "?") + "gl=1";
}

/** A card with rounded corners and a little thickness; the front and back caps get 0–1 UVs for the card image. */
function roundedCard(w: number, h: number, r: number, depth: number) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 6 });
  g.translate(0, 0, -depth / 2);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const caps = g.groups[0]!;
  for (let i = caps.start; i < caps.start + caps.count; i++) {
    const v = (g.index ? g.index.getX(i) : i) as number;
    uv.setXY(v, (pos.getX(v) - x) / w, (pos.getY(v) - y) / h);
  }
  uv.needsUpdate = true;
  return g;
}
