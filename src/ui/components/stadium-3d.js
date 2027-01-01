// Vista 3D vera dello stadio (Three.js low-poly procedurale).
// Libreria ospitata nel repo e caricata solo aprendo la pagina
// Stadio; render su richiesta, più loop leggero solo per la
// mascotte animata fuori dallo stadio, sul piazzale d'ingresso,
// quando è visibile (statica con
// prefers-reduced-motion), DPR limitato, fallback alla pianta SVG
// se WebGL non parte.
import { el } from './team-badge.js';
import { translateText } from '../i18n.js';
import { getCurrentLanguage } from '../../utils/language.js';
import {
  curvedCornerRoofPoints, deriveStadiumVisualModel, stadiumSectorGeometry,
} from '../../engine/stadium-visual.js';

const SCENES = {
  day: { bg: 0x9fd3f2, skyTop: '#4f9fd8', skyBottom: '#dff2fb', fog: 0xbfe3f7, ground: 0xffffff, sun: 2.5, amb: 0.9, sunColor: 0xffffff, cloud: 0xffffff },
  sunset: { bg: 0xf6c48b, skyTop: '#7a6bb5', skyBottom: '#ffc98a', fog: 0xf2cf9f, ground: 0xffdfba, sun: 1.9, amb: 0.62, sunColor: 0xffb36b, cloud: 0xffd9b0 },
  night: { bg: 0x16264d, skyTop: '#060d24', skyBottom: '#27406e', fog: 0x1d2f57, ground: 0x667fa3, sun: 0.4, amb: 0.5, sunColor: 0xbfd4ff, cloud: 0x33456e },
};
const SERVICE_SIGN = {
  bar: { icon: '🍺', color: '#f59e0b' },
  restaurant: { icon: '🍽️', color: '#ef4444' },
  shop: { icon: '🛍️', color: '#38bdf8' },
  vip: { icon: '🥂', color: '#b45309' },
};
const liveViews = new Set();
let cleanupObserver = null;

function disposeDisconnectedViews() {
  for (const view of [...liveViews]) {
    if (view.element.isConnected) view.everConnected = true;
    // Una vista appena creata non è ancora nel DOM: non va disposta
    // solo perché un'altra vista viene creata subito dopo.
    else if (view.everConnected) view.dispose();
  }
}

function shade(hex, factor) {
  const match = /^#?([0-9a-f]{6})$/i.exec(String(hex ?? ''));
  if (!match) return '#008e97';
  const n = parseInt(match[1], 16);
  const channel = (value) => Math.max(0, Math.min(255, Math.round(value * factor)));
  const r = channel(n >> 16); const g = channel((n >> 8) & 255); const b = channel(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

function canvasTexture(THREE, width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function createStadium3dView({ fallback = null, className = '' } = {}) {
  disposeDisconnectedViews();
  const element = el('div', `stadium-3d ${className}`.trim());
  element.dataset.state = 'waiting';
  const stage = el('div', 'stadium-3d-stage');
  const loading = el('p', 'stadium-3d-loading', 'Carico la vista 3D…');
  stage.append(loading);
  const overlay = el('div', 'stadium-3d-overlay');
  const hint = el('span', 'stadium-3d-hint', 'Trascina · pizzica o rotella per zoom');
  const reset = el('button', 'button stadium-3d-reset', 'Vista iniziale');
  reset.type = 'button';
  overlay.append(hint, reset);
  element.append(stage, overlay);

  let model = null;
  let THREE = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let world = null;
  let mounting = false;
  let mounted = false;
  let failed = false;
  let disposed = false;
  let frame = 0;
  let animFrame = 0;
  let mascotRig = null;
  let viewVisible = true;
  const orbit = { azimuth: 0.72, polar: 0.86, radius: 178 };
  const homeOrbit = { ...orbit };
  let orbitTouched = false;
  const pointers = new Map();
  let pinchDistance = 0;

  const view = { element, update, dispose, resetView, everConnected: false };
  liveViews.add(view);
  if (!cleanupObserver && typeof MutationObserver === 'function') {
    cleanupObserver = new MutationObserver(disposeDisconnectedViews);
    cleanupObserver.observe(document.body, { childList: true, subtree: true });
  }

  function resetView() {
    Object.assign(orbit, homeOrbit);
    requestRender();
  }
  reset.addEventListener('click', resetView);

  function update(args) {
    model = deriveStadiumVisualModel(args);
    // Terzo anello più alto e profondo: camera iniziale più larga,
    // senza toccare lo zoom scelto dall'utente.
    homeOrbit.radius = (model.sectors.some((sector) => sector.type === 'triple') ? 212 : 178)
      + (model.blimp ? 26 : 0);
    if (!orbitTouched) orbit.radius = homeOrbit.radius;
    element.dataset.description = model.description;
    if (model.mascot) {
      element.dataset.mascot = model.mascot.name;
      element.dataset.mascotArchetype = model.mascot.archetype;
    }
    stage.setAttribute('aria-label', model.description);
    if (mounted) buildWorld();
    else void maybeMount();
    return model;
  }

  async function maybeMount() {
    if (mounted || mounting || failed || disposed || !model) return;
    if (!element.isConnected) return;
    view.everConnected = true;
    mounting = true;
    element.dataset.state = 'mounting';
    try {
      THREE = await import('../../../assets/vendor/three.module.min.js');
      if (disposed || !element.isConnected) return;
      renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.14;
      renderer.domElement.className = 'stadium-3d-canvas';
      renderer.domElement.tabIndex = 0;
      renderer.domElement.setAttribute('role', 'img');
      renderer.domElement.setAttribute('aria-label',
        `${model.description} Usa le frecce per ruotare, più e meno per zoomare.`);
      renderer.domElement.addEventListener('webglcontextlost', (event) => {
        event.preventDefault();
        showFallback('Vista 3D interrotta dal browser: ecco la pianta.');
      });
      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(42, 4 / 3, 0.1, 700);
      stage.replaceChildren(renderer.domElement);
      mounted = true;
      element.dataset.state = 'mounted';
      bindControls(renderer.domElement);
      resize();
      buildWorld();
    } catch {
      showFallback('Vista 3D non disponibile su questo browser: ecco la pianta.');
    } finally {
      mounting = false;
    }
  }

  function showFallback(message) {
    if (failed || disposed) return;
    failed = true;
    element.dataset.state = 'failed';
    disposeRenderer();
    stage.replaceChildren();
    if (fallback) stage.append(fallback());
    stage.append(el('p', 'muted stadium-3d-fallback-note', message));
    overlay.hidden = true;
  }

  const intersection = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries) => {
      viewVisible = entries.some((entry) => entry.isIntersecting);
      if (viewVisible) {
        void maybeMount();
        startMascotAnimation();
      }
    }, { threshold: 0.04 })
    : null;
  intersection?.observe(element);
  const resizeObserver = typeof ResizeObserver === 'function'
    ? new ResizeObserver(() => { resize(); requestRender(); })
    : null;
  resizeObserver?.observe(stage);
  const onVisibility = () => { if (!document.hidden && viewVisible) startMascotAnimation(); };
  document.addEventListener('visibilitychange', onVisibility);
  // Se la tab è già visibile al primo render, monta senza aspettare.
  requestAnimationFrame(() => { if (element.offsetParent !== null) void maybeMount(); });

  function resize() {
    if (!renderer || !camera) return;
    const width = stage.clientWidth; const height = stage.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function applyCamera() {
    const target = new THREE.Vector3(0, 8, 0);
    camera.position.set(
      target.x + orbit.radius * Math.sin(orbit.polar) * Math.sin(orbit.azimuth),
      target.y + orbit.radius * Math.cos(orbit.polar),
      target.z + orbit.radius * Math.sin(orbit.polar) * Math.cos(orbit.azimuth),
    );
    camera.lookAt(target);
  }

  function requestRender() {
    if (!mounted || disposed || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!mounted || disposed || !renderer) return;
      resize();
      applyCamera();
      renderer.render(scene, camera);
      element.dataset.rendered = 'true';
    });
  }

  // Animazione mascotte: rimbalzo e braccia secondo la posa scelta.
  // Solo con vista montata e visibile; reduced-motion = posa ferma.
  function startMascotAnimation() {
    if (animFrame || !mounted || disposed || !mascotRig) return;
    if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const tick = (time) => {
      animFrame = 0;
      if (!mounted || disposed || !renderer || !mascotRig) return;
      if (!viewVisible || document.hidden) return;
      const t = time / 1000;
      const rig = mascotRig;
      const bounce = Math.abs(Math.sin(t * 3.4));
      rig.body.position.y = rig.baseY + bounce * (rig.pose === 'muscoli' ? 0.35 : 0.85);
      rig.body.rotation.y = Math.sin(t * 1.7) * 0.16;
      if (rig.pose === 'esultanza') {
        rig.armL.rotation.z = 2.55 + Math.sin(t * 6.8) * 0.28;
        rig.armR.rotation.z = -2.55 - Math.cos(t * 6.8) * 0.28;
      } else if (rig.pose === 'muscoli') {
        rig.armL.rotation.z = 1.85 + Math.sin(t * 3.4) * 0.14;
        rig.armR.rotation.z = -1.85 - Math.sin(t * 3.4) * 0.14;
      } else if (rig.pose === 'corsa' || rig.pose === 'carica') {
        rig.armL.rotation.z = 0.9 + Math.sin(t * 8.5) * 0.65;
        rig.armR.rotation.z = -0.9 - Math.sin(t * 8.5) * 0.65;
        rig.body.rotation.x = rig.pose === 'carica' ? 0.16 : 0.08;
      } else if (rig.pose === 'ballo') {
        rig.armL.rotation.z = 2.2 + Math.sin(t * 5.4) * 0.45;
        rig.armR.rotation.z = -0.7 + Math.cos(t * 5.4) * 0.45;
        rig.body.rotation.y = Math.sin(t * 3.2) * 0.38;
      } else if (rig.pose === 'inchino') {
        rig.armL.rotation.z = 0.55;
        rig.armR.rotation.z = -0.55;
        rig.body.rotation.x = 0.28 + Math.sin(t * 2.2) * 0.08;
      } else {
        rig.armL.rotation.z = 0.35 + Math.sin(t * 3.4) * 0.10;
        rig.armR.rotation.z = -2.45 + Math.sin(t * 7.2) * 0.42;
      }
      if (rig.flag) rig.flag.rotation.y = Math.sin(t * 4.6) * 0.30;
      applyCamera();
      renderer.render(scene, camera);
      element.dataset.rendered = 'true';
      element.dataset.mascotAnimated = 'true';
      animFrame = requestAnimationFrame(tick);
    };
    animFrame = requestAnimationFrame(tick);
  }

  function bindControls(canvas) {
    canvas.addEventListener('pointerdown', (event) => {
      orbitTouched = true;
      canvas.setPointerCapture?.(event.pointerId);
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinchDistance = Math.hypot(a.x - b.x, a.y - b.y);
      }
    });
    canvas.addEventListener('pointermove', (event) => {
      const previous = pointers.get(event.pointerId);
      if (!previous) return;
      const dx = event.clientX - previous.x;
      const dy = event.clientY - previous.y;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinchDistance > 0) {
          orbit.radius = clamp(orbit.radius * pinchDistance / Math.max(distance, 1), 105, 300);
        }
        pinchDistance = distance;
      } else {
        orbit.azimuth -= dx * 0.006;
        orbit.polar = clamp(orbit.polar - dy * 0.005, 0.38, 1.42);
      }
      requestRender();
    });
    const release = (event) => { pointers.delete(event.pointerId); pinchDistance = 0; };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('wheel', (event) => {
      orbitTouched = true;
      event.preventDefault();
      orbit.radius = clamp(orbit.radius * (event.deltaY > 0 ? 1.09 : 0.92), 105, 300);
      requestRender();
    }, { passive: false });
    canvas.addEventListener('keydown', (event) => {
      orbitTouched = true;
      const step = 0.12;
      if (event.key === 'ArrowLeft') orbit.azimuth += step;
      else if (event.key === 'ArrowRight') orbit.azimuth -= step;
      else if (event.key === 'ArrowUp') orbit.polar = clamp(orbit.polar - step, 0.38, 1.42);
      else if (event.key === 'ArrowDown') orbit.polar = clamp(orbit.polar + step, 0.38, 1.42);
      else if (event.key === '+' || event.key === '=') orbit.radius = clamp(orbit.radius * 0.9, 105, 300);
      else if (event.key === '-') orbit.radius = clamp(orbit.radius * 1.1, 105, 300);
      else if (event.key === 'Home') resetView();
      else return;
      event.preventDefault();
      requestRender();
    });
  }

  function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }

  function disposeObject(root) {
    root?.traverse((object) => {
      object.geometry?.dispose?.();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (!material) continue;
        for (const value of Object.values(material)) {
          if (value?.isTexture) value.dispose();
        }
        material.dispose?.();
      }
    });
  }

  function disposeRenderer() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    if (animFrame) cancelAnimationFrame(animFrame);
    animFrame = 0;
    mascotRig = null;
    if (world) { scene?.remove(world); disposeObject(world); world = null; }
    renderer?.dispose?.();
    renderer?.forceContextLoss?.();
    renderer = null; scene = null; camera = null; mounted = false;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    element.dataset.state = 'disposed';
    liveViews.delete(view);
    intersection?.disconnect();
    resizeObserver?.disconnect();
    document.removeEventListener('visibilitychange', onVisibility);
    disposeRenderer();
  }

  // ---------- Costruzione scena dai dati reali ----------
  function buildWorld() {
    if (!mounted || !model) return;
    if (world) { scene.remove(world); disposeObject(world); }
    mascotRig = null;
    world = new THREE.Group();
    scene.add(world);
    const { appearance } = model;
    const sceneStyle = SCENES[appearance.scene] ?? SCENES.day;
    scene.background = new THREE.Color(sceneStyle.bg);
    scene.fog = new THREE.Fog(sceneStyle.fog, 300, 620);
    renderer.domElement.setAttribute('aria-label',
      `${model.description} Usa le frecce per ruotare, più e meno per zoomare.`);

    const hemi = new THREE.HemisphereLight(0xffffff, 0x4a6b4a, sceneStyle.amb);
    world.add(hemi);
    const sun = new THREE.DirectionalLight(sceneStyle.sunColor, sceneStyle.sun);
    sun.position.set(appearance.scene === 'sunset' ? -130 : 95, appearance.scene === 'night' ? 90 : 135, 65);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 1.4;
    Object.assign(sun.shadow.camera, { left: -145, right: 145, top: 145, bottom: -145, far: 420 });
    world.add(sun);
    const skyTexture = canvasTexture(THREE, 64, 512, (g, w, h) => {
      const gradient = g.createLinearGradient(0, 0, 0, h);
      gradient.addColorStop(0, sceneStyle.skyTop);
      gradient.addColorStop(0.55, sceneStyle.skyBottom);
      gradient.addColorStop(1, sceneStyle.skyBottom);
      g.fillStyle = gradient; g.fillRect(0, 0, w, h);
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(430, 28, 14),
      new THREE.MeshBasicMaterial({ map: skyTexture, side: THREE.BackSide, fog: false }));
    world.add(sky);
    // Nuvole piatte low-poly, tinte dalla scena.
    const cloudMaterial = new THREE.MeshStandardMaterial({
      color: sceneStyle.cloud, roughness: 1, transparent: true,
      opacity: appearance.scene === 'night' ? 0.35 : 0.88,
    });
    for (let i = 0; i < 9; i++) {
      const cloud = new THREE.Group();
      const puffs = 3 + (i % 3);
      for (let j = 0; j < puffs; j++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(9 + ((i + j) % 4) * 3.4, 12, 9), cloudMaterial);
        puff.scale.y = 0.42;
        puff.position.set(j * 13 - puffs * 6, (j % 2) * 2.4, (j % 3) * 4);
        cloud.add(puff);
      }
      const angle = i / 9 * Math.PI * 2 + 0.4;
      cloud.position.set(Math.cos(angle) * 295, 118 + (i % 4) * 22, Math.sin(angle) * 295);
      world.add(cloud);
    }
    if (appearance.scene !== 'night') {
      const orb = new THREE.Mesh(
        new THREE.SphereGeometry(appearance.scene === 'sunset' ? 13 : 10, 20, 14),
        new THREE.MeshBasicMaterial({ color: appearance.scene === 'sunset' ? 0xffdf9e : 0xfff6c9, fog: false }),
      );
      orb.position.set(appearance.scene === 'sunset' ? -250 : 235, appearance.scene === 'sunset' ? 74 : 175, -275);
      world.add(orb);
    } else {
      const moon = new THREE.Mesh(new THREE.SphereGeometry(11, 20, 14),
        new THREE.MeshBasicMaterial({ color: 0xf4f7ff, fog: false }));
      moon.position.set(235, 185, -275);
      world.add(moon);
      const starGeometry = new THREE.BufferGeometry();
      const positions = [];
      for (let i = 0; i < 260; i++) {
        const angle = (i * 137.5) % (Math.PI * 2);
        const radius = 300 + (i % 7) * 18;
        positions.push(Math.cos(angle) * radius, 90 + (i * 53) % 190, Math.sin(angle) * radius);
      }
      starGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      world.add(new THREE.Points(starGeometry,
        new THREE.PointsMaterial({ color: 0xffffff, size: 1.7, sizeAttenuation: false })));
    }

    const mat = (color, roughness = 0.85, extra = {}) => new THREE.MeshStandardMaterial({
      color, roughness, ...extra,
    });
    const box = (w, h, d, material, x = 0, y = 0, z = 0) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true; mesh.receiveShadow = true;
      return mesh;
    };

    const groundTexture = canvasTexture(THREE, 512, 512, (g, w, h) => {
      g.fillStyle = '#5d9c59'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 2600; i++) {
        const x = (i * 197) % w; const y = (i * 131) % h;
        g.fillStyle = i % 3 ? 'rgba(38,96,42,.35)' : 'rgba(140,190,110,.32)';
        g.fillRect(x, y, 5, 3);
      }
    });
    groundTexture.wrapS = groundTexture.wrapT = THREE.RepeatWrapping;
    groundTexture.repeat.set(9, 9);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(330, 56),
      new THREE.MeshStandardMaterial({ map: groundTexture, color: sceneStyle.ground, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
    world.add(ground);
    const apron = box(208, 0.7, 150, mat(0x8f979e, 1), 0, 0.35, 0);
    apron.castShadow = false;
    world.add(apron);
    const apronTrim = box(212, 0.34, 154, mat(model.accent, 0.7), 0, 0.17, 0);
    apronTrim.castShadow = false;
    world.add(apronTrim);
    // Strada ad anello e viali verso gli ingressi.
    const ringRoad = new THREE.Mesh(new THREE.RingGeometry(118, 132, 64), mat(0x3d454d, 1));
    ringRoad.rotation.x = -Math.PI / 2; ringRoad.scale.set(1.22, 0.86, 1);
    ringRoad.position.y = 0.12; ringRoad.receiveShadow = true;
    world.add(ringRoad);
    for (const [w, d, x, z] of [[150, 9, 0, 88], [150, 9, 0, -88], [9, 104, 116, 0], [9, 104, -116, 0]]) {
      const path = box(w, 0.3, d, mat(0xb9c0c6, 1), x, 0.15, z);
      path.castShadow = false;
      world.add(path);
    }

    // Campo con pattern, end zone e logo personalizzabili.
    const fieldTexture = canvasTexture(THREE, 1024, 576, (g, w, h) => {
      const greens = ['#2e8b3a', '#35a047'];
      if (appearance.fieldPattern === 'checker') {
        for (let y = 0; y < 6; y++) for (let x = 0; x < 10; x++) {
          g.fillStyle = greens[(x + y) % 2]; g.fillRect(x * w / 10, y * h / 6, w / 10, h / 6);
        }
      } else if (appearance.fieldPattern === 'horizontal') {
        for (let y = 0; y < 10; y++) { g.fillStyle = greens[y % 2]; g.fillRect(0, y * h / 10, w, h / 10); }
      } else {
        for (let x = 0; x < 10; x++) { g.fillStyle = greens[x % 2]; g.fillRect(x * w / 10, 0, w / 10, h); }
      }
      const homeKit = model.kitColors?.home;
      const alternateKit = model.kitColors?.alternate;
      const endA = appearance.endZones === 'neutral' ? '#31572c'
        : appearance.endZones === 'inverse'
          ? (alternateKit?.jersey ?? model.accent) : (homeKit?.jersey ?? model.color);
      const endB = appearance.endZones === 'neutral' ? '#31572c'
        : appearance.endZones === 'inverse'
          ? (homeKit?.jersey ?? model.color) : (alternateKit?.jersey ?? model.accent);
      g.fillStyle = endA; g.fillRect(0, 0, 104, h);
      g.fillStyle = endB; g.fillRect(w - 104, 0, 104, h);
      g.strokeStyle = 'rgba(255,255,255,.88)'; g.lineWidth = 4;
      for (let i = 1; i < 10; i++) {
        g.beginPath(); g.moveTo(i * w / 10, 0); g.lineTo(i * w / 10, h); g.stroke();
      }
      g.strokeStyle = '#ffffff'; g.lineWidth = 6; g.strokeRect(4, 4, w - 8, h - 8);
      // Hash marks e numeri delle yard, come un campo vero.
      g.fillStyle = 'rgba(255,255,255,.9)';
      for (let yard = 1; yard < 100; yard++) {
        const x = 104 + yard * (w - 208) / 100;
        const long = yard % 5 === 0;
        g.fillRect(x - 1.5, h * 0.40, 3, long ? 22 : 13);
        g.fillRect(x - 1.5, h * 0.60 - (long ? 22 : 13), 3, long ? 22 : 13);
        g.fillRect(x - 1.5, 8, 3, long ? 18 : 10);
        g.fillRect(x - 1.5, h - 8 - (long ? 18 : 10), 3, long ? 18 : 10);
      }
      g.font = '900 44px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const yardNumbers = [10, 20, 30, 40, 50, 40, 30, 20, 10];
      yardNumbers.forEach((number, i) => {
        const x = 104 + (i + 1) * (w - 208) / 10;
        g.fillText(String(number), x, h * 0.17);
        g.save(); g.translate(x, h * 0.83); g.rotate(Math.PI);
        g.fillText(String(number), 0, 0); g.restore();
      });
      g.fillStyle = 'rgba(255,255,255,.92)';
      g.font = '900 46px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const words = (model.wordmark ?? model.teamName).toUpperCase().split(' ');
      g.save(); g.translate(52, h / 2); g.rotate(-Math.PI / 2);
      g.fillText(words[0] ?? 'TANK', 0, 0, 500); g.restore();
      g.save(); g.translate(w - 52, h / 2); g.rotate(Math.PI / 2);
      g.fillText(words.slice(1).join(' ') || 'BOWL', 0, 0, 500); g.restore();
      if (appearance.midfieldLogo) {
        g.strokeStyle = model.accent; g.lineWidth = 8;
        g.beginPath(); g.arc(w / 2, h / 2, 76, 0, Math.PI * 2); g.stroke();
        g.font = '92px system-ui'; g.fillText(model.logo, w / 2, h / 2 - 8);
        // Monogramma identità sotto il logo, leggibile a centrocampo.
        g.fillStyle = model.kitColors?.home?.jersey ?? model.color;
        g.beginPath(); g.roundRect(w / 2 - 52, h / 2 + 34, 104, 44, 12); g.fill();
        g.strokeStyle = model.accent; g.lineWidth = 4; g.stroke();
        g.fillStyle = model.kitColors?.home?.number ?? '#ffffff';
        g.font = '900 32px system-ui';
        g.fillText(model.monogram ?? '', w / 2, h / 2 + 57);
      }
    });
    const field = new THREE.Mesh(new THREE.PlaneGeometry(108, 60),
      new THREE.MeshStandardMaterial({ map: fieldTexture, roughness: 1 }));
    field.rotation.x = -Math.PI / 2; field.position.y = 0.78; field.receiveShadow = true;
    world.add(field);

    // Pali da football americano, panchine e piloni d'angolo.
    const postMaterial = mat(0xffd21f, 0.4, { emissive: 0x8a6d00, emissiveIntensity: 0.35 });
    function addGoalpost(sign) {
      const group = new THREE.Group();
      const post = (w2, h2, d2, x, y, z) => group.add(box(w2, h2, d2, postMaterial, x, y, z));
      post(0.55, 7, 0.55, 0, 3.5, 0);
      post(0.55, 0.55, 11.4, 0, 7, 0);
      post(0.5, 8.5, 0.5, 0, 11.2, -5.45);
      post(0.5, 8.5, 0.5, 0, 11.2, 5.45);
      group.position.set(sign * 52.5, 0.7, 0);
      world.add(group);
    }
    addGoalpost(-1); addGoalpost(1);
    for (const side of [-1, 1]) {
      for (const benchX of [-26, 0, 26]) {
        world.add(box(17, 1.1, 2.2, mat(model.color, 0.7), benchX, 1.35, side * 31.4));
        world.add(box(17, 0.4, 3.4, mat(0xe8eef2, 0.6), benchX, 4.6, side * 33.2));
        for (const legX of [-7.5, 7.5]) {
          world.add(box(0.4, 3.8, 0.4, mat(0x9fb3bd, 0.45), benchX + legX, 2.6, side * 34.2));
        }
      }
      for (const cornerX of [-53.4, 53.4]) {
        world.add(box(1.1, 2.6, 1.1, mat(0xf26a21, 0.6), cornerX, 2, side * 29.4));
      }
    }
    // LED ribbon intorno al campo col nome squadra.
    const ribbonTexture = canvasTexture(THREE, 1024, 64, (g, w, h) => {
      g.fillStyle = '#0b1526'; g.fillRect(0, 0, w, h);
      g.fillStyle = model.accent; g.fillRect(0, 0, w, 5); g.fillRect(0, h - 5, w, 5);
      g.font = '900 36px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#ffffff';
      const ribbonWordmark = (model.wordmark ?? model.teamName).toUpperCase();
      g.fillText(`${model.monogram ?? model.logo} · ${ribbonWordmark} · TANK BOWL · ${model.monogram ?? model.logo} · ${ribbonWordmark} · TANK BOWL`, w / 2, h / 2 + 1, w - 24);
    });
    ribbonTexture.wrapS = THREE.RepeatWrapping;
    const ribbonMaterial = new THREE.MeshStandardMaterial({
      map: ribbonTexture, emissive: 0xffffff, emissiveMap: ribbonTexture,
      emissiveIntensity: appearance.scene === 'night' ? 0.95 : 0.45, roughness: 0.5,
    });
    const ledRibbon = new THREE.Group();
    for (const side of [-1, 1]) {
      ledRibbon.add(box(111.5, 2.3, 0.7, ribbonMaterial, 0, 1.9, side * 32.6));
      ledRibbon.add(box(0.7, 2.3, 65.9, ribbonMaterial, side * 55.9, 1.9, 0));
    }
    world.add(ledRibbon);

    // Motivo sedili a scala grande: deve leggersi dalla vista
    // iniziale. Bande e scacchi sono blocchi pieni nei colori
    // squadra; il gradiente cambia colore gradone per gradone
    // (seatMaterialFor), l'uniforme è il colore pieno. Il pubblico
    // è rado e piccolo: prima la texture era quasi tutta folla
    // beige e le quattro scelte sembravano identiche.
    const seatTexture = canvasTexture(THREE, 512, 128, (g, w, h) => {
      const primary = model.color; const accent = model.accent;
      if (appearance.seatPattern === 'stripes') {
        const bands = [[primary, 0.38], [accent, 0.12], [shade(primary, 1.35), 0.38], [accent, 0.12]];
        let bandX = 0;
        for (const [color, fraction] of bands) {
          g.fillStyle = color; g.fillRect(bandX, 0, w * fraction, h);
          bandX += w * fraction;
        }
      } else if (appearance.seatPattern === 'checker') {
        const cols = 8; const rows = 2;
        for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
          g.fillStyle = (x + y) % 2 ? accent : primary;
          g.fillRect(x * w / cols, y * h / rows, w / cols, h / rows);
        }
      } else if (appearance.seatPattern === 'gradient') {
        // Base quasi bianca: il colore lo dà il materiale per
        // gradone, qui restano solo file e sedili in grigio.
        g.fillStyle = '#e8ecee'; g.fillRect(0, 0, w, h);
      } else {
        g.fillStyle = primary; g.fillRect(0, 0, w, h);
      }
      // File di sedili: puntini scuri/chiarì regolari, sobri.
      for (let y = 0; y < 6; y++) for (let x = 0; x < 64; x++) {
        g.fillStyle = (x + y) % 2 ? 'rgba(0,0,0,.20)' : 'rgba(255,255,255,.20)';
        g.fillRect(x * 8 + 1.5, y * (h / 6) + 3, 5, h / 6 - 6);
      }
      if (appearance.seatPattern === 'uniform') {
        g.fillStyle = accent;
        for (let x = 4; x < 64; x += 16) g.fillRect(x * 8, 0, 7, h);
      }
      // Pubblico rado: teste e maglie casa/alternativa/neutre nelle
      // proporzioni del modello, densità dal comfort.
      const crowdMix = model.crowdKitMix ?? { home: 0.62, alternate: 0.16, neutral: 0.22 };
      const skinColors = ['#f2c9a0', '#c98d64', '#8a5a3b', '#e8b48c'];
      const neutralShirts = ['#ffffff', '#22303d', '#d64545', '#3b82c4'];
      const homeShirt = crowdMix.homeColors?.jersey ?? primary;
      const alternateShirt = crowdMix.alternateColors?.jersey ?? accent;
      const crowd = 130 + model.facilities.comfort * 55;
      for (let i = 0; i < crowd; i++) {
        const x = (i * 173 + ((i * i) % 47)) % w;
        const y = (i * 61 + ((i * 7) % 29)) % (h - 10);
        const bucket = ((i * 37 + ((i * i) % 13)) % 100) / 100;
        const shirt = bucket < crowdMix.home ? homeShirt
          : bucket < crowdMix.home + crowdMix.alternate ? alternateShirt
            : neutralShirts[i % neutralShirts.length];
        g.globalAlpha = 0.82;
        g.fillStyle = skinColors[i % skinColors.length];
        g.beginPath(); g.arc(x, y, 2.1, 0, Math.PI * 2); g.fill();
        g.fillStyle = shirt;
        g.fillRect(x - 2.4, y + 1.8, 4.8, 3.4);
        g.globalAlpha = 1;
      }
    });
    seatTexture.wrapS = seatTexture.wrapT = THREE.RepeatWrapping;
    // Materiale sedili per settore e gradone: ripetizione tarata
    // sulla lunghezza (bande/scacchi restano grandi anche sui
    // lati lunghi), scacchi sfalsati a gradoni alterni, gradiente
    // dal chiaro in basso allo scuro in alto.
    function seatMaterialFor(geo, stepIndex, steps) {
      const texture = seatTexture.clone();
      texture.needsUpdate = true;
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      if (appearance.seatPattern === 'stripes') {
        texture.repeat.set(Math.max(2, Math.round(geo.innerLength / 34)), 1);
      } else if (appearance.seatPattern === 'checker') {
        texture.repeat.set(Math.max(2, Math.round(geo.innerLength / 30)), 1);
        texture.offset.x = (stepIndex % 2) * 0.5 / texture.repeat.x;
      } else {
        texture.repeat.set(Math.max(3, Math.round(geo.innerLength / 18)), 1);
      }
      const material = new THREE.MeshStandardMaterial({
        map: texture, roughness: 0.92,
        emissive: new THREE.Color(model.color),
        emissiveIntensity: appearance.scene === 'night' ? 0.10 : 0.03,
      });
      if (appearance.seatPattern === 'gradient') {
        const f = steps <= 1 ? 0 : stepIndex / (steps - 1);
        material.color = new THREE.Color(shade(model.color, 1.55 - f * 0.95));
        material.emissive = new THREE.Color(shade(model.color, 1.2 - f * 0.7));
      }
      return material;
    }

    const facadeTexture = canvasTexture(THREE, 512, 256, (g, w, h) => {
      const styles = {
        classic: ['#b08968', '#8c6647'], modern: ['#35566b', '#20394a'],
        industrial: ['#3c4147', '#24282d'], futuristic: ['#dfe9ee', '#aebfca'],
      };
      const [base, dark] = styles[appearance.style] ?? styles.modern;
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      if (appearance.style === 'classic') {
        g.strokeStyle = 'rgba(70,45,28,.35)'; g.lineWidth = 2;
        for (let y = 0; y < h; y += 18) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
        g.fillStyle = 'rgba(45,32,24,.72)';
        for (let x = 24; x < w; x += 64) {
          g.beginPath(); g.arc(x + 18, 92, 18, Math.PI, 0); g.rect(x, 92, 36, 92); g.fill();
        }
      } else if (appearance.style === 'industrial') {
        g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 7;
        for (let x = -h; x < w; x += 72) {
          g.beginPath(); g.moveTo(x, h); g.lineTo(x + h, 0); g.stroke();
          g.beginPath(); g.moveTo(x, 0); g.lineTo(x + h, h); g.stroke();
        }
        g.fillStyle = 'rgba(255,210,120,.55)';
        for (let x = 18; x < w; x += 54) g.fillRect(x, 34, 34, 24);
      } else {
        const glass = g.createLinearGradient(0, 0, w, h);
        glass.addColorStop(0, 'rgba(190,230,245,.85)');
        glass.addColorStop(0.5, appearance.style === 'futuristic' ? 'rgba(255,255,255,.55)' : 'rgba(90,150,180,.65)');
        glass.addColorStop(1, dark);
        g.fillStyle = glass; g.fillRect(18, 28, w - 36, 150);
        g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 3;
        for (let x = 18; x <= w - 18; x += 42) { g.beginPath(); g.moveTo(x, 28); g.lineTo(x, 178); g.stroke(); }
        g.beginPath(); g.moveTo(18, 103); g.lineTo(w - 18, 103); g.stroke();
      }
      g.fillStyle = dark; g.fillRect(0, h - 42, w, 42);
      g.fillStyle = model.accent; g.fillRect(0, h - 52, w, 10);
    });
    facadeTexture.wrapS = facadeTexture.wrapT = THREE.RepeatWrapping;
    const facadeMaterial = new THREE.MeshStandardMaterial({ map: facadeTexture, roughness: 0.72 });
    const roofColors = {
      accent: model.accent, team: model.color, light: '#e8eef2', dark: '#26313a',
    };
    const roofTexture = canvasTexture(THREE, 512, 256, (g, w, h) => {
      g.fillStyle = roofColors[appearance.roofColor] ?? model.accent;
      g.fillRect(0, 0, w, h);
      const sheen = g.createLinearGradient(0, 0, 0, h);
      sheen.addColorStop(0, 'rgba(255,255,255,.38)');
      sheen.addColorStop(0.5, 'rgba(255,255,255,0)');
      sheen.addColorStop(1, 'rgba(0,0,0,.20)');
      g.fillStyle = sheen; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(30,45,60,.38)'; g.lineWidth = 3;
      for (let x = 0; x <= w; x += 42) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
      g.strokeStyle = 'rgba(30,45,60,.22)';
      for (let y = 0; y <= h; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
      g.fillStyle = model.accent; g.fillRect(0, h - 16, w, 16);
    });
    roofTexture.wrapS = roofTexture.wrapT = THREE.RepeatWrapping;
    roofTexture.repeat.set(3, 1);
    const roofMaterial = new THREE.MeshStandardMaterial({
      map: roofTexture, roughness: 0.46, metalness: 0.18, side: THREE.DoubleSide,
      emissive: new THREE.Color(appearance.style === 'futuristic' ? model.accent : '#000000'),
      emissiveIntensity: appearance.style === 'futuristic' ? 0.07 : 0,
    });
    const accentMaterial = mat(model.accent, 0.58);
    const teamMaterial = mat(model.color, 0.65);
    const paleMaterial = mat(0xf4f7f9, 0.45);
    const steelMaterial = mat(0x9fb3bd, 0.45);

    // Prisma planimetrico: poligono XZ estruso tra due quote
    // (anche variabili per vertice, per i tetti in pendenza).
    // Materiali: [sopra, lati, fronte] — il fronte è il primo
    // lato del poligono, cioè il bordo verso il campo.
    function polygonPrism(points, topY, bottomY, materials, topUvs = null) {
      const tops = Array.isArray(topY) ? topY : points.map(() => topY);
      const bottoms = Array.isArray(bottomY) ? bottomY : points.map(() => bottomY);
      const uvs = topUvs ?? points.map(([x, z]) => [x / 30, z / 30]);
      const order = points.map((_, i) => i);
      // Normale di Newell: se guarda in giù, inverti l'ordine.
      let ny = 0;
      points.forEach(([x, z], i) => {
        const [nx, nz] = points[(i + 1) % points.length];
        ny += z * nx - x * nz;
      });
      if (ny < 0) order.reverse();
      const positions = []; const uvList = [];
      const geometry = new THREE.BufferGeometry();
      const push = (point, y, uv) => { positions.push(point[0], y, point[1]); uvList.push(uv[0], uv[1]); };
      // Sopra: triangolazione a ventaglio (poligoni convessi).
      for (let i = 1; i < order.length - 1; i++) {
        for (const index of [order[0], order[i], order[i + 1]]) {
          push(points[index], tops[index], uvs[index]);
        }
      }
      geometry.addGroup(0, (order.length - 2) * 3, 0);
      let start = (order.length - 2) * 3;
      // Lati: facciata, con il fronte (primo lato originale) a parte.
      for (let i = 0; i < order.length; i++) {
        const a = order[i]; const b = order[(i + 1) % order.length];
        const edgeLength = Math.hypot(points[b][0] - points[a][0], points[b][1] - points[a][1]);
        const quad = [
          [a, bottoms[a], [0, bottoms[a] / 16]],
          [b, bottoms[b], [edgeLength / 16, bottoms[b] / 16]],
          [b, tops[b], [edgeLength / 16, tops[b] / 16]],
          [a, bottoms[a], [0, bottoms[a] / 16]],
          [b, tops[b], [edgeLength / 16, tops[b] / 16]],
          [a, tops[a], [0, tops[a] / 16]],
        ];
        for (const [index, y, uv] of quad) push(points[index], y, uv);
        const isFront = (a === 0 && b === 1) || (a === 1 && b === 0);
        geometry.addGroup(start, 6, isFront && materials[2] ? 2 : 1);
        start += 6;
      }
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvList, 2));
      geometry.computeVertexNormals();
      const mesh = new THREE.Mesh(geometry, materials);
      mesh.castShadow = true; mesh.receiveShadow = true;
      return mesh;
    }

    function cylinderBetween(a, b, radius, material) {
      const from = new THREE.Vector3(...a);
      const to = new THREE.Vector3(...b);
      const direction = to.clone().sub(from);
      const length = direction.length() || 0.001;
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius, length, 8), material,
      );
      mesh.position.copy(from).add(to).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0), direction.normalize(),
      );
      mesh.castShadow = true; mesh.receiveShadow = true;
      return mesh;
    }

    const yawOutward = (geo) => Math.atan2(geo.outward[0], geo.outward[1]);
    const edgeYaw = (a, b) => Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
    const offsetPoint = (point, geo, amount) => [
      point[0] + geo.outward[0] * amount,
      point[1] + geo.outward[1] * amount,
    ];
    const point3 = (geo, u, f, y, offset = 0) => {
      const [x, z] = offsetPoint(geo.pointAt(u, f), geo, offset);
      return [x, y, z];
    };
    function orientedBox(width, height, depth, material, center, yaw) {
      const mesh = box(width, height, depth, material, center[0], center[1], center[2]);
      mesh.rotation.y = yaw;
      return mesh;
    }

    function textPlane(text, width, height, { bg = '#10233f', fg = '#ffffff', sub = '' } = {}) {
      const texture = canvasTexture(THREE, 1024, Math.round(1024 * height / width), (g, w, h) => {
        g.fillStyle = bg; g.fillRect(0, 0, w, h);
        g.strokeStyle = model.accent; g.lineWidth = 14; g.strokeRect(8, 8, w - 16, h - 16);
        g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.font = `900 ${sub ? h * 0.34 : h * 0.42}px system-ui`;
        g.fillText(text.toUpperCase(), w / 2, sub ? h * 0.38 : h / 2, w - 70);
        if (sub) {
          g.font = `700 ${h * 0.2}px system-ui`;
          g.fillStyle = model.accent;
          g.fillText(sub.toUpperCase(), w / 2, h * 0.72, w - 70);
        }
      });
      return new THREE.Mesh(new THREE.PlaneGeometry(width, height),
        new THREE.MeshStandardMaterial({
          map: texture, emissive: 0xffffff, emissiveMap: texture,
          emissiveIntensity: appearance.scene === 'night' ? 0.75 : 0.28, roughness: 0.5,
        }));
    }

    // ---------- Tribune sul catino ottagonale ----------
    // Ogni settore è un trapezio che condivide i confini coi
    // vicini (stadiumSectorGeometry): niente rettangoli diagonali
    // sovrapposti agli angoli, niente buchi tra lati e angoli.
    // Altezze diverse = gradino sul confine, chiuso da corrimano
    // inclinato e pilastri; settore vuoto = piazza finita.
    const sectorGeometries = stadiumSectorGeometry(model.sectors);
    const trimMaterial = appearance.style === 'classic' ? mat(0x8c6647, 0.65)
      : appearance.style === 'industrial' ? mat(0x24282d, 0.55)
        : appearance.style === 'futuristic'
          ? mat(model.accent, 0.4, { emissive: new THREE.Color(model.accent), emissiveIntensity: 0.45 })
          : steelMaterial;
    const pavingMaterial = mat(0xa9b2b9, 1);
    const pavingSideMaterial = mat(0x78838c, 1);
    const hedgeMaterial = mat(0x2f7a3d, 1);

    function addOutline(group, geo, height) {
      const points = geo.plaza ?? geo.footprint;
      const positions = [];
      const top = height + 3;
      points.forEach((point, i) => {
        const next = points[(i + 1) % points.length];
        positions.push(point[0], 0.4, point[1], next[0], 0.4, next[1]);
        positions.push(point[0], top, point[1], next[0], top, next[1]);
        positions.push(point[0], 0.4, point[1], point[0], top, point[1]);
      });
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      group.add(new THREE.LineSegments(
        geometry, new THREE.LineBasicMaterial({ color: model.accent }),
      ));
    }

    function addScaffolding(group, geo, height) {
      const scaffoldMaterial = mat(0xd7dee3, 0.45);
      const poles = [];
      for (let i = 0; i <= 6; i++) {
        const base = point3(geo, i / 6, 1, 0, 3);
        poles.push(base);
        group.add(cylinderBetween(base, [base[0], height + 3, base[2]], 0.24, scaffoldMaterial));
      }
      const levels = Math.max(2, Math.round(height / 7));
      for (let level = 1; level <= levels; level++) {
        const y = level * (height + 2) / levels;
        for (let i = 0; i < poles.length - 1; i++) {
          group.add(cylinderBetween(
            [poles[i][0], y, poles[i][2]], [poles[i + 1][0], y, poles[i + 1][2]],
            0.2, scaffoldMaterial,
          ));
        }
      }
      const fenceCenter = point3(geo, 0.5, 1, 1.2, 6);
      group.add(orientedBox(geo.outerLength, 2.4, 0.35, mat(0xf59e0b, 0.7),
        fenceCenter, edgeYaw(geo.outerA, geo.outerB)));
    }

    function addPlaza(sector, geo, group) {
      const points = geo.plaza ?? geo.footprint;
      const plaza = polygonPrism(points, 0.55, 0, [pavingMaterial, pavingSideMaterial]);
      plaza.castShadow = false;
      group.add(plaza);
      const plazaCentroid = points.reduce((acc, [x, z]) => [acc[0] + x / points.length, acc[1] + z / points.length], [0, 0]);
      const inset = points.map(([x, z]) => [
        plazaCentroid[0] + (x - plazaCentroid[0]) * 0.8,
        plazaCentroid[1] + (z - plazaCentroid[1]) * 0.8,
      ]);
      const insetMesh = polygonPrism(inset, 0.66, 0.55,
        [mat(0xc3ccd2, 1), accentMaterial]);
      insetMesh.castShadow = false;
      group.add(insetMesh);
      // Bordo accent e fioriere/alberi allineati al perimetro:
      // l'angolo vuoto si legge come piazza, non come cantiere.
      points.forEach((point, i) => {
        const next = points[(i + 1) % points.length];
        group.add(cylinderBetween(
          [point[0], 0.72, point[1]], [next[0], 0.72, next[1]], 0.17, accentMaterial,
        ));
      });
      const centroid = points.reduce((acc, [x, z]) => [acc[0] + x / points.length, acc[1] + z / points.length], [0, 0]);
      const planterAt = (x, z, radius = 2.3) => {
        const pot = new THREE.Mesh(
          new THREE.CylinderGeometry(radius, radius * 0.86, 1.15, 14), pavingSideMaterial,
        );
        pot.position.set(x, 1.05, z); pot.castShadow = true; pot.receiveShadow = true;
        const green = new THREE.Mesh(
          new THREE.SphereGeometry(radius * 0.92, 12, 9), hedgeMaterial,
        );
        green.scale.y = 0.62; green.position.set(x, 1.95, z); green.castShadow = true;
        group.add(pot, green);
      };
      if (geo.plaza) {
        planterAt(centroid[0], centroid[1], 4.1);
        const outerCorner = points.reduce((best, point) => (
          Math.hypot(point[0], point[1]) > Math.hypot(best[0], best[1]) ? point : best
        ), points[0]);
        planterAt(
          centroid[0] + (outerCorner[0] - centroid[0]) * 0.62,
          centroid[1] + (outerCorner[1] - centroid[1]) * 0.62, 1.9,
        );
      } else {
        const hedgeCenter = point3(geo, 0.5, 0.03, 0.95);
        group.add(orientedBox(geo.innerLength, 1.15, 1.15, hedgeMaterial,
          hedgeCenter, yawOutward(geo)));
        for (const u of [0.16, 0.5, 0.84]) {
          const [x, , z] = point3(geo, u, 0.78, 0);
          planterAt(x, z, 2.5);
        }
      }
      if (sector.changed) addOutline(group, geo, 6);
      return group;
    }

    function addStand(sector) {
      const geo = sectorGeometries.get(sector.id);
      const group = new THREE.Group();
      world.add(group);
      if (sector.type === 'none') return addPlaza(sector, geo, group);
      const height = sector.height;
      const depth = sector.depth;
      const steps = sector.type === 'triple' ? 11 : sector.type === 'double' ? 8 : 6;
      const riserMaterial = mat(0x8b98a1, 0.92);
      for (let i = 0; i < steps; i++) {
        const f0 = i / steps; const f1 = (i + 1) / steps;
        const top = 2.5 + (height - 2.5) * (i + 1) / steps;
        const strip = [
          geo.pointAt(0, f0), geo.pointAt(1, f0),
          geo.pointAt(1, f1), geo.pointAt(0, f1),
        ];
        group.add(polygonPrism(strip, top, 0,
          [seatMaterialFor(geo, i, steps), facadeMaterial, riserMaterial],
          [[0, 0], [1, 0], [1, 1], [0, 1]]));
        const aisles = Math.max(2, Math.round(geo.innerLength / 24));
        for (let a = 1; a < aisles; a++) {
          const center = point3(geo, a / aisles, (f0 + f1) / 2, top + 0.14);
          group.add(orientedBox(1.0, 0.16, depth / steps + 0.22,
            mat(0x5b6871, 0.95), center, yawOutward(geo)));
        }
      }
      // Corrimano inclinato e pilastri sui confini: il gradino tra
      // settori di altezza diversa è chiuso e leggibile.
      for (const u of [0, 1]) {
        group.add(cylinderBetween(
          point3(geo, u, 0, 2.6), point3(geo, u, 1, height + 0.45), 0.3, trimMaterial,
        ));
        for (const f of [0, 1]) {
          const base = point3(geo, u, f, 0);
          const topY = f === 0 ? 3.4 : height + 0.9;
          group.add(cylinderBetween(base, [base[0], topY, base[2]], 0.36, trimMaterial));
        }
      }
      const innerWallCenter = point3(geo, 0.5, 0, 1.2, -0.55);
      group.add(orientedBox(geo.innerLength, 2.4, 0.8, accentMaterial,
        innerWallCenter, yawOutward(geo)));
      // Fascia, alette e ingressi sulla facciata esterna.
      const bandCenter = point3(geo, 0.5, 1, height * 0.68, 0.65);
      group.add(orientedBox(geo.outerLength, Math.max(1.2, height * 0.1), 0.55,
        accentMaterial, bandCenter, edgeYaw(geo.outerA, geo.outerB)));
      const fins = Math.max(4, Math.round(geo.outerLength / 11));
      for (let i = 0; i <= fins; i++) {
        const center = point3(geo, i / fins, 1, height * 0.47, 0.55);
        group.add(orientedBox(0.85, height * 0.94, 0.85, trimMaterial,
          center, yawOutward(geo)));
      }
      const entrances = sector.kind === 'corner' ? 1 : 3;
      for (let i = 0; i < entrances; i++) {
        const u = entrances === 1 ? 0.5 : 0.2 + i * 0.3;
        const door = point3(geo, u, 1, 3.2, 0.78);
        group.add(orientedBox(9.5, 6.4, 0.7, mat(0x14202c, 0.5, {
          emissive: appearance.scene === 'night' ? 0xffd98a : 0x000000,
          emissiveIntensity: 0.55,
        }), door, yawOutward(geo)));
        const canopy = orientedBox(12, 0.55, 3.6, accentMaterial,
          point3(geo, u, 1, 7.1, 2), yawOutward(geo));
        canopy.rotateX(0.16);
        group.add(canopy);
      }
      // Fasce hospitality/skybox e box VIP lungo il gradone.
      const hospitalityLevels = sector.type === 'triple' ? [0.4, 0.66]
        : sector.type === 'double' ? [0.56] : [];
      for (const level of hospitalityLevels) {
        const a = geo.pointAt(0, level); const b = geo.pointAt(1, level);
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        group.add(orientedBox(length, 2.3, 0.65, paleMaterial,
          point3(geo, 0.5, level, height * level), edgeYaw(a, b)));
        group.add(orientedBox(length * 0.96, 1.25, 0.3, mat(0x9fd3e8, 0.25),
          point3(geo, 0.5, level, height * level, -0.42), edgeYaw(a, b)));
      }
      if (sector.services.includes('vip')) {
        const level = sector.type === 'triple' ? 0.66 : 0.56;
        const vipY = height * level;
        const a = geo.pointAt(0, level); const b = geo.pointAt(1, level);
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const vipGlass = orientedBox(length * 0.94, 3.1, 0.5, mat(0xffb84d, 0.22, {
          emissive: 0xff9a1f,
          emissiveIntensity: appearance.scene === 'night' ? 1.15 : 0.55,
        }), point3(geo, 0.5, level, vipY, -0.85), edgeYaw(a, b));
        group.add(vipGlass);
        for (const dy of [1.75, -1.75]) {
          group.add(orientedBox(length * 0.96, 0.45, 0.62, accentMaterial,
            point3(geo, 0.5, level, vipY + dy, -0.85), edgeYaw(a, b)));
        }
        const mullions = Math.max(4, Math.round(length / 9));
        for (let i = 0; i <= mullions; i++) {
          const u = 0.03 + 0.94 * i / mullions;
          group.add(orientedBox(0.5, 3.1, 0.58, mat(0x3a2a18, 0.5),
            point3(geo, u, level, vipY, -0.85), yawOutward(geo)));
        }
        const vipSign = textPlane('Box VIP', Math.min(32, length * 0.62), 3.1, {
          bg: '#5b2d04', fg: '#ffd98a',
        });
        const signPos = point3(geo, 0.5, level, vipY, -1.3);
        vipSign.position.set(...signPos);
        vipSign.rotation.y = Math.atan2(-geo.outward[0], -geo.outward[1]);
        group.add(vipSign);
      }
      // Colonne e tiranti del tetto, radiali sul settore.
      if (['covered', 'double', 'triple'].includes(sector.type)) {
        for (const u of [0.06, 0.28, 0.5, 0.72, 0.94]) {
          const base = point3(geo, u, 0.97, 0);
          group.add(cylinderBetween(base, [base[0], height + 3.4, base[2]], 0.42, trimMaterial));
          group.add(cylinderBetween(
            point3(geo, u, 0.16, height + 2.15),
            point3(geo, u, 0.99, height + 3.75), 0.26, trimMaterial,
          ));
        }
      }
      // Insegne servizi sulla facciata esterna.
      sector.services.forEach((serviceId, index) => {
        const sign = SERVICE_SIGN[serviceId];
        if (!sign) return;
        const texture = canvasTexture(THREE, 128, 128, (g, w, h) => {
          g.fillStyle = sign.color; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 22); g.fill();
          g.font = '68px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
          g.fillText(sign.icon, w / 2, h / 2 + 3);
        });
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 5.4),
          new THREE.MeshStandardMaterial({ map: texture, transparent: true, roughness: 0.55 }));
        const u = 0.5 + (index - (sector.services.length - 1) / 2) * 9 / Math.max(geo.innerLength, 20);
        const pos = point3(geo, Math.max(0.08, Math.min(0.92, u)), 1,
          Math.max(4.5, height * 0.36), 1.08);
        plane.position.set(...pos);
        plane.rotation.y = yawOutward(geo);
        group.add(plane);
        const awning = orientedBox(7, 0.45, 2.4, mat(sign.color, 0.65),
          point3(geo, Math.max(0.08, Math.min(0.92, u)), 1,
            Math.max(2.6, height * 0.36 - 3.4), 1.55), yawOutward(geo));
        awning.rotateX(-0.28);
        group.add(awning);
      });
      if (sector.id === 'sud') {
        const sign = textPlane(model.name, Math.min(76, geo.outerLength * 0.72), 7.5, {
          bg: shade(model.color, 0.72), sub: `${model.monogram ?? ''} · ${model.wordmark ?? model.teamName}`,
        });
        sign.position.set(...point3(geo, 0.5, 1, height * 0.86, 1.15));
        sign.rotation.y = yawOutward(geo);
        group.add(sign);
      }
      if (sector.kind === 'corner' && sector.type === 'triple') {
        const base = point3(geo, 0.5, 1, 0, 1.4);
        group.add(cylinderBetween(base, [base[0], height + 9, base[2]], 1.05, trimMaterial));
        const cap = orientedBox(3.4, 1.1, 3.4, accentMaterial,
          [base[0], height + 9.4, base[2]], yawOutward(geo));
        group.add(cap);
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.95, 12, 9),
          new THREE.MeshStandardMaterial({
            color: 0xfff6d8, emissive: 0xffeeb8,
            emissiveIntensity: appearance.scene === 'night' ? 2.4 : 0.8, roughness: 0.4,
          }));
        beacon.position.set(base[0], height + 10.6, base[2]);
        group.add(beacon);
      }
      if (sector.changed) {
        addOutline(group, geo, height);
        if (model.project && !model.draft) addScaffolding(group, geo, height);
      }
      return group;
    }

    const standGroups = new Map(model.sectors.map((sector) => [sector.id, addStand(sector)]));

    // ---------- Copertura: rettangolare o curva ----------
    // Una lastra per settore sullo stesso trapezio della tribuna:
    // i tetti adiacenti condividono il confine, quelli di altezza
    // diversa hanno fascia e scossalina sul gradino, nessun tetto
    // fluttua sopra un angolo scoperto. Rettangolare: l'angolo
    // chiude squadrato all'esterno; curvo: lastra curva raccordata
    // ai tetti laterali sugli stessi vertici e confini condivisi.
    function addRoofs() {
      const curved = appearance.roofShape === 'curved';
      const roofed = (sector) => ['covered', 'double', 'triple'].includes(sector?.type);
      const lampMaterial = new THREE.MeshStandardMaterial({
        color: 0xfff6d8, emissive: 0xffeeb8,
        emissiveIntensity: appearance.scene === 'night' ? 2.2 : 0.7, roughness: 0.4,
      });
      const ledMaterial = new THREE.MeshStandardMaterial({
        color: 0xfff6d8, emissive: new THREE.Color(model.accent),
        emissiveIntensity: appearance.scene === 'night' ? 1.7 : 0.9, roughness: 0.4,
      });
      const fasciaMaterial = appearance.style === 'industrial'
        ? mat(0x24282d, 0.55) : accentMaterial;

      function roofEdgeDetails(sector, geo, innerA, innerB, yInner, yOuter) {
        groupRoof.add(cylinderBetween(
          [innerA[0], yInner - 0.55, innerA[1]],
          [innerB[0], yInner - 0.55, innerB[1]], 0.42, accentMaterial,
        ));
        if (model.roof) {
          const ledA = offsetPoint(innerA, geo, -0.6);
          const ledB = offsetPoint(innerB, geo, -0.6);
          const led = cylinderBetween(
            [ledA[0], yInner - 1.4, ledA[1]], [ledB[0], yInner - 1.4, ledB[1]],
            0.2, ledMaterial,
          );
          led.castShadow = false;
          groupRoof.add(led);
        }
        const lamps = Math.max(2, Math.round(geo.innerLength / 13));
        for (let i = 0; i <= lamps; i++) {
          const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), lampMaterial);
          lamp.position.set(
            innerA[0] + (innerB[0] - innerA[0]) * i / lamps, yInner - 1.35,
            innerA[1] + (innerB[1] - innerA[1]) * i / lamps,
          );
          groupRoof.add(lamp);
        }
        // Scossaline sui confini laterali del tetto.
        for (const u of [0, 1]) {
          groupRoof.add(cylinderBetween(
            point3(geo, u, 0.16, yInner + 0.3),
            point3(geo, u, 1.03, yOuter + 0.3), 0.34, trimMaterial,
          ));
        }
        void sector;
      }

      const groupRoof = new THREE.Group();
      world.add(groupRoof);

      function roofCurvedCorner(sector, geo, yInner, yOuter) {
        // Lastra curva tra gli stessi vertici dei tetti laterali:
        // confini laterali condivisi, tangenti continue, spigolo
        // esterno arrotondato pieno. Fasce accent su bordo interno,
        // esterno e lati liberi (vicino scoperto o più basso).
        const { inner, outer } = curvedCornerRoofPoints(geo);
        const segments = inner.length - 1;
        const top = (point, y) => [point[0], y, point[1]];
        const sheet = []; const sheetUvs = []; const fascia = [];
        const push = (list, uvs, vertex, u, v) => {
          list.push(...vertex); if (uvs) uvs.push(u, v);
        };
        const quad = (list, uvs, a, b, c, d, ua, ub) => {
          push(list, uvs, a, ua, 0); push(list, uvs, b, ub, 0); push(list, uvs, c, ub, 1);
          push(list, uvs, a, ua, 0); push(list, uvs, c, ub, 1); push(list, uvs, d, ua, 1);
        };
        for (let i = 0; i < segments; i++) {
          const u0 = i / segments * 2; const u1 = (i + 1) / segments * 2;
          quad(sheet, sheetUvs, top(inner[i], yInner), top(inner[i + 1], yInner),
            top(outer[i + 1], yOuter), top(outer[i], yOuter), u0, u1);
          quad(sheet, sheetUvs, top(inner[i + 1], yInner - 0.55), top(inner[i], yInner - 0.55),
            top(outer[i], yOuter - 0.55), top(outer[i + 1], yOuter - 0.55), u0, u1);
          quad(fascia, null, top(inner[i + 1], yInner - 0.55), top(inner[i + 1], yInner),
            top(inner[i], yInner), top(inner[i], yInner - 0.55), u0, u1);
          quad(fascia, null, top(outer[i], yOuter - 0.55), top(outer[i], yOuter),
            top(outer[i + 1], yOuter), top(outer[i + 1], yOuter - 0.55), u0, u1);
        }
        for (const i of [0, segments]) {
          const flip = i === 0;
          const a = top(inner[i], yInner); const b = top(outer[i], yOuter);
          const c = top(outer[i], yOuter - 0.55); const d = top(inner[i], yInner - 0.55);
          if (flip) quad(fascia, null, b, a, d, c, 0, 1);
          else quad(fascia, null, a, b, c, d, 0, 1);
        }
        const sheetGeometry = new THREE.BufferGeometry();
        sheetGeometry.setAttribute('position', new THREE.Float32BufferAttribute(sheet, 3));
        sheetGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(sheetUvs, 2));
        sheetGeometry.computeVertexNormals();
        const mesh = new THREE.Mesh(sheetGeometry, roofMaterial);
        mesh.castShadow = true; mesh.receiveShadow = true;
        groupRoof.add(mesh);
        const fasciaGeometry = new THREE.BufferGeometry();
        fasciaGeometry.setAttribute('position', new THREE.Float32BufferAttribute(fascia, 3));
        fasciaGeometry.computeVertexNormals();
        const fasciaMesh = new THREE.Mesh(fasciaGeometry, fasciaMaterial);
        fasciaMesh.castShadow = true; fasciaMesh.receiveShadow = true;
        groupRoof.add(fasciaMesh);
        // Nervature radiali sulla curva, bordo interno accent con
        // LED e lampade come sui lati, scossaline sui confini.
        for (let i = 0; i <= 5; i++) {
          const index = Math.round(i * segments / 5);
          groupRoof.add(cylinderBetween(
            top(inner[index], yInner + 0.32), top(outer[index], yOuter + 0.32),
            0.18, trimMaterial,
          ));
        }
        const center = [Math.sign(geo.outward[0]) * 42, Math.sign(geo.outward[1]) * 18];
        const towardField = (point, amount) => {
          const dx = center[0] - point[0]; const dz = center[1] - point[1];
          const length = Math.hypot(dx, dz) || 1;
          return [point[0] + dx / length * amount, point[1] + dz / length * amount];
        };
        for (let i = 0; i < segments; i++) {
          groupRoof.add(cylinderBetween(
            top(inner[i], yInner - 0.55), top(inner[i + 1], yInner - 0.55),
            0.42, accentMaterial,
          ));
          if (model.roof) {
            const led = cylinderBetween(
              top(towardField(inner[i], 0.6), yInner - 1.4),
              top(towardField(inner[i + 1], 0.6), yInner - 1.4),
              0.2, ledMaterial,
            );
            led.castShadow = false;
            groupRoof.add(led);
          }
        }
        for (let i = 0; i <= 4; i++) {
          const index = Math.round(i * segments / 4);
          const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), lampMaterial);
          lamp.position.set(...top(inner[index], yInner - 1.35));
          groupRoof.add(lamp);
        }
        for (const u of [0, 1]) {
          groupRoof.add(cylinderBetween(
            point3(geo, u, 0.16, yInner + 0.3),
            point3(geo, u, 1.03, yOuter + 0.3), 0.34, trimMaterial,
          ));
        }
        void sector;
      }

      for (const sector of model.sectors) {
        if (!roofed(sector)) continue;
        const geo = sectorGeometries.get(sector.id);
        const yInner = sector.height + 2.3;
        const yOuter = sector.height + 3.9;
        if (sector.kind === 'corner' && curved) {
          roofCurvedCorner(sector, geo, yInner, yOuter);
          continue;
        }
        const innerA = geo.pointAt(0, 0.16);
        const innerB = geo.pointAt(1, 0.16);
        const outerB = geo.pointAt(1, 1.03);
        const outerA = geo.pointAt(0, 1.03);
        let points = [innerA, innerB, outerB, outerA];
        let tops = [yInner, yInner, yOuter, yOuter];
        let topUvs = [[0, 0], [1, 0], [1, 1], [0, 1]];
        if (sector.kind === 'corner') {
          // Rettangolare: spigolo esterno squadrato tra i due
          // confini condivisi coi lati, senza sovrapporli.
          const sx = Math.sign(geo.outward[0]); const sz = Math.sign(geo.outward[1]);
          const square = [sx * (56 + sector.depth * 1.03), sz * (32 + sector.depth * 1.03)];
          points = [innerA, innerB, outerB, square, outerA];
          tops = [yInner, yInner, yOuter, yOuter, yOuter];
          topUvs = [[0, 0], [1, 0], [1, 1], [0.5, 1.15], [0, 1]];
        }
        groupRoof.add(polygonPrism(points, tops, tops.map((y) => y - 0.55),
          [roofMaterial, fasciaMaterial], topUvs));
        const ribs = Math.max(2, Math.round(geo.innerLength / 13));
        for (let i = 0; i <= ribs; i++) {
          const u = i / ribs;
          groupRoof.add(cylinderBetween(
            point3(geo, u, 0.16, yInner + 0.32),
            point3(geo, u, 1.03, yOuter + 0.32), 0.18, trimMaterial,
          ));
        }
        roofEdgeDetails(sector, geo, innerA, innerB, yInner, yOuter);
      }
    }
    addRoofs();

    // Bacheca in tribuna: banner titoli e maglie/numeri ritirati
    // appesi sotto il bordo della tribuna (o del tetto, se c'è),
    // colori kit casa. Al massimo 6 titoli recenti + 4 ritirati in
    // 3D per restare leggibili e leggeri: la card Bacheca li elenca
    // tutti. Senza tribune, un telaio dietro il campo li regge.
    function addTrophyBanners() {
      const titles = (model.titles ?? []).slice(-6);
      const retired = (model.retiredNumbers ?? []).slice(0, 4);
      if (!titles.length && !retired.length) return;
      const homeColors = model.kitColors?.home ?? {};
      const jersey = homeColors.jersey ?? model.color;
      const trim = homeColors.trim ?? model.accent;
      const numberColor = homeColors.number ?? '#ffffff';
      const bannerTexture = (draw) => canvasTexture(THREE, 256, 320, draw);
      const titlePlane = (title) => new THREE.Mesh(
        new THREE.PlaneGeometry(6.6, 8.25),
        new THREE.MeshStandardMaterial({
          map: bannerTexture((g, w, h) => {
            g.fillStyle = jersey; g.fillRect(0, 0, w, h);
            g.strokeStyle = trim; g.lineWidth = 14; g.strokeRect(10, 10, w - 20, h - 20);
            g.fillStyle = numberColor; g.textAlign = 'center'; g.textBaseline = 'middle';
            g.font = '900 34px system-ui'; g.fillText(model.monogram ?? '', w / 2, 46);
            g.font = '64px system-ui'; g.fillText('🏆', w / 2, 112);
            g.font = '900 40px system-ui'; g.fillText(translateText('CAMPIONI', getCurrentLanguage()), w / 2, 176, w - 36);
            g.font = '900 58px system-ui'; g.fillText(String(title.season), w / 2, 236);
            if (title.opponentName) {
              g.font = '700 21px system-ui';
              g.fillText(`vs ${title.opponentName}${title.score ? ` ${title.score}` : ''}`, w / 2, 286, w - 32);
            }
          }),
          emissive: 0xffffff, roughness: 0.6, side: THREE.DoubleSide,
        }),
      );
      const retiredPlane = (entry) => new THREE.Mesh(
        new THREE.PlaneGeometry(6.6, 8.25),
        new THREE.MeshStandardMaterial({
          map: bannerTexture((g, w, h) => {
            g.clearRect(0, 0, w, h);
            g.beginPath();
            g.moveTo(82, 34); g.quadraticCurveTo(128, 58, 174, 34);
            g.lineTo(222, 84); g.lineTo(186, 112); g.lineTo(186, 292);
            g.lineTo(70, 292); g.lineTo(70, 112); g.lineTo(34, 84);
            g.closePath();
            g.fillStyle = jersey; g.fill();
            g.strokeStyle = trim; g.lineWidth = 8; g.stroke();
            g.fillStyle = numberColor; g.textAlign = 'center'; g.textBaseline = 'middle';
            const surname = String(entry.playerName ?? '').split(' ').at(-1)?.toUpperCase() ?? '';
            if (surname) {
              g.font = '900 25px system-ui'; g.fillText(surname, w / 2, 96, 104);
            }
            g.font = '900 92px system-ui'; g.fillText(String(entry.number), w / 2, 182);
            g.font = '800 22px system-ui';
            g.fillText(entry.season ? `${translateText('RITIRATO', getCurrentLanguage())} ${entry.season}` : translateText('RITIRATO', getCurrentLanguage()), w / 2, 262, 108);
          }),
          transparent: true, emissive: 0xffffff, roughness: 0.6,
          side: THREE.DoubleSide,
        }),
      );
      const items = [
        ...titles.map((title) => ({ plane: titlePlane(title), name: `banner-titolo-${title.season}` })),
        ...retired.map((entry) => ({ plane: retiredPlane(entry), name: `maglia-ritirata-${entry.number}` })),
      ];
      // EmissiveMap = stessa texture: leggibili anche di notte.
      for (const item of items) {
        item.plane.material.emissiveMap = item.plane.material.map;
        item.plane.material.emissiveIntensity = appearance.scene === 'night' ? 0.55 : 0.18;
        item.plane.name = item.name;
      }
      const sides = ['nord', 'sud', 'est', 'ovest']
        .map((id) => model.sectors.find((sector) => sector.id === id))
        .filter((sector) => sector && sector.type !== 'none');
      const host = sides.find((sector) => sector.id === 'nord')
        ?? [...sides].sort((a, b) => b.height - a.height)[0] ?? null;
      const group = new THREE.Group();
      group.name = 'bacheca-banner';
      const rodMaterial = mat(0x9fb3bd, 0.45);
      const length = host ? sectorGeometries.get(host.id).innerLength : 112;
      const spacing = Math.min(9.2, (length - 10) / Math.max(1, items.length));
      const scale = Math.min(1, spacing / 8.4);
      const topY = host ? host.height + 2.1 : 15.5;
      const centerY = topY - 4.125 * scale;
      const inward = host ? (host.id === 'nord' || host.id === 'sud'
        ? 34.6 + host.depth * 0.08 : 58.6 + host.depth * 0.08) : 38;
      items.forEach((item, index) => {
        const offset = (index - (items.length - 1) / 2) * spacing;
        item.plane.scale.setScalar(scale);
        if (!host || host.id === 'nord') item.plane.position.set(offset, centerY, -inward);
        else if (host.id === 'sud') {
          item.plane.position.set(-offset, centerY, inward);
          item.plane.rotation.y = Math.PI;
        } else if (host.id === 'est') {
          item.plane.position.set(inward, centerY, -offset);
          item.plane.rotation.y = -Math.PI / 2;
        } else {
          item.plane.position.set(-inward, centerY, offset);
          item.plane.rotation.y = Math.PI / 2;
        }
        group.add(item.plane);
        const rod = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.14, 1.8, 6), rodMaterial,
        );
        rod.position.copy(item.plane.position);
        rod.position.y = topY + 0.7;
        group.add(rod);
      });
      if (!host) {
        // Telaio: barra e due pali dietro il campo.
        const bar = box(items.length * spacing + 6, 0.45, 0.45, rodMaterial, 0, topY + 1.5, -inward);
        group.add(bar);
        for (const side of [-1, 1]) {
          group.add(box(0.6, topY + 1.5, 0.6, rodMaterial,
            side * (items.length * spacing / 2 + 3), (topY + 1.5) / 2, -inward));
        }
      }
      world.add(group);
    }
    addTrophyBanners();

    // Dirigibile sponsor: solo se acquistato (o nella bozza), vola
    // sopra il catino col marchio dello sponsor su entrambi i lati.
    function addBlimp() {
      if (!model.blimp) return;
      const blimp = new THREE.Group();
      blimp.name = 'dirigibile-sponsor';
      const envelopeTexture = canvasTexture(THREE, 1024, 512, (g, w, h) => {
        const gradient = g.createLinearGradient(0, 0, 0, h);
        gradient.addColorStop(0, '#ffffff');
        gradient.addColorStop(0.42, shade(model.color, 1.18));
        gradient.addColorStop(0.58, model.color);
        gradient.addColorStop(1, shade(model.color, 0.62));
        g.fillStyle = gradient; g.fillRect(0, 0, w, h);
        g.fillStyle = model.accent;
        g.fillRect(0, h * 0.30, w, 18);
        g.fillRect(0, h * 0.66, w, 18);
        g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = 3;
        for (let x = 0; x <= w; x += 64) {
          g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke();
        }
      });
      const envelope = new THREE.Mesh(
        new THREE.SphereGeometry(11, 36, 22),
        new THREE.MeshStandardMaterial({
          map: envelopeTexture, roughness: 0.42,
          emissive: new THREE.Color(model.color),
          emissiveIntensity: appearance.scene === 'night' ? 0.18 : 0.04,
        }),
      );
      envelope.scale.set(2.72, 1, 1);
      envelope.castShadow = true;
      blimp.add(envelope);
      // Anelli di rinforzo lungo il corpo.
      for (const x of [-19, -7, 7, 19]) {
        const radius = 11 * Math.sqrt(Math.max(0.08, 1 - (x / 29.9) ** 2)) + 0.12;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.34, 8, 36),
          x % 14 === 0 ? accentMaterial : paleMaterial);
        ring.position.x = x;
        ring.rotation.y = Math.PI / 2;
        blimp.add(ring);
      }
      // Scritta sponsor curva sui due fianchi.
      for (const side of [1, -1]) {
        const banner = textPlane(model.blimpLabel, 40, 8.6, {
          bg: '#f8fafc', fg: shade(model.color, 0.62), sub: `${model.monogram ?? model.logo} · ${model.wordmark ?? 'Tank Bowl'}`,
        });
        const positions = banner.geometry.attributes.position;
        for (let v = 0; v < positions.count; v++) {
          const x = positions.getX(v);
          const y = positions.getY(v);
          positions.setZ(v, 1.5 * (1 - (x / 20) ** 2) - Math.abs(y) * 0.06);
        }
        banner.geometry.computeVertexNormals();
        banner.position.set(1.5, 0.2, side * 11.9);
        banner.rotation.set(side > 0 ? -0.20 : 0.20, side < 0 ? Math.PI : 0, 0);
        blimp.add(banner);
      }
      // Timoni di coda a croce.
      const verticalFin = box(12, 11.5, 0.85, accentMaterial, -28.5, 5.2, 0);
      verticalFin.rotation.z = -0.38;
      const horizontalFin = box(14, 0.85, 17, teamMaterial, -28.5, 0, 0);
      horizontalFin.rotation.z = 0.10;
      blimp.add(verticalFin, horizontalFin);
      // Gondola con finestre illuminate e montanti.
      const gondola = box(18, 4.6, 5.8, mat(0x1d2b38, 0.38), 1, -12.6, 0);
      blimp.add(gondola);
      const windowMaterial = new THREE.MeshStandardMaterial({
        color: 0xbfe9ff, emissive: 0x9fd8ff,
        emissiveIntensity: appearance.scene === 'night' ? 1.7 : 0.55, roughness: 0.25,
      });
      for (const side of [1, -1]) {
        blimp.add(box(14.5, 1.35, 0.32, windowMaterial, 1, -11.9, side * 3.02));
      }
      for (const x of [-6.5, 8.5]) {
        for (const side of [1, -1]) {
          const strut = box(0.45, 5.2, 0.45, steelMaterial, x, -9.6, side * 2.1);
          strut.rotation.x = side * 0.28;
          blimp.add(strut);
        }
      }
      // Eliche laterali e luci di navigazione.
      for (const side of [1, -1]) {
        const propeller = new THREE.Group();
        const rim = new THREE.Mesh(new THREE.TorusGeometry(3.1, 0.28, 8, 28), steelMaterial);
        rim.rotation.y = Math.PI / 2;
        propeller.add(rim);
        propeller.add(box(0.32, 5.8, 0.55, mat(0x2b3440, 0.45)));
        const blade = box(0.32, 0.55, 5.8, mat(0x2b3440, 0.45));
        propeller.add(blade);
        propeller.position.set(-8.8, -12.4, side * 4.4);
        blimp.add(propeller);
      }
      const lightMaterial = new THREE.MeshStandardMaterial({
        color: 0xffffff, emissive: 0xffe9a8,
        emissiveIntensity: appearance.scene === 'night' ? 2.4 : 0.8, roughness: 0.3,
      });
      for (const [x, y, z] of [[30.2, 0, 0], [-34.5, 9.5, 0], [1, -15.3, 0]]) {
        const light = new THREE.Mesh(new THREE.SphereGeometry(0.85, 10, 8), lightMaterial);
        light.position.set(x, y, z);
        blimp.add(light);
      }
      // Lato opposto al maxischermo (angolo nord-ovest, -72,-62):
      // nella vista iniziale dirigibile e tabellone si vedono
      // entrambi, senza che uno copra l'altro.
      blimp.position.set(24, 61, -56);
      blimp.rotation.set(0, 0.52, 0.035);
      world.add(blimp);
    }
    addBlimp();

    // Maxischermo, parcheggi e annex secondo livello strutture.
    const screenLevel = model.facilities.screen;
    if (screenLevel > 0) {
      const width = 17 + screenLevel * 6;
      const height = 9 + screenLevel * 4;
      for (const offset of [-width * 0.3, width * 0.3]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.4, 27, 10), mat(0x33404d, 0.6));
        pole.position.set(-72 + offset * Math.cos(0.62), 13.5, -62 - offset * Math.sin(0.62));
        pole.castShadow = true;
        world.add(pole);
      }
      const screen = textPlane(model.name, width, height, {
        bg: '#10233f', sub: `${model.monogram ?? model.logo} · ${model.wordmark ?? model.teamName}`,
      });
      const screenBack = box(width + 2.2, height + 2.2, 1.4, accentMaterial, -72, 27 + height / 2, -62);
      screenBack.rotation.y = 0.62;
      screen.position.set(-72, 27 + height / 2, -62);
      screen.rotation.y = 0.62;
      screen.translateZ(0.85);
      world.add(screenBack, screen);
    }

    const parkingLevel = model.facilities.parking;
    if (parkingLevel > 0) {
      const lotWidth = 34 + parkingLevel * 9;
      const lotDepth = 17 + parkingLevel * 4;
      const lot = box(lotWidth, 0.55, lotDepth, mat(0x8d939c, 1), -88, 0.45, 67);
      lot.castShadow = false;
      world.add(lot);
      const carColors = [0xe8e8e8, 0xc33333, 0x3366cc, 0xffcc33, 0x222222, 0xeeeeee, 0x338855, 0x8844aa];
      const cars = parkingLevel * 6;
      for (let i = 0; i < cars; i++) {
        const columns = Math.max(4, parkingLevel + 4);
        const carX = -88 - lotWidth / 2 + 6 + (i % columns) * (lotWidth - 10) / Math.max(columns - 1, 1);
        const carZ = 67 - lotDepth / 2 + 5 + Math.floor(i / columns) * 8;
        const car = box(5, 1.5, 2.4, mat(carColors[i % carColors.length], 0.35), carX, 1.15, carZ);
        const cabin = box(2.6, 1.1, 2.1, mat(0x1d2b38, 0.25), carX - 0.2, 2.3, carZ);
        world.add(car, cabin);
      }
    }

    function annex(x, z, level, label, color) {
      if (level <= 0) return;
      const width = 24 + level * 4;
      const height = 5 + level * 2.2;
      const building = box(width, height, 16, mat(0xdfe6ea, 0.72), x, height / 2, z);
      const roof = box(width + 2, 1, 18, mat(color, 0.6), x, height + 0.5, z);
      world.add(building, roof);
      for (let floor = 0; floor < level; floor++) {
        world.add(box(width * 0.82, 1.1, 0.35, mat(0x7fb6c9, 0.3), x, 3 + floor * 2.4, z + 8.2));
      }
      const sign = textPlane(label, Math.min(width * 0.82, 34), 4.6, { bg: shade(model.color, 0.75) });
      sign.position.set(x, height - 1.8, z + 8.45);
      world.add(sign);
    }
    annex(86, -74, model.facilities.training, 'Centro allenamento', model.color);
    annex(88, 72, model.facilities.medical, 'Centro medico', '#e11d48');
    if (model.facilities.medical > 0) {
      const crossMaterial = mat(0xe11d48, 0.5, { emissive: 0xe11d48, emissiveIntensity: 0.25 });
      world.add(box(1.4, 5, 0.5, crossMaterial, 88, 8 + model.facilities.medical * 2.2, 80.6));
      world.add(box(5, 1.4, 0.5, crossMaterial, 88, 8 + model.facilities.medical * 2.2, 80.6));
    }

    // Riflettori, bandiere, alberi e cantiere.
    for (const [x, z] of [[-92, -62], [92, -62], [-92, 62], [92, 62]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1, 46, 8), mat(0x2b3440, 0.6));
      pole.position.set(x, 23, z); pole.castShadow = true;
      world.add(pole);
      const head = box(13, 5, 1.2, new THREE.MeshStandardMaterial({
        color: 0x22303d,
        emissive: appearance.scene === 'night' ? 0xfff2a8 : 0x000000,
        emissiveIntensity: 1.5,
      }), x, 47, z);
      head.lookAt(0, 0, 0);
      world.add(head);
      const lampMaterial = new THREE.MeshStandardMaterial({
        color: 0xfff6d8, emissive: 0xffeeb8,
        emissiveIntensity: appearance.scene === 'night' ? 2.6 : 0.35, roughness: 0.4,
      });
      for (let lx = -2; lx <= 2; lx++) for (let ly = -1; ly <= 1; ly++) {
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.62, 8, 6), lampMaterial);
        lamp.position.set(lx * 2.5, ly * 1.5, 0.85);
        head.add(lamp);
      }
      if (appearance.scene === 'night') {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(34, 105, 24, 1, true),
          new THREE.MeshBasicMaterial({
            color: 0xfff2c0, transparent: true, opacity: 0.09,
            blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
          }));
        cone.position.set(x * 0.55, 24, z * 0.55);
        cone.lookAt(0, 2, 0);
        cone.rotateX(-Math.PI / 2);
        world.add(cone);
        const spot = new THREE.SpotLight(0xfff2c0, 2600, 330, 0.72, 0.55, 1.6);
        spot.position.set(x, 47, z);
        spot.target.position.set(0, 0, 0);
        world.add(spot, spot.target);
      }
    }
    if (appearance.banners) {
      for (let i = 0; i < 10; i++) {
        const angle = i / 10 * Math.PI * 2;
        const x = Math.cos(angle) * 108; const z = Math.sin(angle) * 76;
        if (Math.abs(x) < 96 && Math.abs(z) < 66) continue;
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 19, 7), steelMaterial);
        pole.position.set(x, 9.5, z); pole.castShadow = true;
        const flagTexture = canvasTexture(THREE, 192, 128, (g, w, h) => {
          g.fillStyle = i % 2 ? model.accent : model.color; g.fillRect(0, 0, w, h);
          g.textAlign = 'center'; g.textBaseline = 'middle';
          g.font = '40px system-ui'; g.fillText(model.logo, w / 2, h * 0.30);
          g.fillStyle = '#ffffff'; g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 5;
          g.font = '900 46px system-ui'; g.fillText(model.monogram ?? '', w / 2, h * 0.72);
          g.shadowBlur = 0;
        });
        const flagGeometry = new THREE.PlaneGeometry(8.5, 5.4, 8, 1);
        const flagPositions = flagGeometry.attributes.position;
        for (let v = 0; v < flagPositions.count; v++) {
          const fx = flagPositions.getX(v);
          flagPositions.setZ(v, Math.sin((fx + 4.25) / 8.5 * Math.PI * 1.6) * 0.85);
        }
        flagGeometry.computeVertexNormals();
        const flag = new THREE.Mesh(flagGeometry,
          new THREE.MeshStandardMaterial({ map: flagTexture, side: THREE.DoubleSide, roughness: 0.8 }));
        flag.position.set(x + 4.4, 16.4, z);
        flag.rotation.y = -angle;
        world.add(pole, flag);
      }
    }
    // Colline e skyline lontani: lo stadio non galleggia nel vuoto.
    for (let i = 0; i < 7; i++) {
      const angle = i / 7 * Math.PI * 2 + 0.5;
      const hill = new THREE.Mesh(new THREE.SphereGeometry(85 + (i % 3) * 34, 18, 10),
        mat(appearance.scene === 'night' ? 0x1e3a2c : 0x4d8452, 1));
      hill.scale.y = 0.16;
      hill.position.set(Math.cos(angle) * 365, -14, Math.sin(angle) * 365);
      world.add(hill);
    }
    const skylineTexture = canvasTexture(THREE, 128, 256, (g, w, h) => {
      g.fillStyle = appearance.scene === 'night' ? '#1b2a44' : '#7d97ad';
      g.fillRect(0, 0, w, h);
      for (let y = 12; y < h - 12; y += 22) for (let x = 10; x < w - 10; x += 20) {
        g.fillStyle = appearance.scene === 'night' && (x * y) % 3
          ? 'rgba(255,220,140,.95)' : 'rgba(220,238,250,.55)';
        g.fillRect(x, y, 11, 13);
      }
    });
    const skylineMaterial = new THREE.MeshStandardMaterial({ map: skylineTexture, roughness: 0.9 });
    for (let i = 0; i < 26; i++) {
      const angle = Math.PI * (0.72 + i / 26 * 0.95);
      const radius = 232 + (i % 4) * 15;
      const towerHeight = 34 + ((i * 37) % 58);
      const tower = box(17 + (i % 3) * 6, towerHeight, 17, skylineMaterial,
        Math.cos(angle) * radius, towerHeight / 2, Math.sin(angle) * radius);
      tower.rotation.y = -angle;
      tower.castShadow = false;
      world.add(tower);
    }
    for (let i = 0; i < 40; i++) {
      const angle = i / 40 * Math.PI * 2;
      const radius = 126 + (i % 3) * 16;
      const x = Math.cos(angle) * radius; const z = Math.sin(angle) * radius * 0.72;
      if (Math.abs(x) < 112 && Math.abs(z) < 82) continue;
      if (x < -55 && z > 42) continue; // parcheggio
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.75, 4.5, 6), mat(0x6b4a2f, 1));
      trunk.position.set(x, 2.25, z);
      world.add(trunk);
      if (i % 3 === 0) {
        const pine = new THREE.Mesh(new THREE.ConeGeometry(3.6, 10.5, 9), mat(0x256b3a, 1));
        pine.position.set(x, 9, z); pine.castShadow = true;
        world.add(pine);
      } else {
        const crown = new THREE.Mesh(new THREE.SphereGeometry(3.8 + (i % 3), 10, 8),
          mat(i % 2 ? 0x2f7a3d : 0x3d9150, 1));
        crown.scale.y = 0.86;
        crown.position.set(x, 7.6, z); crown.castShadow = true;
        const crown2 = new THREE.Mesh(new THREE.SphereGeometry(2.7, 9, 7), mat(0x358549, 1));
        crown2.position.set(x + 2.4, 9.3, z + 1.2); crown2.castShadow = true;
        world.add(crown, crown2);
      }
    }
    if (model.project) {
      const changed = model.sectors.find((sector) => sector.changed) ?? model.sectors[0];
      const group = standGroups.get(changed.id);
      const crane = new THREE.Group();
      const craneMaterial = mat(0xf59e0b, 0.55);
      crane.add(box(1.4, 46, 1.4, craneMaterial, 0, 23, 0));
      crane.add(box(38, 1.3, 1.3, craneMaterial, 13, 45, 0));
      crane.add(box(12, 1.1, 1.1, craneMaterial, -8, 45, 0));
      crane.add(box(0.28, 24, 0.28, mat(0x222222, 0.6), 29, 33, 0));
      crane.add(box(7, 3, 4, steelMaterial, 29, 19.5, 0));
      const changedGeo = sectorGeometries.get(changed.id);
      crane.position.set(...point3(changedGeo, 0.5, 1, 0, 13));
      crane.rotation.y = yawOutward(changedGeo) + 0.35;
      group.add(crane);
    }

    // Mascotte fuori dallo stadio: costume low-poly nella divisa
    // scelta (maglia, monogramma, numero), testa per archetipo,
    // espressione, copricapo, manto, accessorio, posa e taglia
    // dall'identità squadra. Animata da startMascotAnimation
    // (rimbalzo + braccia); statica con prefers-reduced-motion.
    // Sta sul piazzale d'ingresso sud, fuori dal catino e dal
    // campo: nella vista iniziale (camera sud-est) accoglie i
    // tifosi in primo piano senza coprire campo, LED o tribune.
    function addMascot() {
      const mascot = model.mascot;
      if (!mascot) return;
      const kitKey = { casa: 'home', trasferta: 'away', alternativa: 'alternate' }[mascot.kit] ?? 'home';
      const home = model.kitColors?.[kitKey] ?? model.kitColors?.home ?? {};
      const jersey = home.jersey ?? model.color;
      const trim = home.trim ?? model.accent;
      const numberColor = home.number ?? '#ffffff';
      const pants = home.pants ?? '#ffffff';
      const furBase = {
        feroce: '#8a6a4f', agile: '#d98e4a', uccello: '#e8eef2',
        mitologica: '#3f9e8f', guerriero: '#e8b48c', robot: '#b9c6d2',
        oggetto: '#dfe7ee', natura: '#7fbf5a', marino: '#4aa3c7',
        insetto: '#e3b505', dinosauro: '#5f9e52', alieno: '#8fd14f',
      }[mascot.archetype] ?? '#d9a066';
      const furHex = mascot.furTone === 'chiaro' ? shade(furBase, 1.38)
        : mascot.furTone === 'scuro' ? shade(furBase, 0.62)
          : mascot.furTone === 'squadra' ? shade(jersey, 1.18)
            : mascot.furTone === 'bicolore' ? shade(model.accent, 1.05)
              : mascot.furTone === 'metallico' ? '#c7d0da'
                : furBase;
      const fur = mat(furHex, 0.85);
      const furDark = mat(shade(furHex, 0.62), 0.85);
      const jerseyMat = mat(jersey, 0.8);
      const trimMat = mat(trim, 0.7);
      const accentMat = mat(model.accent, 0.65);
      const darkMat = mat(0x17202a, 0.6);
      const whiteMat = mat(0xffffff, 0.6);
      const group = new THREE.Group();
      group.name = 'mascotte-fuori-stadio';
      const body = new THREE.Group();
      body.name = 'mascotte-corpo';
      group.add(body);

      const sphere = (radius, material, x, y, z, sx = 1, sy = 1, sz = 1) => {
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 20, 14), material);
        mesh.position.set(x, y, z);
        mesh.scale.set(sx, sy, sz);
        mesh.castShadow = true; mesh.receiveShadow = true;
        return mesh;
      };
      const cone = (radius, height, material, x, y, z, rz = 0, rx = 0) => {
        const mesh = new THREE.Mesh(new THREE.ConeGeometry(radius, height, 12), material);
        mesh.position.set(x, y, z);
        mesh.rotation.set(rx, 0, rz);
        mesh.castShadow = true;
        return mesh;
      };

      // Gambe, scarpe e torso in maglia con monogramma e 00.
      for (const side of [-1, 1]) {
        body.add(box(1.38, 2.5, 1.4, mat(pants, 0.85), side * 0.9, 1.5, 0));
        const shoeMat = mascot.footwear === 'stivali' ? mat(0x4a2f1d, 0.85) : accentMat;
        body.add(box(1.5, mascot.footwear === 'stivali' ? 1.35 : 0.65, 2.5,
          shoeMat, side * 0.85, mascot.footwear === 'stivali' ? 0.72 : 0.35, 0.35));
        if (mascot.footwear === 'pattini') {
          body.add(box(0.18, 0.18, 3.1, mat(0xc7d0da, 0.35), side * 0.85, 0.08, 0.35));
        }
      }
      const outfitMat = mascot.outfit === 'elegante' ? mat(0x17202a, 0.75)
        : mascot.outfit === 'allenamento' ? mat(shade(jersey, 0.82), 0.9)
          : jerseyMat;
      const torso = sphere(2.5, outfitMat, 0, 4.4, 0, 1.16, 1.2, 0.9);
      body.add(torso);
      const chest = canvasTexture(THREE, 256, 256, (g, w, h) => {
        g.clearRect(0, 0, w, h);
        g.fillStyle = trim; g.fillRect(18, 18, w - 36, 26);
        g.fillStyle = numberColor;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.font = '900 54px system-ui';
        g.fillText(model.monogram ?? '', w / 2, 88);
        g.font = '900 92px system-ui';
        g.fillText(mascot.number ?? '00', w / 2, 178);
      });
      const chestPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(3.4, 3.4),
        new THREE.MeshStandardMaterial({
          map: chest, transparent: true, roughness: 0.8,
          emissive: 0xffffff, emissiveMap: chest,
          emissiveIntensity: appearance.scene === 'night' ? 0.35 : 0.08,
        }),
      );
      chestPlane.position.set(0, 4.45, 2.02);
      body.add(chestPlane);

      // Cintura con fibbia e spalline: finiture del costume.
      const belt = new THREE.Mesh(
        new THREE.CylinderGeometry(2.52, 2.62, 0.62, 20), mat(pants, 0.8));
      belt.position.y = 2.78; belt.scale.set(1.08, 1, 0.86); belt.castShadow = true;
      body.add(belt);
      body.add(box(1.05, 0.72, 0.28, accentMat, 0, 2.78, 2.18));
      body.add(sphere(1.02, jerseyMat, -2.55, 5.72, 0, 1.18, 0.82, 0.95));
      body.add(sphere(1.02, jerseyMat, 2.55, 5.72, 0, 1.18, 0.82, 0.95));
      body.add(sphere(1.04, trimMat, -2.62, 5.42, 0, 1.18, 0.34, 0.95));
      body.add(sphere(1.04, trimMat, 2.62, 5.42, 0, 1.18, 0.34, 0.95));

      // Braccia con perno alla spalla: la posa la decide l'animazione
      // (o la posa statica qui sotto con reduced-motion).
      const makeArm = (side) => {
        const arm = new THREE.Group();
        arm.position.set(side * 2.45, 5.65, 0);
        const limb = new THREE.Mesh(
          new THREE.CylinderGeometry(0.74, 0.62, 3.2, 10), jerseyMat);
        limb.position.y = -1.45;
        limb.castShadow = true;
        const cuff = new THREE.Mesh(
          new THREE.CylinderGeometry(0.68, 0.68, 0.7, 10), trimMat);
        cuff.position.y = -2.75;
        const hand = sphere(0.9, fur, 0, -3.4, 0);
        arm.add(limb, cuff, hand);
        body.add(arm);
        return arm;
      };
      const armL = makeArm(-1);
      const armR = makeArm(1);
      if (mascot.pose === 'esultanza') {
        armL.rotation.z = 2.55; armR.rotation.z = -2.55;
      } else if (mascot.pose === 'corsa' || mascot.pose === 'carica') {
        armL.rotation.z = 0.95; armR.rotation.z = -0.95;
        body.rotation.x = mascot.pose === 'carica' ? 0.16 : 0.08;
      } else if (mascot.pose === 'ballo') {
        armL.rotation.z = 2.25; armR.rotation.z = -0.65;
      } else if (mascot.pose === 'inchino') {
        armL.rotation.z = 0.55; armR.rotation.z = -0.55;
        body.rotation.x = 0.30;
      } else if (mascot.pose === 'muscoli') {
        armL.rotation.z = 1.85; armR.rotation.z = -1.85;
        body.add(sphere(1.05, jerseyMat, -2.9, 5.15, 0, 1.15, 0.9, 0.9));
        body.add(sphere(1.05, jerseyMat, 2.9, 5.15, 0, 1.15, 0.9, 0.9));
      } else {
        armL.rotation.z = 0.35; armR.rotation.z = -2.45;
      }

      // Testa per archetipo: stesse famiglie dell'SVG.
      const head = new THREE.Group();
      head.position.y = 7.95;
      head.scale.setScalar(0.86); // proporzioni costume: testa non chibi
      body.add(head);
      head.add(sphere(2.15, fur, 0, 0, 0, 1.05, 1, 0.95));
      // Occhi e sorriso comuni (il robot usa la visiera).
      if (mascot.archetype !== 'robot') {
        for (const side of [-1, 1]) {
          head.add(sphere(0.34, whiteMat, side * 0.72, 0.28, 1.92, 1, 1.2, 0.55));
          head.add(sphere(0.17, darkMat, side * 0.72, 0.24, 2.12, 1, 1.2, 0.5));
        }
      }
      switch (mascot.archetype) {
        case 'feroce':
          head.add(cone(0.55, 1.7, furDark, -1.55, 1.95, 0, 0.5));
          head.add(cone(0.55, 1.7, furDark, 1.55, 1.95, 0, -0.5));
          head.add(sphere(1.05, mat(shade(furBase, 1.45), 0.85), 0, -0.72, 1.55, 1.25, 0.8, 0.8));
          head.add(sphere(0.42, darkMat, 0, -0.28, 2.28, 1.25, 0.8, 0.6));
          head.add(cone(0.20, 0.85, whiteMat, -0.72, -1.28, 2.05, 0, Math.PI));
          head.add(cone(0.20, 0.85, whiteMat, 0.72, -1.28, 2.05, 0, Math.PI));
          break;
        case 'agile':
          head.add(cone(0.62, 2.3, fur, -1.45, 2.25, 0, 0.42));
          head.add(cone(0.62, 2.3, fur, 1.45, 2.25, 0, -0.42));
          head.add(cone(0.34, 1.4, mat(0xf4c7b8, 0.8), -1.45, 2.2, 0.28, 0.42));
          head.add(cone(0.34, 1.4, mat(0xf4c7b8, 0.8), 1.45, 2.2, 0.28, -0.42));
          head.add(sphere(0.95, mat(shade(furBase, 1.4), 0.85), 0, -0.78, 1.6, 1.2, 0.82, 0.8));
          head.add(sphere(0.34, darkMat, 0, -0.42, 2.32, 1.15, 0.85, 0.6));
          break;
        case 'uccello':
          for (const dx of [-0.8, 0, 0.8]) {
            head.add(cone(0.34, 1.9, accentMat, dx, 2.35, -0.2, dx * 0.45));
          }
          head.add(cone(0.85, 1.9, mat(0xf59e0b, 0.65), 0, -0.62, 2.25, 0, Math.PI / 2));
          head.add(sphere(2.2, mat(jersey, 0.85), 0, 0.95, -0.25, 1.02, 0.62, 0.95));
          break;
        case 'mitologica':
          head.add(cone(0.5, 2.1, mat(0xf2e3c6, 0.7), -1.85, 1.75, 0, 0.95));
          head.add(cone(0.5, 2.1, mat(0xf2e3c6, 0.7), 1.85, 1.75, 0, -0.95));
          head.add(cone(0.75, 1.9, accentMat, -2.25, 0.25, -0.2, 1.35));
          head.add(cone(0.75, 1.9, accentMat, 2.25, 0.25, -0.2, -1.35));
          head.add(cone(0.45, 1.25, accentMat, 0, 2.25, 0));
          head.add(cone(0.18, 0.75, whiteMat, -0.68, -1.22, 2.02, 0, Math.PI));
          head.add(cone(0.18, 0.75, whiteMat, 0.68, -1.22, 2.02, 0, Math.PI));
          break;
        case 'robot': {
          const visor = box(3.15, 1.35, 0.5, mat(0x101c2e, 0.35), 0, 0.32, 1.88);
          head.add(visor);
          const eyeMat = new THREE.MeshStandardMaterial({
            color: 0x54e0ff, emissive: 0x54e0ff, emissiveIntensity: 1.6, roughness: 0.3,
          });
          head.add(sphere(0.30, eyeMat, -0.72, 0.32, 2.16, 1, 1, 0.5));
          head.add(sphere(0.30, eyeMat, 0.72, 0.32, 2.16, 1, 1, 0.5));
          head.add(box(1.9, 0.55, 0.4, mat(0x101c2e, 0.4), 0, -1.05, 1.92));
          const antenna = new THREE.Mesh(
            new THREE.CylinderGeometry(0.13, 0.13, 1.7, 8), furDark);
          antenna.position.y = 2.75;
          head.add(antenna);
          head.add(sphere(0.42, accentMat, 0, 3.7, 0));
          head.add(box(0.55, 1.5, 1.1, jerseyMat, -2.28, 0, 0));
          head.add(box(0.55, 1.5, 1.1, jerseyMat, 2.28, 0, 0));
          break;
        }
        case 'oggetto':
          head.add(cone(1.55, 2.6, accentMat, 0, 2.75, 0));
          head.add(cone(0.8, 2.2, jerseyMat, -2.15, -0.9, -0.2, 0.8));
          head.add(cone(0.8, 2.2, jerseyMat, 2.15, -0.9, -0.2, -0.8));
          head.add(sphere(0.78, mat(0xbfe9ff, 0.3), 0, 1.05, 1.78, 1, 1, 0.55));
          break;
        case 'natura':
          head.add(cone(0.62, 2.2, mat(0x3d9150, 0.85), 0.35, 2.6, 0, -0.35));
          head.add(cone(0.55, 1.9, mat(0x57a95e, 0.85), -1.35, 2.15, 0, 0.85));
          head.add(cone(0.55, 1.9, mat(0x57a95e, 0.85), 1.35, 2.15, 0, -0.85));
          head.add(sphere(0.34, furDark, 0, -0.55, 2.12, 1.15, 0.8, 0.55));
          break;
        case 'marino':
          head.add(cone(0.72, 2.4, furDark, 0.55, 2.55, -0.25, -0.45));
          head.add(cone(0.82, 2.5, accentMat, -2.35, 0.15, -0.2, 1.25));
          head.add(cone(0.82, 2.5, accentMat, 2.35, 0.15, -0.2, -1.25));
          head.add(sphere(1.02, mat(shade(furBase, 1.45), 0.85), 0, -0.82, 1.55, 1.3, 0.78, 0.8));
          for (const dx of [-0.72, -0.24, 0.24, 0.72]) {
            head.add(cone(0.17, 0.78, whiteMat, dx, -1.35, 2.02, 0, Math.PI));
          }
          break;
        case 'insetto':
          for (const side of [-1, 1]) {
            const antenna = new THREE.Mesh(
              new THREE.CylinderGeometry(0.11, 0.11, 2.3, 8), darkMat);
            antenna.position.set(side * 0.85, 2.65, 0.2);
            antenna.rotation.z = side * -0.62;
            head.add(antenna);
            head.add(sphere(0.38, accentMat, side * 1.55, 3.62, 0.2));
            head.add(sphere(0.72, darkMat, side * 0.78, 0.30, 1.82, 1, 1.25, 0.55));
          }
          head.add(box(3.5, 0.55, 0.35, darkMat, 0, 1.35, 1.72));
          head.add(box(3.3, 0.5, 0.35, darkMat, 0, -1.15, 1.82));
          break;
        case 'dinosauro':
          for (const [dx, h] of [[-1.25, 1.5], [-0.62, 2.0], [0, 2.35], [0.62, 2.0], [1.25, 1.5]]) {
            head.add(cone(0.42, h, accentMat, dx, 2.15, -0.25));
          }
          head.add(sphere(1.08, mat(shade(furBase, 1.42), 0.85), 0, -0.82, 1.55, 1.32, 0.78, 0.82));
          for (const dx of [-0.82, -0.28, 0.28, 0.82]) {
            head.add(cone(0.18, 0.82, whiteMat, dx, -1.38, 2.02, 0, Math.PI));
          }
          break;
        case 'alieno':
          head.scale.set(1.08, 1.18, 0.98);
          for (const side of [-1, 1]) {
            const eye = sphere(0.62, darkMat, side * 0.82, 0.30, 1.92, 1.25, 0.78, 0.45);
            eye.rotation.z = side * 0.42;
            head.add(eye);
          }
          {
            const antenna = new THREE.Mesh(
              new THREE.CylinderGeometry(0.11, 0.11, 1.8, 8), furDark);
            antenna.position.set(0.35, 2.85, 0);
            antenna.rotation.z = -0.35;
            head.add(antenna);
            head.add(sphere(0.42, accentMat, 0.68, 3.72, 0));
          }
          break;
        default: // guerriero: elmo con cresta accent e paraguance
          head.add(sphere(2.28, mat(0xc7d0da, 0.42), 0, 0.62, -0.28, 1.04, 0.88, 0.98));
          head.add(box(0.55, 1.65, 3.1, accentMat, 0, 2.55, -0.1));
          head.add(box(0.5, 2.1, 1.7, mat(0xaeb9c6, 0.5), -2.02, -0.75, 0.55));
          head.add(box(0.5, 2.1, 1.7, mat(0xaeb9c6, 0.5), 2.02, -0.75, 0.55));
          head.add(box(3.5, 0.5, 0.45, jerseyMat, 0, 1.28, 1.92));
          break;
      }

      // Espressione: sopracciglia e bocca/griglia secondo scelta.
      if (mascot.expression && mascot.expression !== 'sorridente') {
        for (const side of [-1, 1]) {
          const brow = box(1.05, 0.20, 0.22, darkMat, side * 0.72, 0.98, 2.02);
          brow.rotation.z = side * (['grintosa', 'ruggente'].includes(mascot.expression) ? -0.52 : mascot.expression === 'determinata' ? -0.34 : -0.18);
          head.add(brow);
        }
        if (mascot.archetype !== 'robot' && mascot.archetype !== 'uccello') {
          const teeth = box(1.55,
            ['grintosa', 'ruggente', 'stupita'].includes(mascot.expression) ? 0.72 : 0.20, 0.24,
            ['grintosa', 'ruggente'].includes(mascot.expression) ? whiteMat : darkMat,
            0, -1.28, 2.02);
          head.add(teeth);
        }
      } else if (mascot.archetype !== 'robot' && mascot.archetype !== 'uccello') {
        const smile = new THREE.Mesh(
          new THREE.TorusGeometry(0.62, 0.11, 8, 18, Math.PI), darkMat);
        smile.position.set(0, -0.92, 2.04);
        smile.rotation.z = Math.PI;
        head.add(smile);
      }
      // Copricapo a scelta sopra la testa dell'archetipo.
      if (mascot.headwear === 'cappellino') {
        head.add(sphere(2.28, jerseyMat, 0, 1.18, -0.12, 1.02, 0.62, 0.98));
        const brim = sphere(1.55, trimMat, 0, 1.08, 2.05, 1.25, 0.18, 0.95);
        head.add(brim);
        head.add(sphere(0.34, accentMat, 0, 2.48, -0.12));
      } else if (mascot.headwear === 'fascia') {
        const band = new THREE.Mesh(
          new THREE.CylinderGeometry(2.28, 2.28, 0.78, 20, 1, true), trimMat);
        band.position.y = 1.02; band.scale.set(1.02, 1, 0.96); band.castShadow = true;
        head.add(band);
        head.add(box(1.25, 0.62, 0.24, jerseyMat, 0, 1.02, 2.18));
      } else if (mascot.headwear === 'occhiali') {
        for (const side of [-1, 1]) {
          head.add(box(1.28, 0.92, 0.30, darkMat, side * 0.78, 0.30, 2.08));
          const shine = box(0.72, 0.16, 0.34, mat(0xbfe9ff, 0.3), side * 0.78, 0.42, 2.12);
          shine.rotation.z = -0.55;
          head.add(shine);
        }
        head.add(box(0.55, 0.22, 0.30, darkMat, 0, 0.48, 2.08));
      }
      if (mascot.headwear === 'casco') {
        head.add(sphere(2.34, jerseyMat, 0, 0.72, -0.30, 1.04, 0.92, 0.98));
        head.add(box(0.58, 0.42, 3.35, trimMat, 0, 2.48, -0.15));
        head.add(box(3.35, 0.34, 0.34, mat(0x9aa7b4, 0.45), 0, -0.72, 2.18));
        head.add(box(0.34, 1.25, 0.34, mat(0x9aa7b4, 0.45), -1.35, -1.25, 2.05));
        head.add(box(0.34, 1.25, 0.34, mat(0x9aa7b4, 0.45), 1.35, -1.25, 2.05));
      } else if (mascot.headwear === 'corona') {
        for (const [dx, h] of [[-1.35, 1.25], [-0.68, 1.75], [0, 2.15], [0.68, 1.75], [1.35, 1.25]]) {
          head.add(cone(0.48, h, mat(0xf2c14e, 0.45), dx, 2.05, 0));
        }
        const crownBand = new THREE.Mesh(
          new THREE.CylinderGeometry(2.05, 2.12, 0.72, 20, 1, true), mat(0xf2c14e, 0.45));
        crownBand.position.y = 1.42;
        head.add(crownBand);
      } else if (mascot.headwear === 'cowboy') {
        head.add(sphere(2.05, mat(0x8a5a2b, 0.9), 0, 1.30, -0.15, 1, 0.78, 0.95));
        const brim = new THREE.Mesh(
          new THREE.CylinderGeometry(3.05, 3.05, 0.28, 24), mat(0xa06a35, 0.9));
        brim.position.y = 1.18; brim.scale.z = 0.82; brim.castShadow = true;
        head.add(brim);
        head.add(box(3.3, 0.55, 0.35, jerseyMat, 0, 1.48, 1.78));
      } else if (mascot.headwear === 'cuffia') {
        head.add(sphere(2.32, jerseyMat, 0, 1.05, -0.18, 1.02, 0.72, 0.98));
        const cuffBand = new THREE.Mesh(
          new THREE.CylinderGeometry(2.30, 2.30, 0.72, 20, 1, true), trimMat);
        cuffBand.position.y = 0.92; cuffBand.scale.z = 0.96;
        head.add(cuffBand);
        head.add(sphere(0.58, accentMat, 0, 2.72, -0.15));
      }
      if (mascot.furTone === 'maculato') {
        for (const [x, y, z] of [[-1.45, 1.15, 1.45], [1.5, 0.95, 1.42], [-1.72, -0.35, 1.15], [1.72, -0.5, 1.1]]) {
          head.add(sphere(0.34, furDark, x, y, z, 1, 1, 0.45));
        }
      }
      // Silhouette dietro: mantello, ali, coda, foglie, zaino o pinne.
      if (mascot.archetype === 'guerriero') {
        const cape = box(4.7, 6.4, 0.42, mat(shade(jersey, 0.62), 0.9), 0, 3.35, -1.95);
        cape.rotation.x = 0.10;
        body.add(cape);
        body.add(box(4.7, 0.75, 0.48, trimMat, 0, 6.35, -1.86));
      } else if (mascot.archetype === 'mitologica' || mascot.archetype === 'uccello') {
        for (const side of [-1, 1]) {
          const wing = cone(1.55, 5.6, accentMat, side * 3.65, 5.15, -1.15, side * 1.08);
          wing.scale.z = 0.42;
          body.add(wing);
          const wing2 = cone(1.15, 4.2, trimMat, side * 3.35, 3.85, -1.25, side * 1.22);
          wing2.scale.z = 0.42;
          body.add(wing2);
        }
      } else if (mascot.archetype === 'agile' || mascot.archetype === 'feroce') {
        const tail = new THREE.Mesh(
          new THREE.TorusGeometry(2.15, 0.52, 10, 20, Math.PI * 1.15), fur);
        tail.position.set(2.75, 2.75, -1.55);
        tail.rotation.set(0.25, -0.45, -0.65);
        tail.castShadow = true;
        body.add(tail);
        body.add(sphere(0.82, mat(shade(furHex, 1.42), 0.85), 4.55, 4.65, -1.15));
      } else if (mascot.archetype === 'natura') {
        for (const side of [-1, 1]) {
          const leaf = cone(1.35, 4.8, mat(0x3d9150, 0.9), side * 3.35, 4.85, -1.2, side * 0.92);
          leaf.scale.z = 0.38;
          body.add(leaf);
        }
      } else if (mascot.archetype === 'robot') {
        body.add(box(4.15, 4.9, 1.15, mat(shade(jersey, 0.72), 0.7), 0, 4.45, -2.05));
        body.add(sphere(0.42, mat(0x54e0ff, 0.35), -1.25, 5.85, -2.68));
        body.add(sphere(0.42, accentMat, 1.25, 5.85, -2.68));
      } else if (mascot.archetype === 'oggetto') {
        for (const side of [-1, 1]) {
          const fin = cone(1.25, 4.6, mat(model.color, 0.75), side * 3.25, 4.15, -1.15, side * 0.72);
          fin.scale.z = 0.40;
          body.add(fin);
        }
      }

      if (mascot.archetype === 'marino' || mascot.archetype === 'dinosauro') {
        const tail = cone(1.25, 6.2, fur, 3.65, 2.65, -1.55, -1.18);
        tail.scale.z = 0.72;
        body.add(tail);
        if (mascot.archetype === 'dinosauro') {
          for (const [x, y] of [[2.65, 4.25], [3.75, 3.75], [4.8, 3.0]]) {
            body.add(cone(0.48, 1.45, accentMat, x, y, -1.55));
          }
        }
      } else if (mascot.archetype === 'insetto') {
        for (const side of [-1, 1]) {
          const wing = sphere(1.65, new THREE.MeshStandardMaterial({
            color: 0xdff4ff, transparent: true, opacity: 0.72, roughness: 0.35,
          }), side * 3.35, 5.55, -1.35, 1.55, 0.72, 0.22);
          wing.rotation.z = side * -0.45;
          body.add(wing);
        }
      } else if (mascot.archetype === 'alieno' || mascot.outfit === 'supereroe') {
        const cape = box(4.9, 6.7, 0.42, mat(shade(jersey, 0.58), 0.9), 0, 3.3, -2.0);
        cape.rotation.x = 0.10;
        body.add(cape);
      }
      // Accessorio: bandiera con monogramma, pallone o megafono.
      let flag = null;
      if (mascot.accessory === 'bandiera') {
        flag = new THREE.Group();
        flag.name = 'mascotte-bandiera';
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.14, 9.5, 8), mat(0x8a5a2b, 0.8));
        pole.position.y = 4.2;
        pole.castShadow = true;
        flag.add(pole);
        const flagTexture = canvasTexture(THREE, 384, 224, (g, w, h) => {
          g.fillStyle = jersey; g.fillRect(0, 0, w, h);
          g.fillStyle = trim; g.fillRect(0, h * 0.42, w, h * 0.18);
          g.fillStyle = numberColor;
          g.textAlign = 'center'; g.textBaseline = 'middle';
          g.font = '900 96px system-ui';
          g.fillText(model.monogram ?? '', w / 2, h * 0.30);
          g.font = '900 44px system-ui';
          g.fillText((mascot.name ?? '').toUpperCase(), w / 2, h * 0.80, w - 30);
        });
        const cloth = new THREE.Mesh(
          new THREE.PlaneGeometry(5.6, 3.25, 8, 1),
          new THREE.MeshStandardMaterial({
            map: flagTexture, side: THREE.DoubleSide, roughness: 0.8,
            emissive: 0xffffff, emissiveMap: flagTexture,
            emissiveIntensity: appearance.scene === 'night' ? 0.4 : 0.10,
          }),
        );
        const positions = cloth.geometry.attributes.position;
        for (let v = 0; v < positions.count; v++) {
          const fx = positions.getX(v);
          positions.setZ(v, Math.sin((fx + 2.8) / 5.6 * Math.PI * 1.5) * 0.42);
        }
        cloth.geometry.computeVertexNormals();
        cloth.position.set(2.85, 7.15, 0);
        cloth.castShadow = true;
        flag.add(cloth);
        flag.position.set(-3.55, 0, 0.6);
        flag.rotation.y = 0.35;
        group.add(flag);
      } else if (mascot.accessory === 'pallone') {
        const ball = sphere(1.15, mat(0x8a4b21, 0.7), 3.15, 2.15, 1.15, 1.35, 0.88, 0.88);
        ball.rotation.z = -0.5;
        group.add(ball);
        const stripe = box(2.5, 0.22, 0.22, whiteMat, 3.15, 2.5, 2.02);
        stripe.rotation.z = -0.5;
        group.add(stripe);
      } else if (mascot.accessory === 'megafono') {
        const horn = cone(1.45, 2.9, accentMat, 3.85, 6.4, 0.9, -Math.PI / 2.35);
        group.add(horn);
        group.add(box(0.8, 1.5, 0.8, darkMat, 2.85, 5.35, 0.9));
      }

      if (mascot.accessory === 'tamburo') {
        const drum = new THREE.Mesh(
          new THREE.CylinderGeometry(2.05, 2.05, 1.85, 24), jerseyMat);
        drum.position.set(0, 3.15, 2.35); drum.castShadow = true;
        group.add(drum);
        const drumTop = new THREE.Mesh(
          new THREE.CylinderGeometry(2.12, 2.12, 0.22, 24), whiteMat);
        drumTop.position.set(0, 4.18, 2.35);
        group.add(drumTop);
        for (const side of [-1, 1]) {
          const stick = box(0.22, 3.0, 0.22, mat(0x8a5a2b, 0.85), side * 1.55, 5.35, 2.35);
          stick.rotation.z = side * 0.62;
          group.add(stick);
        }
      } else if (mascot.accessory === 'cartello') {
        group.add(box(0.28, 7.6, 0.28, mat(0x8a5a2b, 0.85), 3.65, 3.8, 0.7));
        group.add(box(4.6, 3.2, 0.32, whiteMat, 3.65, 7.65, 0.7));
        group.add(box(4.0, 0.55, 0.38, accentMat, 3.65, 8.55, 0.7));
        group.add(box(4.0, 0.55, 0.38, jerseyMat, 3.65, 6.75, 0.7));
      } else if (mascot.accessory === 'sciarpa') {
        const scarf = new THREE.Mesh(
          new THREE.TorusGeometry(1.72, 0.48, 10, 22), accentMat);
        scarf.position.set(0, 6.55, 0.25); scarf.rotation.x = Math.PI / 2.25;
        group.add(scarf);
        const tailScarf = box(1.05, 3.6, 0.34, jerseyMat, 1.55, 4.45, 2.05);
        tailScarf.rotation.z = -0.16;
        group.add(tailScarf);
      } else if (mascot.accessory === 'guantoni') {
        group.add(sphere(1.18, accentMat, -4.05, 5.2, 0.65, 1, 1.18, 1));
        group.add(sphere(1.18, accentMat, 4.05, 5.2, 0.65, 1, 1.18, 1));
      } else if (mascot.accessory === 'trofeo') {
        const cup = new THREE.Mesh(
          new THREE.CylinderGeometry(1.45, 0.82, 2.25, 20), mat(0xf2c14e, 0.38));
        cup.position.set(3.7, 5.9, 0.9); cup.castShadow = true;
        group.add(cup);
        group.add(box(0.55, 1.25, 0.55, mat(0xd99a16, 0.42), 3.7, 4.25, 0.9));
        group.add(box(2.1, 0.55, 1.35, mat(0xa86f00, 0.5), 3.7, 3.55, 0.9));
        for (const side of [-1, 1]) {
          const handle = new THREE.Mesh(
            new THREE.TorusGeometry(0.78, 0.17, 8, 18, Math.PI), mat(0xf2c14e, 0.4));
          handle.position.set(3.7 + side * 1.42, 6.05, 0.9);
          handle.rotation.z = side * Math.PI / 2;
          group.add(handle);
        }
      }

      // Piazzale d'ingresso fuori dallo stadio, angolo sud-est:
      // basamento circolare nei colori squadra, targa col nome,
      // bandierine e faretti. La mascotte accoglie i tifosi in
      // primo piano nella vista iniziale, mai in campo.
      const plaza = new THREE.Group();
      plaza.name = 'piazzale-mascotte';
      const southDepth = model.sectors.find((sector) => sector.id === 'sud')?.depth ?? 15;
      const plazaX = -6;
      const plazaZ = 32 + Math.max(15, southDepth) + 10;
      plaza.position.set(plazaX, 0, plazaZ);
      plaza.rotation.y = 0.72;
      const disc = (radius, height, material, y) => {
        const mesh = new THREE.Mesh(
          new THREE.CylinderGeometry(radius, radius, height, 40), material);
        mesh.position.y = y;
        mesh.castShadow = true; mesh.receiveShadow = true;
        plaza.add(mesh);
        return mesh;
      };
      disc(10.2, 0.42, accentMat, 0.21);
      disc(9.5, 0.62, mat(0xb9c0c6, 0.95), 0.52);
      disc(7.7, 0.34, jerseyMat, 0.98);
      disc(5.6, 0.42, mat(0xe8eef2, 0.8), 1.16);
      const plazaTop = canvasTexture(THREE, 384, 384, (g, w, h) => {
        g.clearRect(0, 0, w, h);
        g.strokeStyle = trim; g.lineWidth = 16;
        g.beginPath(); g.arc(w / 2, h / 2, 158, 0, Math.PI * 2); g.stroke();
        g.fillStyle = numberColor;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.font = '900 104px system-ui';
        g.globalAlpha = 0.30;
        g.fillText(model.monogram ?? '', w / 2, h / 2 + 4);
        g.globalAlpha = 1;
      });
      const plazaPrint = new THREE.Mesh(
        new THREE.CircleGeometry(7.55, 40),
        new THREE.MeshStandardMaterial({
          map: plazaTop, transparent: true, roughness: 0.9,
          polygonOffset: true, polygonOffsetFactor: -1,
        }),
      );
      plazaPrint.rotation.x = -Math.PI / 2;
      plazaPrint.position.y = 1.16;
      plazaPrint.receiveShadow = true;
      plaza.add(plazaPrint);
      // Targa frontale col nome, rivolta alla camera iniziale.
      const plaqueTexture = canvasTexture(THREE, 640, 160, (g, w, h) => {
        g.fillStyle = jersey; g.fillRect(0, 0, w, h);
        g.fillStyle = trim; g.fillRect(0, 0, w, 18); g.fillRect(0, h - 18, w, 18);
        g.fillStyle = numberColor;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.font = '900 68px system-ui';
        g.fillText((mascot.name ?? '').toUpperCase(), w / 2, h / 2 - 14, w - 36);
        g.font = '800 34px system-ui';
        g.fillText(`${model.monogram ?? ''} · ${mascot.number ?? '00'}`, w / 2, h / 2 + 48);
      });
      const plaque = box(9.4, 2.35, 0.55, mat(0x394656, 0.65), 0, 1.20, 9.15);
      plaza.add(plaque);
      const plaqueFace = new THREE.Mesh(
        new THREE.PlaneGeometry(9.0, 2.05),
        new THREE.MeshStandardMaterial({
          map: plaqueTexture, roughness: 0.6,
          emissive: 0xffffff, emissiveMap: plaqueTexture,
          emissiveIntensity: appearance.scene === 'night' ? 0.45 : 0.10,
        }),
      );
      plaqueFace.position.set(0, 1.20, 9.46);
      plaza.add(plaqueFace);
      // Bandierine laterali e faretti del punto foto.
      for (const side of [-1, 1]) {
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.16, 0.20, 10.5, 8), steelMaterial);
        pole.position.set(side * 8.5, 5.25, 4.6);
        pole.castShadow = true;
        plaza.add(pole);
        const miniFlag = box(3.6, 2.15, 0.16, side < 0 ? jerseyMat : accentMat,
          side * 8.5 - side * 1.85, 9.25, 4.6);
        plaza.add(miniFlag);
        plaza.add(sphere(0.42, accentMat, side * 8.5, 10.72, 4.6));
        const lampBase = box(1.15, 0.8, 1.15, mat(0x394656, 0.6), side * 6.6, 0.72, 8.1);
        plaza.add(lampBase);
        const lampHead = sphere(0.52, new THREE.MeshStandardMaterial({
          color: 0xfff2c0, emissive: 0xffe9a8,
          emissiveIntensity: appearance.scene === 'night' ? 2.2 : 0.55, roughness: 0.35,
        }), side * 6.6, 1.42, 8.1);
        plaza.add(lampHead);
      }
      world.add(plaza);

      group.position.set(plazaX, 1.32, plazaZ);
      group.rotation.y = 0.72;
      const mascotScale = { compatta: 1.16, normale: 1.34, gigante: 1.54 }[mascot.size] ?? 1.34;
      const buildScale = { atletica: 1, massiccia: 1.14, snella: 0.88 }[mascot.build] ?? 1;
      group.scale.set(mascotScale * buildScale, mascotScale, mascotScale);
      world.add(group);
      mascotRig = {
        group, body, armL, armR, flag,
        pose: mascot.pose, baseY: 0,
      };
      element.dataset.mascot3d = 'true';
      element.dataset.mascotPlacement = 'fuori-stadio';
      element.dataset.mascotKit = mascot.kit ?? 'casa';
      element.dataset.mascotNumber = mascot.number ?? '00';
      element.dataset.mascotSize = mascot.size ?? 'normale';
      element.dataset.mascotOutfit = mascot.outfit ?? 'divisa';
      element.dataset.mascotBuild = mascot.build ?? 'atletica';
      element.dataset.mascotFootwear = mascot.footwear ?? 'scarpe';
      element.dataset.mascotAccessory = mascot.accessory ?? 'nessuno';
      element.dataset.mascotPose = mascot.pose ?? 'saluto';
    }
    addMascot();
    requestRender();
    startMascotAnimation();
  }

  return view;
}
