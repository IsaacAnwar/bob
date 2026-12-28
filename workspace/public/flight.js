import * as THREE from "/three.js";

const DEPTH = 1100;
const TRAIL = 46;
const LINES = [[0.4, 0.7], [0.18, 0.74], [-0.04, 0.66], [-0.26, 0.42]];
const CORNERS = ["N", "C", "W", "K", "T"];
const FLAT = { N: [0, 0.65, 0], C: [0.5, 0.65, -0.1], W: [0.5, -0.65, -0.07], K: [0.13, -0.65, -0.01], T: [0, -0.65, 0] };
const FOLDED = { N: [0, 0.78, 0], C: [0.17, -0.04, 0.055], W: [0.6, -0.6, 0.09], K: [0.035, -0.6, 0], T: [0, -0.56, -0.34] };
const FACES = [[0, 1, 2], [0, 2, 3], [0, 3, 4]];
const CREASES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 2], [0, 3]];

const clamp = (value) => Math.min(1, Math.max(0, value));
const smooth = (from, to, value) => { const t = clamp((value - from) / (to - from)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

function spring(state, target, stiffness, damping, dt) {
  state.speed += ((target - state.at) * stiffness - state.speed * damping) * dt;
  state.at += state.speed * dt;
}
const still = (at) => ({ at, speed: 0 });

function dot(stops) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const brush = canvas.getContext("2d");
  const fill = brush.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, alpha] of stops) fill.addColorStop(at, `rgba(255,255,255,${alpha})`);
  brush.fillStyle = fill;
  brush.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

export function createFlight() {
  const canvas = document.createElement("canvas");
  canvas.className = "flight";
  canvas.setAttribute("aria-hidden", "true");
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setClearColor(0, 0);
  document.body.append(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 100, 3000);
  camera.position.z = DEPTH;
  const sun = new THREE.DirectionalLight(0xffffff, 2.3);
  sun.position.set(-0.5, 1, 1.1);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8fa3d4, 1.7), sun);

  const corners = new Float32Array(CORNERS.length * 2 * 3);
  const places = new THREE.BufferAttribute(corners, 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", places);
  geometry.setIndex([...FACES.flat(), ...FACES.flatMap(([a, b, c]) => [a + 5, c + 5, b + 5])]);
  const creases = new THREE.BufferGeometry();
  creases.setAttribute("position", places);
  creases.setIndex([...CREASES.flat(), ...CREASES.flat().map((index) => index + 5)]);
  const paper = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, flatShading: true, transparent: true });
  const edge = new THREE.LineBasicMaterial({ transparent: true });
  const ink = new THREE.MeshBasicMaterial({ transparent: true });
  const model = new THREE.Group();
  const sheet = new THREE.Mesh(geometry, paper);
  const outline = new THREE.LineSegments(creases, edge);
  sheet.frustumCulled = outline.frustumCulled = false;
  model.add(sheet, outline);
  const written = LINES.map(([y]) => {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.05).translate(0.5, 0, 0), ink);
    line.position.set(-0.37, y, 0.012);
    model.add(line);
    return line;
  });
  scene.add(model);

  const shade = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x0a0e19, map: dot([[0, 1], [0.45, 0.5], [1, 0]]), transparent: true, depthWrite: false }));
  shade.renderOrder = -1;
  scene.add(shade);

  const trailPlaces = new THREE.BufferAttribute(new Float32Array(TRAIL * 3), 3);
  const trailColors = new THREE.BufferAttribute(new Float32Array(TRAIL * 4), 4);
  const trailShape = new THREE.BufferGeometry();
  trailShape.setAttribute("position", trailPlaces);
  trailShape.setAttribute("color", trailColors);
  const trail = new THREE.Points(trailShape, new THREE.PointsMaterial({ size: 5, sizeAttenuation: false, map: dot([[0, 1], [0.7, 1], [0.95, 0]]), vertexColors: true, transparent: true, depthWrite: false }));
  trail.frustumCulled = false;
  scene.add(trail);

  const pen = new THREE.Color();
  const at = { x: still(0), y: still(0), size: still(0), fold: still(1), ink: still(0) };
  const goal = { x: 0, y: 0, size: 0, fold: 1, ink: 0 };
  const turn = new THREE.Quaternion();
  const wanted = new THREE.Quaternion();
  const lean = new THREE.Quaternion();
  const twist = new THREE.Quaternion();
  const angles = new THREE.Euler();
  const across = new THREE.Vector3(1, 0, 0);
  const along = new THREE.Vector3(0, 1, 0);
  const upward = new THREE.Vector3(0, 0, 1);
  const crumbs = [];
  let mode = "hidden";
  let flight = null;
  let waiting = null;
  let nudge = 0;
  let before = 0;
  let running = false;
  let leaving = 0;

  function resize() {
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.fov = Math.atan(innerHeight / 2 / DEPTH) * 360 / Math.PI;
    camera.updateProjectionMatrix();
  }
  function recolor() {
    const style = getComputedStyle(document.documentElement);
    pen.set(style.getPropertyValue("--pen").trim());
    paper.color.copy(pen);
    ink.color.set(style.getPropertyValue("--page").trim());
    edge.color.set(style.getPropertyValue("--page").trim());
  }

  function shape(fold) {
    const first = smooth(0, 0.55, fold);
    const second = smooth(0.4, 1, fold);
    CORNERS.forEach((name, index) => {
      const t = name === "C" ? first : second;
      const lift = name === "C" ? Math.sin(Math.PI * first) * 0.32 : 0;
      const [x, y, z] = [0, 1, 2].map((axis) => mix(FLAT[name][axis], FOLDED[name][axis], t));
      places.setXYZ(index, x, y, z + lift);
      places.setXYZ(index + 5, -x, y, z + lift);
    });
    places.needsUpdate = true;
  }

  function point(path, t) {
    const [end, side] = [path.end(), 1 - t];
    const bend = { x: mix(path.x, end.x, 0.42), y: Math.min(path.y, end.y) - Math.min(170, 60 + Math.abs(path.x - end.x) * 0.16) };
    return { x: side * side * path.x + 2 * side * t * bend.x + t * t * end.x, y: side * side * path.y + 2 * side * t * bend.y + t * t * end.y };
  }

  function step(now, dt) {
    let roll = 0;
    let heading = 0.72;
    let alpha = 1;
    if (mode === "fly") {
      const time = (now - flight.start) / 1000;
      const t = clamp((time - 0.2) / 0.92);
      const eased = t < 0.5 ? 2 * t * t : 1 - ((2 - 2 * t) ** 2) / 2;
      const here = point(flight, eased);
      const next = point(flight, Math.min(1, eased + 0.02));
      const last = point(flight, Math.max(0, eased - 0.02));
      goal.fold = 1;
      at.x.at = here.x;
      at.y.at = here.y - Math.sin(clamp(time / 0.4) * Math.PI) * 14;
      at.x.speed = at.y.speed = 0;
      goal.size = mix(flight.size, 62, smooth(0, 0.4, t)) * mix(1, 0.42, smooth(0.62, 1, t));
      heading = Math.atan2(-(next.y - last.y), next.x - last.x) - Math.PI / 2;
      roll = smooth(0.24, 0.72, t) * Math.PI * 2;
      alpha = 1 - smooth(0.9, 1, t);
      const crumb = crumbs.at(-1);
      if (t > 0.03 && t < 0.94 && (!crumb || Math.hypot(crumb.x - at.x.at, crumb.y - at.y.at) > 15)) {
        crumbs.push({ x: at.x.at, y: at.y.at, born: now });
        if (crumbs.length > TRAIL) crumbs.shift();
      }
      if (t >= 1) {
        const done = flight.landed;
        mode = "hidden";
        flight = null;
        at.size.at = goal.size = 0;
        at.size.speed = 0;
        done?.();
        if (waiting) { const [name, place] = waiting; waiting = null; cue(name, place); }
      }
    } else {
      if (mode === "hidden" || (leaving && now > leaving)) goal.size = 0;
      spring(at.x, goal.x, 210, 24, dt);
      spring(at.y, goal.y, 210, 24, dt);
    }
    spring(at.size, goal.size, 260, mode === "open" ? 19 : 26, dt);
    spring(at.fold, goal.fold, mode === "fly" ? 190 : 90, mode === "fly" ? 26 : 17, dt);
    spring(at.ink, goal.ink, 120, 20, dt);
    nudge *= Math.exp(-7 * dt);

    const fold = clamp(at.fold.at);
    const sway = now / 1000;
    twist.setFromEuler(angles.set(-0.34 + Math.sin(sway * 1.3) * 0.07 + nudge * 0.22, 0.42 + Math.sin(sway * 0.9) * 0.12, -0.1 + Math.sin(sway * 1.1) * 0.04 + nudge * 0.1));
    lean.setFromAxisAngle(across, -0.92 + (mode === "fly" ? 0 : Math.sin(sway * 2.1) * 0.08));
    wanted.copy(lean);
    wanted.multiply(lean.setFromAxisAngle(upward, heading));
    wanted.multiply(lean.setFromAxisAngle(along, mode === "fly" ? roll : clampSpeed(at.x.speed / 900) + Math.sin(sway * 1.7) * 0.14));
    twist.slerp(wanted, smooth(0.25, 0.95, fold));
    if (mode === "fly") turn.slerp(twist, 1 - Math.exp(-22 * dt));
    else turn.slerp(twist, 1 - Math.exp(-13 * dt));

    const size = Math.max(0.001, at.size.at);
    const float = mode === "fly" ? 0 : Math.sin(sway * 2.1) * 2.2;
    const x = at.x.at - innerWidth / 2;
    const y = innerHeight / 2 - at.y.at + float;
    model.position.set(x, y, 0);
    model.scale.setScalar(size);
    model.quaternion.copy(turn);
    shape(fold);
    paper.opacity = alpha;
    edge.opacity = alpha * mix(0.2, 0.5, fold);
    ink.opacity = 1 - smooth(0.05, 0.3, fold);
    LINES.forEach(([, width], index) => { written[index].scale.x = Math.max(0.0001, clamp(at.ink.at * LINES.length - index) * width); });
    const high = mode === "fly" ? 26 : 9;
    shade.position.set(x + high * 0.3, y - high - size * 0.18, -80);
    shade.scale.set(size * 1.5, size * 1.15, 1);
    shade.material.opacity = 0.15 * alpha * smooth(26, 50, size);

    for (let index = 0; index < TRAIL; index++) {
      const crumb = crumbs[index];
      const age = crumb ? (now - crumb.born) / 620 : 1;
      trailPlaces.setXYZ(index, crumb ? crumb.x - innerWidth / 2 : 0, crumb ? innerHeight / 2 - crumb.y : 0, -20);
      trailColors.setXYZW(index, pen.r, pen.g, pen.b, crumb ? Math.max(0, 1 - age) * 0.62 : 0);
    }
    trailPlaces.needsUpdate = trailColors.needsUpdate = true;
    while (crumbs.length && now - crumbs[0].born > 620) crumbs.shift();
  }
  const clampSpeed = (value) => Math.max(-0.9, Math.min(0.9, value));

  function frame(now) {
    const passed = Math.min(0.1, Math.max(0.001, (now - before) / 1000));
    before = now;
    const parts = Math.ceil(passed / 0.008);
    if (mode === "fly") step(now, Math.min(passed, 0.016));
    else for (let part = 0; part < parts; part++) step(now, passed / parts);
    renderer.render(scene, camera);
    if (mode === "hidden" && at.size.at < 0.6 && !crumbs.length) {
      running = false;
      renderer.clear();
      canvas.hidden = true;
      return;
    }
    if (leaving && now > leaving) { mode = "hidden"; leaving = 0; }
    requestAnimationFrame(frame);
  }
  function wake() {
    if (running) return;
    running = true;
    canvas.hidden = false;
    recolor();
    before = performance.now();
    requestAnimationFrame(frame);
  }
  function appear(x, y) {
    if (at.size.at > 2) return;
    at.x = still(x);
    at.y = still(y);
    at.size = still(0);
  }

  function cue(name, place = {}) {
    if (mode === "fly") {
      waiting = ["hover", "open"].includes(name) ? [name, place] : name === "gone" ? null : waiting;
      return;
    }
    if (name === "gone") { if (mode !== "hidden") leaving = performance.now() + 110; return; }
    if (name === "type") {
      goal.ink = clamp(place.length / 44);
      nudge = Math.min(1, nudge + 0.45);
      return;
    }
    if (!Number.isFinite(place.x) || !Number.isFinite(place.y)) return;
    leaving = 0;
    const open = name === "open";
    if (at.size.at <= 2) { at.fold = still(open ? 0.7 : 1); at.ink = still(0); }
    appear(place.x, place.y + 10);
    mode = open ? "open" : "hover";
    Object.assign(goal, { x: place.x, y: place.y, size: open ? 58 : 24, fold: open ? 0 : 1, ink: 0 });
    wake();
  }
  function fly(from, end, landed) {
    if (mode === "fly") { landed?.(); return; }
    if (at.size.at <= 2) {
      if (!Number.isFinite(from?.x) || !Number.isFinite(from?.y)) { landed?.(); return; }
      appear(from.x, from.y);
      at.fold = still(0.1);
    }
    leaving = 0;
    mode = "fly";
    flight = { x: at.x.at, y: at.y.at, size: Math.max(44, at.size.at), start: performance.now(), end, landed };
    wake();
  }

  addEventListener("resize", resize);
  new MutationObserver(recolor).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  resize();
  recolor();
  shape(1);
  renderer.render(scene, camera);
  renderer.clear();
  canvas.hidden = true;
  return { cue, fly, state: () => ({ mode, x: at.x.at, y: at.y.at, size: at.size.at, fold: at.fold.at, ink: at.ink.at, running }) };
}
