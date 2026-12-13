/**
 * Globo de puntos para la demostración del inicio: tierras gruesas a mano
 * (polígonos en lat/lon), proyección ortográfica y arcos de gran círculo.
 */

type LatLon = [number, number];

// Contornos aproximados; alcanza para que se lea «planeta» en un globo de puntos.
const TIERRAS: LatLon[][] = [
  // América del Norte
  [[71,-156],[70,-140],[69,-115],[73,-95],[68,-82],[62,-78],[60,-64],[52,-56],[47,-53],[44,-66],[41,-70],[35,-76],[30,-81],[25,-80],[30,-84],[29,-95],[26,-97],[21,-97],[18,-94],[21,-87],[16,-88],[15,-84],[11,-84],[8,-77],[7,-80],[9,-85],[13,-88],[16,-95],[20,-105],[23,-110],[31,-113],[32,-117],[38,-123],[43,-124],[48,-125],[55,-131],[59,-138],[60,-146],[58,-153],[55,-162],[60,-165],[65,-168]],
  // Groenlandia
  [[83,-40],[82,-20],[76,-18],[70,-22],[65,-38],[60,-44],[64,-52],[70,-54],[76,-68],[80,-66]],
  // América del Sur
  [[12,-72],[10,-62],[5,-52],[0,-50],[-5,-35],[-8,-35],[-13,-38],[-23,-42],[-25,-48],[-33,-52],[-35,-57],[-39,-62],[-42,-64],[-47,-66],[-52,-69],[-55,-68],[-53,-74],[-45,-75],[-37,-73],[-30,-71],[-18,-70],[-14,-76],[-6,-81],[-1,-80],[2,-79],[7,-77],[9,-76]],
  // Eurasia
  [[36,-9],[43,-9],[44,-1],[48,-5],[51,2],[54,8],[57,8],[58,6],[62,5],[70,20],[71,28],[69,40],[68,55],[72,70],[73,80],[77,105],[73,113],[72,130],[70,160],[66,180],[62,178],[60,163],[52,156],[59,155],[55,137],[48,140],[43,132],[39,128],[35,127],[38,121],[31,122],[22,114],[21,108],[17,107],[10,106],[9,105],[13,100],[7,100],[1,104],[6,100],[16,98],[16,95],[22,91],[15,80],[8,77],[20,73],[25,67],[25,57],[27,56],[30,48],[24,51],[22,59],[17,55],[13,45],[17,42],[28,34],[31,32],[36,36],[37,28],[40,26],[41,29],[41,41],[46,38],[45,30],[41,23],[38,24],[40,20],[45,13],[40,18],[38,16],[44,8],[43,3],[36,-6]],
  // África
  [[37,10],[33,11],[31,20],[31,32],[22,37],[12,43],[11,51],[2,46],[-5,39],[-15,41],[-25,35],[-34,26],[-35,20],[-29,16],[-17,12],[-9,13],[-1,9],[4,8],[4,-2],[5,-8],[10,-15],[15,-17],[21,-17],[28,-13],[33,-8],[36,-5]],
  // Madagascar
  [[-12,49],[-25,47],[-25,44],[-16,44]],
  // Australia
  [[-11,142],[-17,146],[-25,153],[-33,152],[-38,147],[-38,140],[-32,133],[-35,117],[-31,115],[-22,114],[-17,122],[-12,131],[-12,137],[-17,140]],
  // Gran Bretaña
  [[58,-5],[57,-2],[53,0],[51,1],[50,-5],[52,-5],[55,-5]],
  // Japón
  [[45,142],[41,141],[35,140],[33,131],[35,133],[39,140]],
  // Insulindia
  [[5,95],[-6,106],[-8,115],[-8,125],[-3,135],[-8,141],[-2,141],[1,128],[7,117],[1,109],[-3,104]],
];

function adentro([lat, lon]: LatLon, poli: LatLon[]) {
  let dentro = false;
  for (let i = 0, j = poli.length - 1; i < poli.length; j = i++) {
    const [yi, xi] = poli[i];
    const [yj, xj] = poli[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

export type V3 = [number, number, number];

export const aVec = (lat: number, lon: number): V3 => {
  const f = (lat * Math.PI) / 180;
  const l = (lon * Math.PI) / 180;
  return [Math.cos(f) * Math.sin(l), Math.sin(f), Math.cos(f) * Math.cos(l)];
};

/** Puntos de tierra sobre una espiral de Fibonacci (uniformes en la esfera). */
export function puntosDeTierra(n = 5200): V3[] {
  const out: V3[] = [];
  const oro = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2;
    const lat = (Math.asin(y) * 180) / Math.PI;
    let lon = ((i * oro * 180) / Math.PI) % 360;
    if (lon > 180) lon -= 360;
    if (lat < -66 || TIERRAS.some((p) => adentro([lat, lon], p))) out.push(aVec(lat, lon));
  }
  return out;
}

/** Gira el mundo para que (camLat, camLon) quede de frente. z > 0 = cara visible. */
export function girar([x, y, z]: V3, camLon: number, camLat: number): V3 {
  const c = (camLon * Math.PI) / 180;
  const a = (camLat * Math.PI) / 180;
  const x1 = x * Math.cos(c) - z * Math.sin(c);
  const z1 = z * Math.cos(c) + x * Math.sin(c);
  return [x1, y * Math.cos(a) - z1 * Math.sin(a), y * Math.sin(a) + z1 * Math.cos(a)];
}

/** Punto del arco entre a y b en t ∈ [0,1], levantado sobre la superficie. */
export function puntoArco(a: V3, b: V3, t: number): V3 {
  const d = Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  const ang = Math.acos(d);
  const s = Math.sin(ang) || 1;
  const ka = Math.sin((1 - t) * ang) / s;
  const kb = Math.sin(t * ang) / s;
  const alto = 1 + (0.06 + 0.22 * (ang / Math.PI)) * Math.sin(Math.PI * t);
  return [(a[0] * ka + b[0] * kb) * alto, (a[1] * ka + b[1] * kb) * alto, (a[2] * ka + b[2] * kb) * alto];
}
