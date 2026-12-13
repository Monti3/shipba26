import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { esMotor, esCanal, faseEn, posicionBiela } from "../../dominio/visual";

// El eje de profundidad de cámara es espacial. Nunca consulta la posición de la charla.
/**
 * `opciones.secuencial` (solo el ensayo V2): al achicarse, primero se achica la persona con los
 * pies anclados y el referente a la vista; recién después se acerca la cámara. Sin la opción,
 * el comportamiento de Codex (las dos cosas a la vez) no cambia.
 */
export function crearMotor(canvas, opciones = {}) {
  const C = T.Color,
    V = T.Vector3,
    PI = Math.PI,
    tau = PI * 2,
    { min, max, sin, cos } = Math;
  let seed = 412,
    rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const clamp = (x, a = 0, b = 1) => max(a, min(b, x)),
    mix = (a, b, k) => a + (b - a) * k,
    ease = (x) => ((x = clamp(x)), x * x * (3 - 2 * x)),
    step = (a, b, t) => ease((t - a) / (b - a)),
    logmix = (a, b, k) => a * (b / a) ** k;
  const r = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  r.toneMapping = T.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.04;
  let scene = new T.Scene(),
    cam = new T.PerspectiveCamera(40, 1, 0.001, 100),
    world = new T.Group();
  scene.add(world);
  scene.background = new C(0x030816);
  scene.fog = new T.FogExp2(0x071128, 0.12);
  function put(group, o, x = 0, y = 0, z = 0) {
    group.add(o);
    o.position.set(x, y, z);
    return o;
  }
  const group = (g, s = 1) => {
    let a = put(g, new T.Group());
    a.scale.setScalar(s);
    return a;
  };
  function sun(x, y, z, c, i) {
    put(scene, new T.DirectionalLight(c, i), x, y, z);
  }
  scene.add(new T.HemisphereLight(0xc6e4ff, 0x263b68, 1.5));
  sun(-4, 8, 4, 0xf9fbff, 2.45);
  sun(4, 1, -4, 0x55edff, 4);
  sun(-3, 1, -5, 0x9966ff, 4);
  sun(4, 2, 2, 0xff9863, 1.45);
  let env = document.createElement("canvas");
  env.width = 1024;
  env.height = 512;
  let ctx = env.getContext("2d");
  ctx.fillStyle = "#0a142b";
  ctx.fillRect(0, 0, 1024, 512);
  for (let [x, y, w, h, c] of [
    [100, 40, 320, 64, "#c5f1ff"],
    [540, 120, 270, 34, "#ddf2ff"],
    [0, 220, 1024, 15, "#357dbb"],
    [860, 95, 22, 280, "#98f9ff"],
    [285, 85, 25, 255, "#99aaff"],
    [590, 240, 22, 160, "#ffc89e"],
  ]) {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, w, h);
  }
  let tex = new T.CanvasTexture(env);
  tex.mapping = T.EquirectangularReflectionMapping;
  tex.colorSpace = T.SRGBColorSpace;
  scene.environment = tex;
  scene.environmentIntensity = 1.7;
  const mat = (color, metalness = 0.55, roughness = 0.33) =>
      new T.MeshStandardMaterial({ color, metalness, roughness }),
    flat = (color) => new T.MeshBasicMaterial({ color }),
    black = mat(0x0a1020),
    blue = mat(0x18506b),
    steel = mat(0xa2bdd1, 0.86, 0.23),
    copper = mat(0xe58846, 0.78, 0.24),
    gold = mat(0xffbb63, 0.7, 0.24),
    violet = mat(0x493077),
    silicon = mat(0x173548, 0.8, 0.19),
    ice = flat(0x57f5ff),
    fire = flat(0xffbd52);
  const cube = new T.BoxGeometry(),
    ball = new T.SphereGeometry(1, 24, 16),
    cyl = new T.CylinderGeometry(1, 1, 1, 16);
  function mesh(g, geo, m, x = 0, y = 0, z = 0) {
    return put(g, new T.Mesh(geo, m), x, y, z);
  }
  function box(g, m, x, y, z, w, h, d, b = 0) {
    let o = mesh(g, b ? new RoundedBoxGeometry(w, h, d, 2, b) : cube, m, x, y, z);
    if (!b) o.scale.set(w, h, d);
    return o;
  }
  function batch(g, geo, m, parts) {
    if (!parts.length) return;
    let o = put(g, new T.InstancedMesh(geo, m, parts.length)),
      a = new T.Object3D();
    parts.forEach(([x, y, z, w, h = w, d = w, col, rot = 0], i) => {
      a.position.set(x, y, z);
      a.scale.set(w, h, d);
      a.rotation.y = rot;
      a.updateMatrix();
      o.setMatrixAt(i, a.matrix);
      if (col) o.setColorAt(i, new C(col));
    });
    return o;
  }
  function line(g, pts, c, alpha = 0.5) {
    let m = new T.LineBasicMaterial({
      color: c,
      transparent: true,
      opacity: alpha,
      depthWrite: false,
      blending: T.AdditiveBlending,
    });
    return put(
      g,
      new T.LineSegments(new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(pts, 3)), m),
    );
  }
  function circle(g, x, y, z, rad, c, alpha = 0.5, arc = 1) {
    let p = [];
    for (let i = 0; i < 160; i++)
      for (let j of [i, i + 1]) p.push(rad * cos(((tau * j) / 160) * arc), 0, rad * sin(((tau * j) / 160) * arc));
    let o = line(g, p, c, alpha);
    o.position.set(x, y, z);
    return o;
  }
  let sprite = document.createElement("canvas");
  sprite.width = sprite.height = 128;
  let con = sprite.getContext("2d"),
    gr = con.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let [k, v] of [
    [0, 1],
    [0.08, 0.82],
    [0.23, 0.46],
    [0.55, 0.13],
    [1, 0],
  ])
    gr.addColorStop(k, "rgba(255,255,255," + v + ")");
  con.fillStyle = gr;
  con.fillRect(0, 0, 128, 128);
  let halo = new T.CanvasTexture(sprite);
  function glow(g, x, y, z, w, c, a = 0.6) {
    let o = put(
      g,
      new T.Sprite(
        new T.SpriteMaterial({
          map: halo,
          color: c,
          opacity: a,
          transparent: true,
          depthWrite: false,
          blending: T.AdditiveBlending,
        }),
      ),
      x,
      y,
      z,
    );
    o.scale.setScalar(w);
    return o;
  }
  function haze(g, x, y, z, w, h, c, a) {
    let o = mesh(
      g,
      new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial({
        map: halo,
        color: c,
        opacity: a,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        side: T.DoubleSide,
      }),
      x,
      y,
      z,
    );
    o.rotation.x = -PI / 2;
    return o;
  }
  let dust = group(scene),
    stars = [];
  for (let i = 0; i < 2300; i++) {
    stars.push(rand() * 5 - 2.5, rand() * 3 - 1.5, rand() * 5 - 2.5);
  }
  dust.add(
    new T.Points(
      new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(stars, 3)),
      new T.PointsMaterial({
        size: 0.005,
        map: halo,
        color: 0x91dfff,
        transparent: true,
        opacity: 0.76,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    ),
  );

  // Maniquí articulado original. Un solo buffer para los dos sujetos y el viajero.
  const segmentos = [];
  function cuerpo(x, y, z, w, h, d, rot = 0) {
    const a = new T.SphereGeometry(1, 20, 14);
    a.scale(w, h, d);
    a.rotateZ(rot);
    a.translate(x, y, z);
    segmentos.push(a);
  }
  cuerpo(0, 0.923, 0, 0.055, 0.077, 0.061);
  cuerpo(0, 0.844, 0, 0.034, 0.062, 0.036);
  cuerpo(0, 0.733, 0, 0.122, 0.123, 0.067);
  cuerpo(0, 0.621, 0, 0.081, 0.12, 0.057);
  cuerpo(0, 0.535, 0, 0.098, 0.079, 0.066);
  for (const i of [-1, 1]) {
    cuerpo(i * 0.113, 0.788, 0, 0.048, 0.049, 0.051);
    cuerpo(i * 0.145, 0.711, 0, 0.037, 0.107, 0.04, 0.32 * i);
    cuerpo(i * 0.183, 0.56, 0.008, 0.028, 0.093, 0.031, 0.14 * i);
    cuerpo(i * 0.196, 0.452, 0.017, 0.021, 0.05, 0.028, 0.08 * i);
    cuerpo(i * 0.062, 0.387, 0, 0.051, 0.155, 0.054, 0.07 * i);
    cuerpo(i * 0.073, 0.263, 0.008, 0.034, 0.045, 0.038);
    cuerpo(i * 0.08, 0.162, 0, 0.035, 0.118, 0.038, 0.06 * i);
    cuerpo(i * 0.083, 0.037, 0.027, 0.034, 0.036, 0.069);
  }
  const geom = mergeGeometries(segmentos);
  function human(ghost) {
    let g = group(world),
      m = new T.ShaderMaterial({
        uniforms: {
          time: { value: 0 },
          base: { value: new C(ghost ? 0x173d8b : 0xb14b18) },
          rim: { value: new C(ghost ? 0x54dfff : 0xffce78) },
        },
        vertexShader: `varying vec3 n,v,p;void main(){p=position;n=normalMatrix*normal;vec4 mv=modelViewMatrix*vec4(position,1.);v=-mv.xyz;gl_Position=projectionMatrix*mv;}`,
        fragmentShader: `
 varying vec3 n,v,p; uniform float time;uniform vec3 base,rim;
 void main(){vec3 N=normalize(n);float f=pow(1.-abs(dot(N,normalize(v))),2.2);
 float key=max(dot(N,normalize(vec3(-.5,.8,.45))),0.);
 float k=fract(p.y*145.);float bands=smoothstep(.82,1.,k);
 float scan=exp(-abs(p.y-fract(time*.12))*46.);
 vec3 col=base*(.17+key*.94)+rim*(1.8*f+.14*bands+.7*scan+.04)+vec3(1.)*pow(key,16.)*.65;
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
      });
    mesh(g, geom, m);
    let w = mesh(
      g,
      geom,
      new T.MeshBasicMaterial({
        color: ghost ? 0x99ebff : 0xffcd87,
        wireframe: true,
        transparent: true,
        opacity: ghost ? 0.16 : 0.078,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    );
    w.scale.setScalar(1.0004);
    let col = ghost ? 0x2d73ff : 0xff7926;
    haze(g, 0, 0.0005, 0, 0.65, 0.55, col, 0.95);
    glow(g, 0, 0.5, -0.09, 1.55, col, 0.48);
    for (let k of [0.155, 0.17, 0.25]) circle(g, 0, 0.002, 0, k, col, 0.78);
    let ticks = [];
    for (let i = 0; i < 100; i++) {
      let a = (i * tau) / 100;
      for (let d of [0.25, i % 5 ? 0.259 : 0.275]) ticks.push(d * cos(a), 0.003, d * sin(a));
    }
    line(g, ticks, col, 0.75);
    return { g, m };
  }
  const beacon = glow(world, 0, 0, 0, 1, 0xffb236, 0.98);
  let ref = human(true),
    actor = human(false);
  ref.g.position.set(-0.91, -0.004, -0.16);
  ref.g.scale.setScalar(1.75);
  ref.g.rotation.y = 0.52;
  actor.g.rotation.y = -0.45;
  let floor = group(world);
  box(floor, mat(0x030718, 0.22, 0.87), 0, -0.026, 0, 180, 0.04, 180);

  let grid = [];
  for (let i = -100; i <= 100; i++) {
    let x = i / 10;
    grid.push(x, -0.005, -10, x, -0.005, 10, -10, -0.005, x, 10, -0.005, x);
  }
  line(floor, grid, 0x369bd9, 0.15);
  for (let i of [0.68, 1.9, 1.92, 3.3, 4.4]) circle(floor, -0.45, -0.004, 0, i, 0x5d9bfc, 0.4);
  let background = group(scene);
  glow(background, -0.32, 0.04, -0.52, 2.4, 0x264ea2, 0.69);
  glow(background, 0.47, 0.12, -0.7, 2, 0x38288e, 0.56);
  let chip = group(world, 0.004),
    board = group(chip);
  board.position.y = -1.005;
  box(board, mat(0x05101c, 0.47, 0.58), 0, -0.14, 0, 200, 0.24, 200);
  let traces = [],
    pins = [],
    smd = [],
    pad = [],
    lit = [];
  for (let side = 0; side < 4; side++) {
    let a = PI * 0.5 * side,
      cs = cos(a),
      sn = sin(a);
    let at = (x, y, z) => [x * cs - z * sn, y, x * sn + z * cs];
    for (let i = -32; i <= 32; i++) {
      let x = i * 0.149,
        end = 8 + rand() * 20,
        off = x * 0.68,
        turn = 5.8 + rand() * 2;
      let path = [
        [x, 5],
        [x, turn],
        [x + off, turn + Math.abs(off)],
        [x + off, end],
      ];
      for (let n = 1; n < 4; n++) {
        let [u, v] = path[n - 1],
          [j, k] = path[n],
          b = Math.atan2(j - u, k - v) - a;
        traces.push([
          ...at((j + u) / 2, 0, (k + v) / 2),
          0.027,
          0.015,
          Math.hypot(j - u, k - v),
          i % 5 ? 0x588392 : 0xe6ac68,
          b,
        ]);
      }
      pins.push([...at(x, 0.255, 5.005), 0.092, 0.43, 0.31, null, -a]);
      pins.push([...at(x, 0.048, 5.22), 0.095, 0.084, 0.36, null, -a]);
      pad.push([...at(x + off, 0.012, end), 0.073, 0.028, 0.073]);
      if (!(i % 6)) lit.push([...at(x, 0.48, 5.08), 0.075, 0.045, 0.16, null, -a]);
    }
    for (let n = 0; n < 98; n++) {
      let x = rand() * 35 - 17,
        z = 8 + rand() * 14;
      smd.push([...at(x, 0.155, z), 0.56, 0.3, 0.31, null, -a]);
      for (let d of [-0.31, 0.31]) smd.push([...at(x + d, 0.15, z), 0.1, 0.29, 0.32, 0xc0cad9, -a]);
      smd[smd.length - 3][6] = 0x192335;
    }
  }
  batch(board, cube, mat(0xffffff), traces);
  batch(board, cube, gold, pins);
  batch(board, cyl, gold, pad);
  batch(board, cube, ice, lit);
  batch(board, cube, mat(0xffffff), smd);
  let pack = group(chip);
  box(pack, black, 0, -0.66, 0, 10, 0.61, 10, 0.14);
  box(pack, copper, 0, -0.354, 0, 9.75, 0.04, 9.75, 0.018);
  box(pack, blue, 0, -0.29, 0, 9.68, 0.1, 9.68, 0.045);
  for (let k = 0; k < 4; k++) {
    let edge = group(pack);
    edge.rotation.y = (k * PI) / 2;
    box(edge, steel, 0, -0.145, 3.66, 8, 0.17, 0.68, 0.045);
    box(edge, ice, 0, -0.05, 3.41, 6.61, 0.018, 0.022);
    for (let i = -11; i <= 11; i++) box(edge, i % 4 ? gold : steel, i * 0.36, -0.156, 4.39, 0.21, 0.17, 0.34);
    glow(edge, 0, 0, 3.66, 2.7, 0x0af0ff, 0.38);
  }
  let plates = [],
    tiles = [],
    vias = [],
    seams = [];
  for (let i = -5; i < 5; i++)
    for (let j = -5; j < 5; j++) {
      let x = (i + 0.5) * 0.647,
        z = (j + 0.5) * 0.647;
      tiles.push([
        x,
        -0.09,
        z,
        0.631,
        0.176,
        0.63,
        [0x173656, 0x352157, 0x12515d, 0x174281, 0x233960][Math.floor(rand() * 5)],
      ]);
      for (let a = 0; a < 9; a++)
        for (let b = 0; b < 4; b++) {
          let col = [0x8fb3d2, 0xf4c77b, 0x6fedec, 0x8c92fc][Math.floor(rand() * 4)];
          vias.push([x + (a - 4) * 0.065, 0.001, z + (b - 1.5) * 0.151, 0.043, 0.003, 0.123, col]);
        }
      seams.push([x + 0.319, 0.002, z, 0.006, 0.005, 0.641], [x, 0.002, z + 0.319, 0.637, 0.005, 0.005]);
    }
  batch(pack, cube, mat(0xffffff, 0.62, 0.22), tiles);
  batch(pack, cube, mat(0xffffff, 0.78, 0.24), vias);
  batch(pack, cube, ice, seams);
  for (let s of [-1, 1]) {
    let p = group(chip);
    plates.push(p);
    box(p, silicon, s * 1.637, -0.022, 0, 3.27, 0.06, 6.57, 0.027);
    for (let i = 0; i < 12; i++)
      box(p, i % 4 ? steel : copper, s * (0.5 + i * 0.175), 0.005, -2.4, 0.059, 0.009, 0.59);
    for (let i = 0; i < 4; i++) box(p, i % 2 ? steel : gold, s * 1.63, 0.005, 2.3 + i * 0.08, 2.25, 0.012, 0.024);
    box(p, ice, s * 3.16, 0.005, 0, 0.014, 0.008, 6.29);
    box(p, ice, s * 0.025, 0.005, 0, 0.009, 0.008, 6.29);
  }
  let pulses = [];
  for (let j = 0; j < 24; j++) {
    let o = group(board);
    let a = mesh(o, ball, j % 3 ? ice : fire);
    a.scale.set(0.031, 0.04, 0.12);
    glow(o, 0, 0, 0, 0.8, j % 3 ? 0x27faff : 0xff9508, 0.9);
    pulses.push(o);
  }
  let die = group(world, 1e-4),
    fine = [],
    fineLines = [];
  for (let z = -24; z <= 24; z++)
    for (let x = -24; x <= 24; x++) {
      if (!x && !z) continue;
      let y = -0.03 - rand() * 0.07;
      fine.push([x * 0.5, y, z * 0.5, 0.465, 0.088, 0.46, [0x394767, 0x21355e, 0x135770, 0x534379][(rand() * 4) | 0]]);
      for (let i = -2; i <= 2; i++)
        fineLines.push([
          x * 0.5 + 0.081 * i,
          y + 0.047,
          z * 0.5,
          0.043,
          0.017,
          0.409,
          rand() > 0.5 ? 0x52bfef : 0xe9bb71,
        ]);
    }
  batch(die, cube, mat(0xffffff), fine);
  batch(die, cube, mat(0xffffff), fineLines);
  let micro = group(world, 1e-6),
    towers = [],
    roads = [],
    metal = [],
    channels = [];
  for (let i = -13; i <= 13; i++)
    for (let j = -13; j <= 13; j++) {
      if (Math.abs(i) < 2 && Math.abs(j) < 2) continue;
      let x = i * 1.48,
        z = j * 1.48,
        h = 0.2 + 1.7 * rand();
      towers.push([x, -h / 2, z, 1.26, h, 1.26, rand() > 0.45 ? 0x1b4472 : 0x263360]);
      for (let k = -2; k <= 2; k++)
        metal.push([x + 0.21 * k, 0.035, z, 0.12, 0.07, 1.14, rand() > 0.55 ? 0xdb9453 : 0x60c6e4]);
    }
  batch(micro, cube, mat(0xffffff), towers);
  batch(micro, cube, mat(0xffffff, 0.7), metal);
  let flow = [],
    signals = [];
  for (let j = 0; j < 9; j++) {
    let a = group(micro);
    mesh(a, ball, ice).scale.setScalar(0.024);
    glow(a, 0, 0, 0, 0.43, 0x00efff, 0.32);
    signals.push(a);
  }
  let shaft = group(micro),
    guide = [];
  for (let j = 0; j < 3; j++) {
    let a = mesh(shaft, cyl, j === 1 ? copper : gold, 0, -4.4 + j * 0.065, 0);
    a.scale.set(j === 1 ? 0.082 : 0.07, 6.71, 0.07);
  }
  for (let i = 0; i < 86; i++) {
    let m = mesh(shaft, cyl, i % 6 === 0 ? ice : steel, 0, -0.97 - i * 0.079, 0);
    m.scale.set(0.085, i % 6 === 0 ? 0.017 : 0.005, 0.085);
  }
  for (let i = 0; i < 250; i++)
    for (let j of [i, i + 1]) guide.push(0.143 * cos(j * 0.25), -1.05 - j * 0.026, 0.143 * sin(j * 0.25));
  line(shaft, guide, 0x48eaff, 0.62);
  let loops = [];
  for (let i = 0; i < 7; i++) {
    let m = circle(shaft, 0, 0, 0, 0.11, 0x6efcff, 0.9);
    loops.push(m);
  }

  for (let j = 0; j < 7; j++) {
    let a = group(micro);
    let m = mesh(a, cyl, copper);
    m.scale.set(0.085, 7.8, 0.085);
    for (let i = 0; i < 19; i++) {
      let m = mesh(a, cyl, i % 4 ? steel : ice, 0, i * 0.408 - 3.69, 0);
      m.scale.set(0.093, 0.046, 0.093);
    }
    a.position.set(1.9 * cos((j * tau) / 7), -4.14, 1.9 * sin((j * tau) / 7));
  }

  for (let l = 0; l < 10; l++) {
    let y = -0.52 - l * 0.78;
    let pattern = group(micro);
    pattern.rotation.y = (PI / 2) * (l % 2);
    let bars = [],
      links = [],
      thin = [];
    for (let j = -14; j <= 14; j++) {
      if (!j) continue;
      let x = j * 1.09;
      bars.push([x, y, 0, 0.54, 0.26, 34]);
      thin.push([x - 0.223, y + 0.134, 0, 0.014, 0.012, 34]);
      for (let k = -13; k <= 13; k++)
        if (rand() < 0.26 && k !== 0) links.push([x, y - 0.39, k * 1.09, 0.143, 0.69, 0.143]);
      if (Math.abs(j) < 6 && j % 2) {
        let a = group(pattern);
        mesh(a, ball, ice).scale.set(0.043, 0.037, 0.171);
        glow(a, 0, 0, 0, 0.8, 0x05ffff, 0.94);
        a.position.set(x, y + 0.18, 0);
        flow.push(a);
      }
    }
    batch(pattern, cube, l % 2 ? copper : gold, bars);
    batch(pattern, cyl, steel, links);
    batch(pattern, cube, ice, thin);
  }
  for (let i = -11; i <= 11; i++)
    for (let j = -12; j <= 12; j++) {
      if (!i && !j) continue;
      let x = i * 0.074,
        z = j * 0.071;
      roads.push([x, -8.63, z, 0.066, 0.05, 0.063], [x, -8.595, z, 0.048, 0.022, 0.012]);
    }
  batch(micro, cube, blue, roads);
  box(micro, black, 0, -8.72, 0, 33, 0.1, 33);
  let gate = group(world, 1e-8);
  gate.position.y = -8.61e-6;
  let base = group(gate),
    oxide = mat(0x0797aa, 0.44, 0.2);
  box(base, silicon, 0, -1.23, 0, 12, 0.97, 8, 0.09);
  box(base, violet, 0, -0.79, 0, 11.98, 0.085, 7.99);
  for (let s of [-1, 1]) {
    box(base, steel, 3.79 * s, -0.31, 0, 2.54, 0.92, 4.3, 0.11);
    box(base, blue, 3.79 * s, 0.29, 0, 2.55, 0.36, 4.28, 0.06);
    box(base, gold, 3.79 * s, 0.53, 0, 2.53, 0.15, 4.27, 0.045);
    for (let d of [-1.35, 0, 1.35]) {
      let a = mesh(base, cyl, copper, s * 3.79, 1.28, d);
      a.scale.set(0.38, 1.36, 0.38);
    }
    box(base, copper, 3.79 * s, 2.02, 0, 1.3, 0.27, 4.4, 0.07);
  }
  let gateTop = group(base);
  let glass = mat(0x37cbff, 0.48, 0.18);
  glass.transparent = true;
  glass.opacity = 0.28;
  glass.depthWrite = false;
  let tubes = group(base);
  for (let j = -1; j <= 1; j++) {
    let z = j * 1.34;
    mesh(tubes, new T.CylinderGeometry(0.123, 0.123, 5.06, 36, 1, true), glass, 0, 0.32, z).rotation.z = PI / 2;
    for (let k = -8; k <= 8; k++) circle(tubes, k * 0.308, 0.32, z, 0.125, 0x30ebff, 0.48).rotation.z = PI / 2;
    box(base, blue, 0, -0.24, z, 5.08, 0.94, 0.51, 0.07);
    for (let s of [-1, 1]) box(base, oxide, 1.82 * s, 0.12, z, 1.38, 0.29, 0.55, 0.05);
    box(gateTop, oxide, 0, 0.247, z, 1.86, 0.17, 0.7, 0.04);
    for (let s of [-1, 1]) box(gateTop, oxide, 0, -0.11, z + 0.337 * s, 1.86, 0.77, 0.13, 0.035);
    for (let i = 0; i < 18; i++) {
      let a = group(base);
      mesh(a, ball, ice).scale.setScalar(0.054);
      glow(a, 0, 0, 0, 0.39, 0x24faff, 1);
      channels.push([a, z, i]);
    }
  }
  box(gateTop, gold, 0, 0.6, 0, 1.68, 0.53, 4.62, 0.085);
  for (let i of [-2, -0.67, 0.67, 2]) box(gateTop, copper, 0, 0.02, i, 1.64, 1, 0.46, 0.07);
  for (let j = -5; j <= 5; j++) box(gateTop, black, 0, 0.871, j * 0.37, 1.32, 0.017, 0.043);
  let gateGlow = haze(base, 0, 0.33, 0, 5, 4, 0x02fdff, 0.65);
  let onlight = put(base, new T.PointLight(0x00eaff, 0, 7), 0, 1, 1.5);
  let pins2 = [],
    wires2 = [];
  for (let i = -12; i <= 12; i++) {
    for (let j = -8; j <= 8; j++) {
      let x = i * 1.3,
        z = j * 1.3;
      if (Math.abs(x) < 5.7 && Math.abs(z) < 3.2) continue;
      pins2.push([x, -0.698, z, 0.32, 0.13, 0.32]);
      wires2.push([x, -0.705, z, 0.043, 0.035, 1.27]);
    }
  }
  batch(base, cyl, gold, pins2);
  batch(base, cube, copper, wires2);
  box(base, black, 0, -1.15, 0, 36, 0.75, 24);
  let lattice = group(world, 5.43e-10);
  lattice.position.y = gate.position.y + 2.3e-9;
  let atoms = [],
    rods = [],
    temp = new T.Object3D(),
    verts = [
      [0, 0, 0],
      [0, 0.5, 0.5],
      [0.5, 0, 0.5],
      [0.5, 0.5, 0],
    ],
    offsets = [
      [1, 1, 1],
      [-1, -1, 1],
      [-1, 1, -1],
      [1, -1, -1],
    ];
  for (let i = -3; i <= 3; i++)
    for (let j = -3; j <= 3; j++)
      for (let k = -3; k <= 3; k++)
        for (let v of verts) {
          let p = new V(i + v[0], j + v[1], k + v[2]);
          if (p.length() > 2.35) continue;
          for (let d of [0, 0.25]) {
            let q = p.clone().addScalar(d);
            atoms.push([...q.toArray(), 0.104, 0.104, 0.104, q.length() < 0.49 ? 0xff9e45 : 0x2c72af]);
          }
          for (let v of offsets) {
            let off = new V(...v).multiplyScalar(0.25);
            temp.position.copy(p).addScaledVector(off, 0.5);
            temp.scale.set(0.017, off.length(), 0.017);
            temp.quaternion.setFromUnitVectors(new V(0, 1, 0), off.normalize());
            temp.updateMatrix();
            rods.push(temp.matrix.clone());
          }
        }
  batch(lattice, new T.SphereGeometry(1, 16, 10), mat(0xffffff, 0.63, 0.19), atoms);
  let links = put(lattice, new T.InstancedMesh(new T.CylinderGeometry(1, 1, 1, 6), mat(0x458cbe, 0.65), rods.length));
  rods.forEach((m, i) => links.setMatrixAt(i, m));
  for (let a of offsets) glow(lattice, a[0] * 0.25, a[1] * 0.25, a[2] * 0.25, 0.6, 0xff8742, 0.58);
  glow(lattice, 0, 0, 0, 0.73, 0xff6f21, 0.75);
  const charge = [];
  for (let i = 0; i < 17; i++) {
    let o = group(lattice);
    mesh(o, ball, ice).scale.setScalar(0.027);
    glow(o, 0, 0, 0, 0.35, 0x00ffff, 0.93);
    charge.push(o);
  }
  const macro = group(scene),
    hair = group(macro),
    wire = group(macro),
    person = actor.g.clone();
  macro.add(person);
  person.position.set(1.22, 0.5, 0);
  person.rotation.y = -0.38;
  hair.position.set(-1.23, 0, 0);
  wire.position.x = 1.22;
  for (let [part, R, m] of [
    [hair, 1.5, mat(0x37161a, 0.27, 0.52)],
    [wire, 0.5, gold],
  ]) {
    let tube = mesh(part, new T.CylinderGeometry(R, R, 42, 96), m, 0, 0, -19);
    tube.rotation.x = PI / 2;
    let strands = [],
      rings = [];
    for (let j = 0; j < 270; j++) {
      let a = (tau * j) / 270,
        r = R * 1.001;
      strands.push(r * sin(a), r * cos(a), 2, r * sin(a), r * cos(a), -40);
      let f = rand() ** 0.48 * R * 0.99;
      rings.push([f * sin(a), f * cos(a), 2, 0.015, 0.015, 0.004]);
    }
    line(part, strands, part === hair ? 0xffab69 : 0xffcc44, part === hair ? 0.19 : 0.35);
    batch(part, ball, part === hair ? mat(0x814332) : copper, rings);
    for (let j = 0; j < 42; j++) {
      let c = circle(part, 0, 0, 1.92 - j, R * 1.002, part === hair ? 0xdb9278 : 0xffeb89, 0.27);
      c.rotation.x = PI / 2;
    }
  }
  const travelers = [];
  for (let j = 0; j < 24; j++) {
    let q = group(wire);
    mesh(q, ball, ice).scale.set(0.018, 0.018, 0.22);
    glow(q, 0, 0, 0, 0.45, 0x00ecff, 0.8);
    travelers.push(q);
  }
  let pads = [];
  for (let i = -9; i <= 9; i++)
    for (let j = -7; j < 8; j++)
      pads.push([i * 1.12, j * 1.12, -40.5, 1.07, 1.07, 0.45, [0x235986, 0x233a67, 0x553670][(rand() * 3) | 0]]);
  batch(macro, cube, mat(0xffffff), pads);
  box(macro, copper, 1.22, 0, -40, 3, 3, 0.3);
  for (let j = 0; j < 5; j++) circle(macro, 1.22, 0, -39.79, 0.62 + j * 0.18, 0x4cffff, 0.8).rotation.x = PI / 2;
  const stack = group(scene),
    runners = [],
    levels = [];
  for (let j = 0; j < 10; j++) {
    let level = group(stack);
    levels.push(level);
    level.position.y = (j - 4.5) * 0.62;
    level.rotation.y = ((j % 2) * PI) / 2;
    let tracks = [],
      rails = [],
      columns = [];
    for (let i = -8; i <= 8; i++) {
      let x = i * 0.4;
      tracks.push([x, 0, 0, 0.248, 0.142, 6.65]);
      rails.push([x + 0.107, 0.075, 0, 0.017, 0.01, 6.64]);
      if (j) for (let k = -8; k <= 8; k++) if (rand() < 0.13) columns.push([x, -0.31, k * 0.4, 0.068, 0.56, 0.068]);
      if (i % 4 === 0) {
        let o = group(level);
        mesh(o, ball, ice).scale.set(0.053, 0.046, 0.18);
        glow(o, 0, 0, 0, 0.76, 0x00ffff, 0.96);
        o.position.set(x, 0.102, 0);
        runners.push(o);
      }
    }
    batch(level, cube, j % 2 ? gold : copper, tracks);
    batch(level, cube, ice, rails);
    batch(level, cyl, steel, columns);
  }
  box(stack, silicon, 0, -3.13, 0, 7, 0.28, 7, 0.08);

  // Mecanismo biela-manivela. El perno y la corredera son los extremos reales de la barra.
  const engine = group(scene),
    gear = group(engine),
    bar = group(engine),
    slider = group(engine);
  function disco(parent, x, y, z, radius, height, material) {
    const o = mesh(parent, new T.CylinderGeometry(radius, radius, height, 56), material, x, y, z);
    o.rotation.x = PI / 2;
    return o;
  }
  disco(gear, 0, 0, -0.42, 1.52, 0.35, steel);
  disco(gear, 0, 0, -0.208, 1.434, 0.1, silicon);
  disco(gear, 0, 0, -0.1, 0.34, 0.17, gold);
  for (let i = 0; i < 16; i++) {
    const t = (i * PI) / 8;
    disco(gear, 1.32 * cos(t), 1.32 * sin(t), -0.12, 0.06, 0.084, i % 4 ? steel : ice);
  }
  const perno = disco(gear, 1, 0, 0.06, 0.155, 0.52, copper);
  for (const d of [-1, 1]) {
    box(engine, steel, 3.1, d * 0.52, -0.13, 4.1, 0.12, 0.6, 0.045);
    box(engine, ice, 3.1, d * 0.47, 0.17, 3.94, 0.017, 0.035);
  }
  box(slider, steel, 0, 0, 0, 0.91, 0.89, 0.6, 0.08);
  for (const x of [-0.32, -0.21, 0.26]) box(slider, copper, x, 0, 0.014, 0.046, 0.904, 0.62, 0.018);
  box(bar, gold, 1.5, 0, 0.33, 3, 0.26, 0.16, 0.065);
  box(bar, copper, 1.5, 0, 0.411, 2.43, 0.078, 0.02, 0.01);
  for (const x of [0, 3]) {
    disco(bar, x, 0, 0.36, 0.234, 0.22, steel);
    disco(bar, x, 0, 0.5, 0.149, 0.12, blue);
    disco(bar, x, 0, 0.57, 0.076, 0.055, ice);
    glow(bar, x, 0, 0.6, 0.75, 0x00ffff, 0.68);
  }
  const path = circle(engine, 0, 0, 0.63, 1, 0x5dffff, 1);
  path.rotation.x = PI / 2;
  const straight = box(engine, ice, 3, 0, 0.63, 2, 0.018, 0.018);
  const generic = group(scene),
    pipe = group(scene);
  const spheres = [-1, 1].map((k) => mesh(generic, ball, k === 1 ? gold : blue));
  const shell = mesh(
    generic,
    new T.IcosahedronGeometry(1, 2),
    new T.MeshBasicMaterial({ color: 0x69ddff, wireframe: true, transparent: true, opacity: 0.34 }),
  );
  mesh(pipe, new T.CylinderGeometry(0.52, 0.52, 6, 48, 1, true), glass).rotation.z = PI / 2;
  for (let x = -3; x <= 3; x += 0.5)
    mesh(pipe, new T.TorusGeometry(0.53, 0.02, 8, 40), steel, x, 0, 0).rotation.y = PI / 2;
  const door = box(pipe, gold, 0, 0, 0, 0.14, 1.17, 1.12, 0.04);
  const drops = Array.from({ length: 35 }, () => {
    const o = group(pipe);
    mesh(o, ball, ice).scale.setScalar(0.065);
    glow(o, 0, 0, 0, 0.5, 0x00eeff, 0.6);
    return o;
  });
  const frames = [
    // depth, orbit radius, aim x,y,z, azimuth, elevation, visitor height
    [0, 4.24, -0.77, 0.71, 0, 0.24, 0.097, 1.75],
    [6, 4.13, -0.74, 0.71, 0, 0.09, 0.11, 1.75],
    [14, 3.45, -0.69, 0.57, 0, -0.14, 0.18, 0.67],
    [21, 2.05, -0.36, 0.31, 0, -0.34, 0.19, 0.165],
    [28, 0.31, -0.053, 0.052, 0, -0.54, 0.32, 0.047],
    [35, 0.103, -0.016, 0.006, 0, -0.75, 0.43, 0.021],
    [45, 0.104, -0.014, 0.0, 0, -0.46, 0.69, 0.016],
    [55, 0.072, -0.009, 0.003, 0, 0.14, 0.33, 0.012],
    [65, 0.051, -0.005, 0.004, 0, 0.53, 0.2, 0.005],
    [75, 0.081, -0.011, 0, 0, 0.86, 0.67, 0.0028],
    [84, 0.046, -0.004, 0.0005, 0, 1.19, 1.13, 0.0012],
    [93, 0.009, -0.0005, 0.0001, 0, 1.53, 0.69, 0.0002],
    [100, 0.00029, 0, 0, 0, 2.05, 0.51, 0.000013],
    [107, 0.000027, 0, 0, 0, 2.69, 0.81, 0.000002],
    [115, 10e-6, 0, -1.7e-6, 0, 3.64, 1.43, 3e-7],
    [120, 7.7e-7, 0, -2.9e-6, 0, 4.32, 1.01, 1e-7],
    [124, 6.85e-7, 0, -4.02e-6, 0, 4.73, 0.24, 1e-7],
    [135, 7.35e-7, 0, -6.41e-6, 0, 6.28, 0.38, 1e-7],
    [142, 1.05e-6, 0, -8.58e-6, 0, 6.7, 1.32, 1e-7],
    [150, 2.65e-7, -3e-8, -8.6e-6, 0, 6.91, 0.61, 1e-8],
    [160, 1.98e-7, -2e-8, -8.6e-6, 0, 6.15, 0.39, 1e-8],
    [171, 1.6e-7, -1.7e-8, -8.6e-6, 0, 5.85, 0.55, 1e-8],
    [181, 9e-8, -6e-9, -8.603e-6, 0, 6.67, 0.18, 1e-8],
    [188, 2.7e-8, 0, lattice.position.y, 0, 7.15, 1.08, 1e-8],
    [195, 3.5e-9, 0, lattice.position.y, 0, 7.79, 0.32, 1e-8],
    [207, 8.1e-10, -4e-11, lattice.position.y, 0, 8.65, 0.21, 1e-8],
    [220, 5.5e-10, -5e-11, lattice.position.y, 0, 10.06, 0.52, 1e-8],
  ];

  const zoom = 1;
  let az = 0,
    el = 0,
    depth = 0,
    origin = 0,
    dest = 0,
    begin = 0,
    started = false,
    voltage = 1,
    last = 0,
    travel = 0,
    previousName = null,
    initialHeight = 1.75;
  const anchors = {
    humano: 4,
    reducir: 20,
    placa: 39,
    tapa: 58,
    interior: 82,
    cristal: 206,
    superficie: 111,
    descenso: 125,
    suelo: 146,
    canal: 165,
  };

  function draw(f, now, ms, reduced) {
    const name = f.plano,
      s = ms * 0.001,
      dt = clamp(s - last, 0, 0.12);
    last = s;
    const motor = esMotor(name),
      m = name === "cabello" || name === "hilo",
      floors = name === "capas";
    const simple = name === "comparar" || name === "contenedor";
    engine.visible = motor;
    generic.visible = simple;
    pipe.visible = name === "flujo";
    world.visible = !(m || floors || motor || simple || pipe.visible);
    macro.visible = m;
    stack.visible = floors;
    let targetDepth = anchors[name] ?? depth;
    if (previousName !== name) {
      initialHeight = actor.g.scale.y;
      previousName = name;
    }
    if (name === "reducir") targetDepth = clamp(6 + 14 * Math.log10(f.factor), 7, 26);
    if (dest !== targetDepth || !started) {
      const first = !started;
      started = true;
      dest = targetDepth;
      origin = first ? (name === "reducir" ? 4 : dest) : depth;
      begin = s;
      // Cortes entre escalas incompatibles evitan recorrer objetos aún no mencionados.
      if (name === "interior" && origin < 30) origin = 38;
      if (Math.abs(dest - origin) > 50 || dest >= 190 || origin >= 190) origin = dest;
    }
    const esperaCamara = opciones.secuencial && name === "reducir" ? 1.4 : 0;
    depth = mix(origin, dest, ease(reduced ? 1 : (s - begin - esperaCamara) / 1.82));
    const time = depth;
    let active = f.abierto;
    if (f.ciclo) active = Math.floor(Math.max(0, now - f.desde) / 1900) % 2 === 0;
    voltage = mix(voltage, Number(active), reduced ? 1 : 1 - Math.exp(-dt * 9));
    travel = mix(travel, Number(name === "hilo"), reduced ? 1 : 1 - Math.exp(-dt * 1.45));
    charge.forEach((o, j) => {
      let a = j * 2.4 + s;
      o.position.set(((s * 0.84 + j * 0.43) % 3) - 1.5, 0.47 * sin(a), 0.53 * cos(a));
    });

    let n = frames.findIndex((f) => f[0] > time);
    if (n === -1) n = frames.length - 1;
    let a = frames[n - 1],
      b = frames[n],
      p = (time - a[0]) / (b[0] - a[0]),
      k = mix(p, ease(p), 0.68);
    let rad = logmix(a[1], b[1], k) * zoom,
      h = logmix(a[7], b[7], k);
    let val = (i) => mix(a[i], b[i], k),
      theta = val(5) + az,
      phi = clamp(val(6) + el, -0.16, 1.53);
    let u = Math.abs(a[1] - b[1]) > 1e-18 ? (rad / zoom - a[1]) / (b[1] - a[1]) : k;
    let target = new V(...[2, 3, 4].map((i) => mix(a[i], b[i], u)));
    let portrait = cam.aspect < 1;
    if (portrait) target.x += rad * 0.13 * cos(theta) * clamp((105 - time) / 16);
    if (portrait) target.y += rad * 0.09;
    let dist = rad * max(1, 1.04 / cam.aspect);
    world.scale.setScalar(1 / dist);
    world.position.copy(target).multiplyScalar(-1 / dist);

    if (name === "reducir") {
      // El viajero conserva la altura física. El halo permite localizarlo al perder resolución.
      h = logmix(initialHeight, 1.75 / f.factor, ease(reduced ? 1 : (s - begin) / 1.4));
    }
    beacon.visible = name === "reducir" && h / rad < 0.04;
    beacon.scale.setScalar(0.085 * dist);
    beacon.position.y = h + 0.00004;
    if (motor || simple || pipe.visible) {
      const scenePart = motor ? engine : simple ? generic : pipe;
      const extent = (motor ? 9 : 8) * max(1, 1.15 / cam.aspect);
      scenePart.scale.setScalar(1 / extent);
      scenePart.position.x = motor ? -1.74 / extent : 0;
      theta = az + 0.19 + 0.095 * sin(s * 0.32);
      phi = el + 0.19;
      if (motor) {
        const a = faseEn(f, now),
          { x, y, piston } = posicionBiela(a, f.radio);
        gear.rotation.z = a;
        perno.position.x = f.radio;
        slider.position.x = piston;
        bar.position.set(x, y, 0);
        bar.rotation.z = Math.atan2(-y, piston - x);
        path.visible = straight.visible = name === "trayectorias";
        path.scale.setScalar(f.radio);
        straight.scale.x = 2 * f.radio;
      }
      if (simple) {
        const inside = name === "contenedor";
        shell.visible = inside;
        shell.scale.setScalar(1.5);
        shell.rotation.y = s * 0.23;
        spheres[0].visible = !inside;
        spheres[0].scale.setScalar(1.16);
        spheres[0].position.x = -1.35;
        spheres[1].scale.setScalar(0.59);
        spheres[1].position.x = inside ? 0 : 1.32;
      }
      door.position.y = 1.26 * voltage;
    }
    if (m || floors) {
      const v = travel,
        q = 0.5 + 0.43 * sin(s * 0.31);
      levels.forEach((l, i) => {
        l.visible = i < f.capas;
      });
      let subject = m ? macro : stack;
      theta = az + (m ? mix(0.37, -0.18, v) * (1 - travel) : 0.39 + q * 0.86);
      phi = clamp(el + (m ? 0.07 + 0.21 * v - 0.24 * travel : 0.37 - 0.29 * sin(PI * q)), -0.65, 1.4);
      let extent = (m ? mix(9.8, 3.35, travel) : 15.4 + 1.9 * cos(PI * q)) * zoom * max(1, 1.08 / cam.aspect);
      let z = -30 * travel;
      subject.scale.setScalar(1 / extent);
      subject.position
        .set(m ? mix(0.84, -1.22, travel) : 0, m ? 0.24 - 0.67 * v : 0.53 + (10 - f.capas) * 0.31, m ? -z : 0)
        .multiplyScalar(1 / extent);
      if (portrait) subject.position.x = m ? (-1.22 * travel) / extent : 0;
      person.position.z = z;
      person.rotation.y = -0.4 - 2.7 * travel;
      person.scale.setScalar(1 - 0.93 * travel);
      travelers.forEach((o, i) =>
        o.position.set(0.513 * sin(i * 2.4), 0.513 * cos(i * 2.4), 2 - ((s * 6 + i * 1.75) % 42)),
      );
      runners.forEach((o, i) => (o.position.z = (((s * 2 + i * 0.91) % 6.6) - 3.3) * (i % 2 ? 1 : -1)));
    }
    cam.position.set(sin(theta) * cos(phi), sin(phi), cos(theta) * cos(phi));
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    scene.fog.density = 0.145 + step(103, 118, time) * 0.11 + step(185, 194, time) * 0.35;
    background.quaternion.copy(cam.quaternion);
    dust.rotation.y = s * 0.018;
    dust.position.y = 0.07 * sin(s * 0.23);
    ref.g.visible = time < 31;
    floor.visible = time < 42;
    actor.g.visible = time < 97;
    actor.g.scale.setScalar(h);
    actor.g.position.y = 0.000035 * (1 - step(62, 68, time)) + 0.000018 * step(62, 68, time);
    actor.g.rotation.y = -0.42 + 0.52 * sin(time * 0.096);
    actor.m.uniforms.time.value = ref.m.uniforms.time.value = s;
    chip.visible = time > 17 && time < 97.6;
    die.visible = time > 96 && time < 107;
    die.position.y = -0.00037 * (1 - step(96, 98, time));
    board.visible = time > 21 && time < 92;
    pulses.forEach((g, i) => {
      let side = ((i % 4) * PI) / 2,
        j = ((i * 17) % 51) - 26,
        f = (s * 0.49 + i * 0.283) % 1,
        x = j * 0.149,
        z = 5.45 + f * 1.15;
      g.position.set(x * cos(side) - z * sin(side), 0.08, x * sin(side) + z * cos(side));
      g.rotation.y = -side;
    });
    plates.forEach((g, i) => {
      let a = step(63, 80, time);
      g.position.x = (i ? 1 : -1) * 6.7 * a;
      g.position.y = sin(a * PI) * 0.93;
      g.rotation.z = (i ? 1 : -1) * a * 0.38;
      g.visible = time < 82;
    });
    micro.visible = time > 98 && time < 151;
    gate.visible = time > 126 && time < 191;
    lattice.visible = time > 187;
    shaft.visible = time < 138;
    signals.forEach((o, i) => {
      let y = target.y * 1e6 + 0.06 * sin(s * 4) + i * 0.018,
        q = (-(y + 1.05) * 0.25) / 0.026;
      o.position.set(0.143 * cos(q), y, 0.143 * sin(q));
      o.scale.setScalar(0.72 - i * 0.075);
      o.visible = time > 116 && time < 137;
    });
    loops.forEach((o, i) => {
      let f = (s * 0.87 + i / 7) % 1;
      o.position.y = target.y * 1e6;
      o.scale.setScalar(1 + 3 * f);
      o.material.opacity = 0.77 * (1 - f);
    });
    flow.forEach((g, i) => (g.position.z = (((s * 2.8 + i * 3.173) % 23) - 11.5) * (i % 2 ? 1 : -1)));

    gateTop.position.y = 0.04 + 1.64 * voltage;
    gateGlow.material.opacity = 0.6 * voltage;
    onlight.intensity = gate.visible ? voltage * 3 * world.scale.x ** 2 * 1e-16 : 0;
    onlight.distance = world.scale.x * 7e-8;
    tubes.visible = true;
    // Un paquete que ya cruzó el control puede salir. Los demás esperan aguas arriba.
    if (esCanal(name)) {
      const advance = (o, j, z, length) => {
        let x = o.userData.x ?? ((j % 18) / 18 - 0.5) * length;
        x += dt * 2.1;
        if (x > length / 2) x -= length;
        if (voltage < 0.55 && x < 0.26) x = min(x, -0.19 - 0.12 * (j % 18));
        o.userData.x = x;
        o.position.set(x, 0.32 + 0.02 * sin(s * 3 + j), z);
      };
      channels.forEach(([o, z, j]) => advance(o, j, z, 5.4));
      drops.forEach((o, j) => {
        advance(o, j, sin(j) * 0.24, 6);
        o.position.y = 0.23 * cos(j * 2);
      });
    }
    r.render(scene, cam);
  }
  return {
    draw,
    resize(w, h, dpr) {
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
      r.setPixelRatio(min(dpr, Math.sqrt(1750000 / w / h)));
      r.setSize(w, h, false);
    },
    orbit(x, y) {
      az = x;
      el = y;
    },
    dispose() {
      const assets = new Set([halo, tex]);
      scene.traverse((o) => {
        if (o.geometry) assets.add(o.geometry);
        if (o.material) assets.add(o.material);
        if (o.isInstancedMesh) o.dispose();
      });
      assets.forEach((a) => a.dispose());
      r.dispose();
    },
  };
}
