// Vista 3D vera dello stadio (Three.js low-poly procedurale).
// Libreria ospitata nel repo e caricata solo aprendo la pagina
// Stadio; render su richiesta (niente loop continuo), DPR limitato,
// fallback alla pianta SVG se WebGL non parte.
import { el } from './team-badge.js';
import { deriveStadiumVisualModel } from '../../engine/stadium-visual.js';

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
      if (entries.some((entry) => entry.isIntersecting)) void maybeMount();
    }, { threshold: 0.04 })
    : null;
  intersection?.observe(element);
  const resizeObserver = typeof ResizeObserver === 'function'
    ? new ResizeObserver(() => { resize(); requestRender(); })
    : null;
  resizeObserver?.observe(stage);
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

  function requestRender() {
    if (!mounted || disposed || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!mounted || disposed || !renderer) return;
      resize();
      const target = new THREE.Vector3(0, 8, 0);
      camera.position.set(
        target.x + orbit.radius * Math.sin(orbit.polar) * Math.sin(orbit.azimuth),
        target.y + orbit.radius * Math.cos(orbit.polar),
        target.z + orbit.radius * Math.sin(orbit.polar) * Math.cos(orbit.azimuth),
      );
      camera.lookAt(target);
      renderer.render(scene, camera);
      element.dataset.rendered = 'true';
    });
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
    disposeRenderer();
  }

  // ---------- Costruzione scena dai dati reali ----------
  function buildWorld() {
    if (!mounted || !model) return;
    if (world) { scene.remove(world); disposeObject(world); }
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

    const seatTexture = canvasTexture(THREE, 256, 128, (g, w, h) => {
      const primary = model.color; const accent = model.accent;
      if (appearance.seatPattern === 'gradient') {
        const gradient = g.createLinearGradient(0, 0, 0, h);
        gradient.addColorStop(0, shade(primary, 1.45));
        gradient.addColorStop(0.55, primary);
        gradient.addColorStop(1, shade(primary, 0.62));
        g.fillStyle = gradient; g.fillRect(0, 0, w, h);
      } else {
        g.fillStyle = primary; g.fillRect(0, 0, w, h);
      }
      const detail = 10 + model.facilities.comfort * 3;
      for (let y = 0; y < detail; y++) for (let x = 0; x < 32; x++) {
        let fill = 'rgba(255,255,255,.20)';
        if (appearance.seatPattern === 'stripes' && x % 8 < 2) fill = accent;
        if (appearance.seatPattern === 'checker' && (x + y) % 2) fill = accent;
        if (appearance.seatPattern === 'uniform' && (x * 7 + y * 11) % 23 === 0) fill = accent;
        g.fillStyle = fill;
        g.fillRect(x * 8 + 1, y * (h / detail) + 1, 6, Math.max(2, h / detail - 3));
      }
      // Pubblico: teste e maglie casa/alternativa/neutre nelle
      // proporzioni esplicite del modello (crowdKitMix), densità
      // dal comfort. Stesso numero di spettatori: niente più peso.
      const crowdMix = model.crowdKitMix ?? { home: 0.62, alternate: 0.16, neutral: 0.22 };
      const skinColors = ['#f2c9a0', '#c98d64', '#8a5a3b', '#e8b48c'];
      const neutralShirts = ['#ffffff', '#22303d', '#d64545', '#3b82c4', accent];
      const homeShirt = crowdMix.homeColors?.jersey ?? primary;
      const alternateShirt = crowdMix.alternateColors?.jersey ?? accent;
      const crowd = 900 + model.facilities.comfort * 260;
      for (let i = 0; i < crowd; i++) {
        const x = (i * 73 + ((i * i) % 31)) % w;
        const y = (i * 41 + ((i * 7) % 23)) % h;
        const bucket = ((i * 37 + ((i * i) % 13)) % 100) / 100;
        const shirt = bucket < crowdMix.home ? homeShirt
          : bucket < crowdMix.home + crowdMix.alternate ? alternateShirt
            : neutralShirts[i % neutralShirts.length];
        g.fillStyle = skinColors[i % skinColors.length];
        g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fill();
        g.fillStyle = shirt;
        g.fillRect(x - 3.4, y + 2.2, 6.8, 4.6);
      }
    });
    seatTexture.wrapS = seatTexture.wrapT = THREE.RepeatWrapping;
    const seatMaterial = new THREE.MeshStandardMaterial({
      map: seatTexture, roughness: 0.92,
      emissive: new THREE.Color(model.color), emissiveIntensity: appearance.scene === 'night' ? 0.16 : 0.05,
    });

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
    const roofMaterial = new THREE.MeshStandardMaterial({
      map: roofTexture, roughness: 0.46, metalness: 0.18, side: THREE.DoubleSide,
      emissive: new THREE.Color(appearance.style === 'futuristic' ? model.accent : '#000000'),
      emissiveIntensity: appearance.style === 'futuristic' ? 0.22 : 0,
    });
    const accentMaterial = mat(model.accent, 0.58);
    const teamMaterial = mat(model.color, 0.65);
    const paleMaterial = mat(0xf4f7f9, 0.45);
    const steelMaterial = mat(0x9fb3bd, 0.45);

    function wedgeGeometry(length, depth, low, high) {
      const x = length / 2; const z = depth / 2;
      const vertices = [
        [-x, low, -z], [x, low, -z], [x, high, z], [-x, high, z],
        [-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z],
      ];
      const faces = [
        [0, 1, 2, 3], [4, 7, 6, 5], [0, 4, 5, 1],
        [3, 2, 6, 7], [0, 3, 7, 4], [1, 5, 6, 2],
      ];
      const positions = []; const uvs = [];
      const geometry = new THREE.BufferGeometry();
      faces.forEach((face, faceIndex) => {
        for (const index of [face[0], face[1], face[2], face[0], face[2], face[3]]) {
          const vertex = vertices[index];
          positions.push(...vertex);
          uvs.push((vertex[0] / length + 0.5) * Math.max(2, length / 15),
            (vertex[2] / depth + 0.5) * 2 + vertex[1] / Math.max(high, 1));
        }
        geometry.addGroup(faceIndex * 6, 6, faceIndex);
      });
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geometry.computeVertexNormals();
      return geometry;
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

    // ry orienta il +z locale verso l'esterno: lato basso delle
    // gradinate verso il campo, facciata e servizi fuori.
    const placements = {
      nord: { x: 0, z: -1, ry: Math.PI, length: 112 },
      sud: { x: 0, z: 1, ry: 0, length: 112 },
      est: { x: 1, z: 0, ry: Math.PI / 2, length: 62 },
      ovest: { x: -1, z: 0, ry: -Math.PI / 2, length: 62 },
      'nord-est': { x: 1, z: -1, ry: Math.PI * 0.75, length: 34 },
      'nord-ovest': { x: -1, z: -1, ry: -Math.PI * 0.75, length: 34 },
      'sud-est': { x: 1, z: 1, ry: Math.PI / 4, length: 34 },
      'sud-ovest': { x: -1, z: 1, ry: -Math.PI / 4, length: 34 },
    };

    function addStand(sector) {
      const place = placements[sector.id];
      const group = new THREE.Group();
      const depth = sector.depth || 15;
      const distanceX = sector.kind === 'corner' ? 54 + depth * 0.42 : 54 + depth / 2 + 2;
      const distanceZ = sector.kind === 'corner' ? 30 + depth * 0.42 : 30 + depth / 2 + 2;
      group.position.set(place.x * distanceX, 0, place.z * distanceZ);
      group.rotation.y = place.ry;
      world.add(group);
      if (sector.type === 'none') {
        const hedge = box(place.length, 2.2, 2.4, mat(0x2f7a3d, 1), 0, 1.1, 4);
        group.add(hedge);
        for (let i = -2; i <= 2; i++) {
          const crown = new THREE.Mesh(new THREE.SphereGeometry(3.2, 10, 8), mat(0x2f7a3d, 1));
          crown.position.set(i * place.length / 5.5, 5.2, 8);
          crown.castShadow = true;
          group.add(crown);
        }
        return group;
      }
      const height = sector.height;
      const low = sector.type === 'triple' ? height * 0.34
        : sector.type === 'double' ? height * 0.45 : height * 0.16;
      const body = new THREE.Mesh(wedgeGeometry(place.length, depth, low, height), [
        seatMaterial, facadeMaterial, teamMaterial, facadeMaterial, facadeMaterial, facadeMaterial,
      ]);
      body.castShadow = true; body.receiveShadow = true;
      group.add(body);
      // Gradoni veri con pubblico sopra la pendenza, corridoi e muretto.
      const steps = sector.type === 'triple' ? 11 : sector.type === 'double' ? 8 : 6;
      const riserMaterial = mat(shade(model.color, 0.62), 0.9);
      const stepTexture = seatTexture.clone();
      stepTexture.needsUpdate = true;
      stepTexture.repeat.set(Math.max(3, place.length / 15), 1);
      const stepTopMaterial = new THREE.MeshStandardMaterial({
        map: stepTexture, roughness: 0.92,
        emissive: new THREE.Color(model.color),
        emissiveIntensity: appearance.scene === 'night' ? 0.13 : 0.04,
      });
      const aisleMaterial = mat(0x39434c, 0.95);
      for (let i = 0; i < steps; i++) {
        const top = 2.5 + (height - 2.5) * (i + 1) / steps;
        const stepDepth = depth / steps;
        const step = new THREE.Mesh(new THREE.BoxGeometry(place.length, top, stepDepth + 0.18), [
          riserMaterial, riserMaterial, stepTopMaterial, riserMaterial, riserMaterial, riserMaterial,
        ]);
        step.position.set(0, top / 2, -depth / 2 + stepDepth * (i + 0.5));
        step.castShadow = true; step.receiveShadow = true;
        group.add(step);
        const aisles = Math.max(2, Math.round(place.length / 24));
        for (let a = 0; a <= aisles; a++) {
          const aisle = box(1.7, 0.32, stepDepth + 0.2, aisleMaterial,
            -place.length / 2 + a * place.length / aisles, top + 0.16,
            -depth / 2 + stepDepth * (i + 0.5));
          aisle.castShadow = false;
          group.add(aisle);
        }
      }
      const innerWall = box(place.length, 2.4, 0.8, accentMaterial,
        0, 1.2, -depth / 2 - 0.5);
      group.add(innerWall);
      const band = box(place.length, Math.max(1.2, height * 0.1), 0.55, accentMaterial,
        0, height * 0.68, depth / 2 + 0.65);
      group.add(band);
      // Alette verticali e ingressi sulla facciata esterna.
      const finMaterial = appearance.style === 'classic' ? mat(0x8c6647, 0.8)
        : appearance.style === 'industrial' ? mat(0x24282d, 0.6) : steelMaterial;
      const fins = Math.max(4, Math.round(place.length / 11));
      for (let i = 0; i <= fins; i++) {
        group.add(box(0.85, height * 0.94, 0.85, finMaterial,
          -place.length / 2 + i * place.length / fins, height * 0.47, depth / 2 + 0.55));
      }
      const entrances = sector.kind === 'corner' ? 1 : 3;
      for (let i = 0; i < entrances; i++) {
        const ex = entrances === 1 ? 0 : (i - 1) * place.length * 0.3;
        group.add(box(9.5, 6.4, 0.7, mat(0x14202c, 0.5, {
          emissive: appearance.scene === 'night' ? 0xffd98a : 0x000000,
          emissiveIntensity: 0.55,
        }), ex, 3.2, depth / 2 + 0.75));
        const canopy = box(12, 0.55, 3.6, accentMaterial, ex, 7.1, depth / 2 + 2);
        canopy.rotation.x = 0.16;
        group.add(canopy);
      }
      // Fasce hospitality/skybox: una sul doppio anello, due sul triplo.
      const hospitalityLevels = sector.type === 'triple' ? [0.4, 0.66]
        : sector.type === 'double' ? [0.56] : [];
      for (const level of hospitalityLevels) {
        group.add(box(place.length, 2.3, 0.65, paleMaterial, 0, height * level, -depth * 0.02));
        group.add(box(place.length * 0.96, 1.25, 0.3, mat(0x9fd3e8, 0.25),
          0, height * level, -depth * 0.02 - 0.42));
      }
      if (sector.services.includes('vip')) {
        // Box VIP: fascia vetrata calda e luminosa sulla fascia
        // hospitality alta, con montanti e insegna verso il campo.
        const vipY = height * (sector.type === 'triple' ? 0.66 : 0.56);
        const vipZ = -depth * 0.02 - 0.85;
        const vipGlass = box(place.length * 0.94, 3.1, 0.5, mat(0xffb84d, 0.22, {
          emissive: 0xff9a1f,
          emissiveIntensity: appearance.scene === 'night' ? 1.15 : 0.55,
        }), 0, vipY, vipZ);
        group.add(vipGlass);
        group.add(box(place.length * 0.96, 0.45, 0.62, accentMaterial, 0, vipY + 1.75, vipZ));
        group.add(box(place.length * 0.96, 0.45, 0.62, accentMaterial, 0, vipY - 1.75, vipZ));
        const mullions = Math.max(4, Math.round(place.length / 9));
        for (let i = 0; i <= mullions; i++) {
          group.add(box(0.5, 3.1, 0.58, mat(0x3a2a18, 0.5),
            -place.length * 0.47 + i * place.length * 0.94 / mullions, vipY, vipZ));
        }
        const vipSign = textPlane('Box VIP', Math.min(32, place.length * 0.62), 3.1, {
          bg: '#5b2d04', fg: '#ffd98a',
        });
        vipSign.position.set(0, vipY, vipZ - 0.42);
        vipSign.rotation.y = Math.PI;
        group.add(vipSign);
      }
      // La copertura è disegnata da addRoofs() in coordinate mondo:
      // forma rettangolare o curva coerente tra settori adiacenti.
      // Qui restano colonne e tralicci di sostegno del settore.
      if (sector.type === 'covered' || sector.type === 'double' || sector.type === 'triple') {
        for (let i = -2; i <= 2; i++) {
          const column = new THREE.Mesh(
            new THREE.CylinderGeometry(0.45, 0.45, height + 2, 8),
            appearance.style === 'industrial' ? mat(0x2b3036, 0.55) : steelMaterial,
          );
          column.position.set(i * place.length / 5.4, (height + 2) / 2, depth / 2 - 1);
          column.castShadow = true;
          group.add(column);
        }
        if (appearance.style === 'industrial' || appearance.style === 'futuristic') {
          for (let i = -2; i <= 2; i++) {
            const truss = box(0.55, 0.55, depth * 0.78,
              appearance.style === 'futuristic' ? accentMaterial : mat(0x2b3036, 0.55),
              i * place.length / 5.4, height + 1.65, 0);
            group.add(truss);
          }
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
        const spread = (index - (sector.services.length - 1) / 2) * 9;
        plane.position.set(spread, Math.max(4.5, height * 0.36), depth / 2 + 1.05);
        group.add(plane);
        const awning = box(7, 0.45, 2.4, mat(sign.color, 0.65), spread, Math.max(2.6, height * 0.36 - 3.4), depth / 2 + 1.5);
        awning.rotation.x = -0.28;
        group.add(awning);
      });
      if (sector.id === 'sud') {
        const sign = textPlane(model.name, Math.min(76, place.length * 0.72), 7.5, {
          bg: shade(model.color, 0.72), sub: `${model.monogram ?? ''} · ${model.wordmark ?? model.teamName}`,
        });
        sign.position.set(0, height * 0.86, depth / 2 + 1.12);
        group.add(sign);
      }
      if (sector.kind === 'corner' && sector.type === 'triple') {
        // Pilone d'angolo del terzo anello, con faro in cima.
        const pylon = box(2.1, height + 9, 2.1, steelMaterial, 0, (height + 9) / 2, depth / 2 + 1.2);
        group.add(pylon);
        group.add(box(3.4, 1.1, 3.4, accentMaterial, 0, height + 9.4, depth / 2 + 1.2));
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.95, 12, 9),
          new THREE.MeshStandardMaterial({
            color: 0xfff6d8, emissive: 0xffeeb8,
            emissiveIntensity: appearance.scene === 'night' ? 2.4 : 0.8, roughness: 0.4,
          }));
        beacon.position.set(0, height + 10.6, depth / 2 + 1.2);
        group.add(beacon);
      }
      if (sector.changed) {
        const outline = new THREE.LineSegments(
          new THREE.EdgesGeometry(new THREE.BoxGeometry(place.length + 1.5, height + 4, depth + 2)),
          new THREE.LineBasicMaterial({ color: model.accent }),
        );
        outline.position.y = (height + 4) / 2;
        group.add(outline);
        if (model.project && !model.draft) addScaffolding(group, place.length, depth, height);
      }
      return group;
    }

    function addScaffolding(group, length, depth, height) {
      const scaffoldMaterial = mat(0xd7dee3, 0.45);
      const levels = Math.max(2, Math.round(height / 7));
      for (let i = -3; i <= 3; i++) {
        group.add(box(0.42, height + 3, 0.42, scaffoldMaterial, i * length / 7, (height + 3) / 2, depth / 2 + 3));
      }
      for (let level = 1; level <= levels; level++) {
        group.add(box(length, 0.42, 0.42, scaffoldMaterial, 0, level * (height + 2) / levels, depth / 2 + 3));
      }
      const fence = box(length, 2.4, 0.35, mat(0xf59e0b, 0.7), 0, 1.2, depth / 2 + 6);
      group.add(fence);
    }

    const standGroups = new Map(model.sectors.map((sector) => [sector.id, addStand(sector)]));

    // ---------- Copertura: rettangolare o curva ----------
    // Bande tetto in coordinate mondo. Lato nord/sud: bordo interno
    // |z| = 32 + depth*0.21, esterno |z| = 32 + depth*0.99; est/ovest
    // uguale su |x| con base 56. Rettangolare: i lati si estendono
    // solo verso un angolo coperto e l'angolo è un blocco squadrato
    // allineato agli assi (bordo interno dritto, spigolo vivo).
    // Curvo: l'angolo è un segmento anulare (quarto d'anello) che
    // raccorda i due lati con bordo interno ed esterno ad arco; i
    // lati si accorciano fino al raccordo. Settori misti: ogni
    // pezzo sta alla quota del suo settore, niente tetti fluttuanti
    // sopra angoli scoperti.
    function addRoofs() {
      const curved = appearance.roofShape === 'curved';
      const byId = new Map(model.sectors.map((sector) => [sector.id, sector]));
      const roofed = (sector) => ['covered', 'double', 'triple'].includes(sector?.type);
      const band = (sector, base) => ({
        inner: base + sector.depth * 0.21,
        outer: base + sector.depth * 0.99,
        width: sector.depth * 0.78,
        y: sector.height + 3.6,
      });
      const lampMaterial = new THREE.MeshStandardMaterial({
        color: 0xfff6d8, emissive: 0xffeeb8,
        emissiveIntensity: appearance.scene === 'night' ? 2.2 : 0.7, roughness: 0.4,
      });
      const ledMaterial = new THREE.MeshStandardMaterial({
        color: 0xfff6d8, emissive: new THREE.Color(model.accent),
        emissiveIntensity: appearance.scene === 'night' ? 1.7 : 0.9, roughness: 0.4,
      });
      const ribMaterial = appearance.style === 'futuristic' ? accentMaterial : steelMaterial;

      // Bordo interno dritto: fascia accent, luci sotto, e con
      // catino coperto completo l'anello LED sotto il bordo.
      function innerEdge(x1, z1, x2, z2, y, inwardX, inwardZ) {
        const length = Math.hypot(x2 - x1, z2 - z1);
        if (length < 0.5) return;
        const yaw = Math.atan2(-(z2 - z1), x2 - x1);
        const lip = box(length, 1.5, 0.8, accentMaterial, (x1 + x2) / 2, y - 1.05, (z1 + z2) / 2);
        lip.rotation.y = yaw;
        world.add(lip);
        if (model.roof) {
          const led = box(length, 0.42, 0.42, ledMaterial,
            (x1 + x2) / 2 + inwardX * 0.55, y - 1.95, (z1 + z2) / 2 + inwardZ * 0.55);
          led.rotation.y = yaw;
          led.castShadow = false;
          world.add(led);
        }
        const lamps = Math.max(2, Math.round(length / 12));
        for (let i = 0; i <= lamps; i++) {
          const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), lampMaterial);
          lamp.position.set(x1 + (x2 - x1) * i / lamps, y - 1.9, z1 + (z2 - z1) * i / lamps);
          world.add(lamp);
        }
      }

      // Piastra rettangolare con nervature trasversali.
      function roofRect(cx, cz, w, d, y, tilt = null) {
        const slab = box(w, 0.55, d, roofMaterial, cx, y, cz);
        if (tilt) slab.rotation[tilt.axis] = tilt.angle;
        world.add(slab);
        const alongX = w >= d;
        const ribs = Math.max(2, Math.round((alongX ? w : d) / 13));
        for (let i = 0; i <= ribs; i++) {
          const offset = -0.5 + i / ribs;
          const rib = alongX
            ? box(0.6, 0.65, d, ribMaterial, cx + offset * w, y + 0.38, cz)
            : box(w, 0.65, 0.6, ribMaterial, cx, y + 0.38, cz + offset * d);
          if (tilt) rib.rotation[tilt.axis] = tilt.angle;
          world.add(rib);
        }
      }

      // Quarto d'anello piatto con spessore, UV per la texture tetto.
      function roofAnnulus(cx, cz, rIn, rOut, y, angleA, angleB) {
        const segments = 26;
        const positions = [];
        const uvs = [];
        const point = (r, angle, yy) => [cx + r * Math.cos(angle), yy, cz + r * Math.sin(angle)];
        const push = (vertex, u, v) => { positions.push(...vertex); uvs.push(u, v); };
        const quad = (a, b, c, d, ua, ub) => {
          push(a, ua, 0); push(b, ub, 0); push(c, ub, 1);
          push(a, ua, 0); push(c, ub, 1); push(d, ua, 1);
        };
        for (let i = 0; i < segments; i++) {
          const a0 = angleA + (angleB - angleA) * i / segments;
          const a1 = angleA + (angleB - angleA) * (i + 1) / segments;
          const u0 = i / segments * 3; const u1 = (i + 1) / segments * 3;
          // Sopra (normale +y), sotto, parete interna ed esterna.
          quad(point(rIn, a0, y + 0.28), point(rIn, a1, y + 0.28),
            point(rOut, a1, y + 0.28), point(rOut, a0, y + 0.28), u0, u1);
          quad(point(rIn, a1, y - 0.28), point(rIn, a0, y - 0.28),
            point(rOut, a0, y - 0.28), point(rOut, a1, y - 0.28), u0, u1);
          quad(point(rIn, a1, y - 0.28), point(rIn, a1, y + 0.28),
            point(rIn, a0, y + 0.28), point(rIn, a0, y - 0.28), u0, u1);
          quad(point(rOut, a0, y - 0.28), point(rOut, a0, y + 0.28),
            point(rOut, a1, y + 0.28), point(rOut, a1, y - 0.28), u0, u1);
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        geometry.computeVertexNormals();
        const mesh = new THREE.Mesh(geometry, roofMaterial);
        mesh.castShadow = true; mesh.receiveShadow = true;
        world.add(mesh);
        // Nervature radiali, fascia e luci lungo l'arco interno.
        const ribs = 6;
        for (let i = 0; i <= ribs; i++) {
          const angle = angleA + (angleB - angleA) * i / ribs;
          const rib = box(0.6, 0.65, rOut - rIn, ribMaterial,
            cx + (rIn + rOut) / 2 * Math.cos(angle), y + 0.38,
            cz + (rIn + rOut) / 2 * Math.sin(angle));
          rib.rotation.y = Math.PI / 2 - angle;
          world.add(rib);
        }
        const arcSteps = 14;
        for (let i = 0; i < arcSteps; i++) {
          const a0 = angleA + (angleB - angleA) * i / arcSteps;
          const a1 = angleA + (angleB - angleA) * (i + 1) / arcSteps;
          const mid = (a0 + a1) / 2;
          const segLength = Math.abs(a1 - a0) * rIn + 0.25;
          const lip = box(segLength, 1.5, 0.8, accentMaterial,
            cx + rIn * Math.cos(mid), y - 1.05, cz + rIn * Math.sin(mid));
          lip.rotation.y = -mid - Math.PI / 2;
          world.add(lip);
          if (model.roof) {
            const led = box(segLength, 0.42, 0.42, ledMaterial,
              cx + (rIn - 0.55) * Math.cos(mid), y - 1.95,
              cz + (rIn - 0.55) * Math.sin(mid));
            led.rotation.y = -mid - Math.PI / 2;
            led.castShadow = false;
            world.add(led);
          }
        }
        for (let i = 0; i <= 5; i++) {
          const angle = angleA + (angleB - angleA) * i / 5;
          const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), lampMaterial);
          lamp.position.set(cx + rIn * Math.cos(angle), y - 1.9, cz + rIn * Math.sin(angle));
          world.add(lamp);
        }
      }

      const corners = [
        { id: 'nord-est', sx: 1, sz: -1, sideZ: 'nord', sideX: 'est' },
        { id: 'nord-ovest', sx: -1, sz: -1, sideZ: 'nord', sideX: 'ovest' },
        { id: 'sud-est', sx: 1, sz: 1, sideZ: 'sud', sideX: 'est' },
        { id: 'sud-ovest', sx: -1, sz: 1, sideZ: 'sud', sideX: 'ovest' },
      ];
      // Estensioni/accorciamenti dei lati verso gli angoli coperti.
      const extent = { nord: [-57.5, 57.5], sud: [-57.5, 57.5], est: [-32.5, 32.5], ovest: [-32.5, 32.5] };
      const lipExtent = JSON.parse(JSON.stringify(extent));
      const cornerInfo = new Map();
      for (const corner of corners) {
        const sector = byId.get(corner.id);
        if (!roofed(sector)) continue;
        const bandX = band(sector, 56);
        const bandZ = band(sector, 32);
        const sideZ = byId.get(corner.sideZ);
        const sideX = byId.get(corner.sideX);
        const info = { corner, sector, bandX, bandZ };
        cornerInfo.set(corner.id, info);
        const zIndex = corner.sx > 0 ? 1 : 0; // estremo del lato nord/sud
        const xIndex = corner.sz > 0 ? 1 : 0; // estremo del lato est/ovest
        if (curved) {
          // Raccordo pieno se entrambi i lati sono coperti, compatto
          // se l'angolo è coperto da solo o con un lato solo.
          info.rIn = roofed(sideZ) && roofed(sideX) ? 18 : 9;
          info.cx = corner.sx * (bandX.inner - info.rIn);
          info.cz = corner.sz * (bandZ.inner - info.rIn);
          if (roofed(sideZ)) {
            extent[corner.sideZ][zIndex] = info.cx;
            lipExtent[corner.sideZ][zIndex] = info.cx;
          }
          if (roofed(sideX)) {
            extent[corner.sideX][xIndex] = info.cz;
            lipExtent[corner.sideX][xIndex] = info.cz;
          }
        } else {
          // Chi "possiede" il blocco squadrato d'angolo: il lato
          // nord/sud se stessa quota, altrimenti est/ovest, altrimenti
          // l'angolo stesso con un gradino di quota.
          info.owner = roofed(sideZ) && sideZ.height === sector.height ? 'z'
            : roofed(sideX) && sideX.height === sector.height ? 'x' : 'corner';
          if (roofed(sideZ)) {
            extent[corner.sideZ][zIndex] = corner.sx
              * (info.owner === 'z' ? bandX.outer : bandX.inner);
            lipExtent[corner.sideZ][zIndex] = corner.sx * bandX.inner;
          }
          if (roofed(sideX)) {
            extent[corner.sideX][xIndex] = corner.sz
              * (info.owner === 'x' ? bandZ.outer : bandZ.inner);
            lipExtent[corner.sideX][xIndex] = corner.sz * bandZ.inner;
          }
        }
      }

      // Lati nord/sud ed est/ovest.
      for (const id of ['nord', 'sud']) {
        const sector = byId.get(id);
        if (!roofed(sector)) continue;
        const sign = id === 'nord' ? -1 : 1;
        const b = band(sector, 32);
        const [x1, x2] = extent[id];
        roofRect((x1 + x2) / 2, sign * (b.inner + b.outer) / 2,
          Math.abs(x2 - x1), b.width, b.y, { axis: 'x', angle: sign * -0.09 });
        const [lx1, lx2] = lipExtent[id];
        innerEdge(lx1, sign * b.inner, lx2, sign * b.inner, b.y, 0, -sign);
      }
      for (const id of ['est', 'ovest']) {
        const sector = byId.get(id);
        if (!roofed(sector)) continue;
        const sign = id === 'est' ? 1 : -1;
        const b = band(sector, 56);
        const [z1, z2] = extent[id];
        roofRect(sign * (b.inner + b.outer) / 2, (z1 + z2) / 2,
          b.width, Math.abs(z2 - z1), b.y, { axis: 'z', angle: sign * 0.09 });
        const [lz1, lz2] = lipExtent[id];
        innerEdge(sign * b.inner, lz1, sign * b.inner, lz2, b.y, -sign, 0);
      }

      // Angoli: blocco squadrato o segmento anulare.
      for (const info of cornerInfo.values()) {
        const { corner, sector, bandX, bandZ } = info;
        if (curved) {
          const angleZ = Math.atan2(corner.sz, 0);
          let angleX = Math.atan2(0, corner.sx);
          // Quarto d'anello nel quadrante dell'angolo, non il giro lungo.
          while (angleX - angleZ > Math.PI / 2 + 0.01) angleX -= Math.PI * 2;
          while (angleX - angleZ < -Math.PI / 2 - 0.01) angleX += Math.PI * 2;
          roofAnnulus(info.cx, info.cz, info.rIn, info.rIn + bandX.width,
            bandX.y, angleZ, angleX);
        } else if (info.owner === 'corner') {
          roofRect(corner.sx * (bandX.inner + bandX.outer) / 2,
            corner.sz * (bandZ.inner + bandZ.outer) / 2,
            bandX.width, bandZ.width, bandX.y);
          innerEdge(corner.sx * bandX.inner, corner.sz * bandZ.inner,
            corner.sx * bandX.outer, corner.sz * bandZ.inner, bandX.y, 0, -corner.sz);
          innerEdge(corner.sx * bandX.inner, corner.sz * bandZ.inner,
            corner.sx * bandX.inner, corner.sz * bandZ.outer, bandX.y, -corner.sx, 0);
        }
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
            g.font = '900 40px system-ui'; g.fillText('CAMPIONI', w / 2, 176, w - 36);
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
            g.fillText(entry.season ? `RITIRATO ${entry.season}` : 'RITIRATO', w / 2, 262, 108);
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
      const length = host ? (host.kind === 'corner' ? 34 : (host.id === 'nord' || host.id === 'sud' ? 112 : 62)) : 112;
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
      crane.position.set(0, 0, (changed.depth || 15) / 2 + 13);
      crane.rotation.y = 0.35;
      group.add(crane);
    }
    requestRender();
  }

  return view;
}
