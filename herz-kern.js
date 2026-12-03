// Gemeinsamer Kern für 3D- und AR-Ansicht des Herzens
// Entwickelt und erstellt von Jörn Löwenstein mit Hilfe von künstlicher Intelligenz (Claude)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// ---------- Modell laden (herz.glb; Ausweich: herz_modell.txt als Base64) – nur von der eigenen Adresse ----------
async function holen(url, fortschritt) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
  const gesamt = +r.headers.get('Content-Length') || 0, leser = r.body.getReader(), teile = []; let n = 0;
  for (;;) { const { done, value } = await leser.read(); if (done) break; teile.push(value); n += value.length;
    fortschritt?.((n / 1048576).toFixed(1) + ' MB' + (gesamt ? ' von ' + (gesamt / 1048576).toFixed(1) + ' MB' : '')); }
  const b = new Uint8Array(n); let o = 0; for (const t of teile) { b.set(t, o); o += t.length; } return b;
}
export async function ladeModell(fortschritt) {
  let buf;
  try { buf = (await holen('herz.glb', fortschritt)).buffer; }
  catch (e) {
    const txt = await holen('herz_modell.txt', fortschritt), bin = atob(new TextDecoder().decode(txt).trim());
    const b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); buf = b.buffer;
  }
  const loader = new GLTFLoader();
  const gltf = await new Promise((ok, fehler) => loader.parse(buf, '', ok, fehler));
  fortschritt?.('bereit');
  return gltf;
}

// ---------- Gewebe-Material: feuchter Glanz + Relief ----------
const EL = new THREE.Vector3(0.8630, 0.0, 0.5052), EQ = new THREE.Vector3(0.1521, 0.9536, -0.2598), EW = new THREE.Vector3(0.4817, -0.3011, -0.8230);
const RELIEF_PARS = `
uniform vec3 uEL, uEQ, uEW; uniform float uFaser, uBump; varying vec3 vRest;
float hsh(vec3 p){p=fract(p*0.3183099+.1);p*=17.0;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float vn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(hsh(i),hsh(i+vec3(1,0,0)),f.x),mix(hsh(i+vec3(0,1,0)),hsh(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(hsh(i+vec3(0,0,1)),hsh(i+vec3(1,0,1)),f.x),mix(hsh(i+vec3(0,1,1)),hsh(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p*=2.03;a*=.5;}return s;}
float relief(vec3 p, float fett){
  vec3 b=vec3(p.x,-p.z,p.y);
  float l=dot(b,uEL), q=dot(b,uEQ), w=dot(b,uEW);
  float ph=w*0.75+atan(q,l)*38.0*0.65;
  float faser=0.55*sin(ph*1.6+5.0*fbm(b*0.12))+0.45*sin(ph*4.8+6.0*fbm(b*0.4));
  return uFaser*(1.0-fett)*faser*0.6 + fett*fbm(b*0.45)*2.2 + 0.45*fbm(b*1.6);
}
vec3 reliefNormal(vec3 sp, vec3 sn, vec2 dH, float fd){
  vec3 sx=normalize(dFdx(sp)), sy=normalize(dFdy(sp)); vec3 r1=cross(sy,sn), r2=cross(sn,sx);
  float det=dot(sx,r1)*fd; vec3 g=sign(det)*(dH.x*r1+dH.y*r2); return normalize(abs(det)*sn-g);
}`;
export function gewebeMaterial(T, o, name, ebenen) {
  const muskel = /Kammer/.test(name), gewebe = /Kammer|Vorh|Tür/.test(name), klappe = /klappe/i.test(name);
  const m = new THREE.MeshPhysicalMaterial({
    vertexColors: true, metalness: 0, side: THREE.DoubleSide, clippingPlanes: ebenen,
    roughness: gewebe ? 0.62 : klappe ? 0.5 : 0.32, clearcoat: gewebe ? 0.5 : 0.25, clearcoatRoughness: gewebe ? 0.38 : 0.2,
    sheen: gewebe ? 0.35 : 0, sheenRoughness: 0.55, sheenColor: new THREE.Color(0xffd6c4) });
  m.userData.glas = !klappe;
  if (gewebe) {
    // Ruhelage im Modellraum (unabhängig davon, wo das Herz in der Szene hängt)
    const uRest = { value: new THREE.Matrix4() };
    let p = o; const kette = []; while (p && p.parent && !p.userData.herzWurzel) { kette.unshift(p); p = p.parent; }
    kette.forEach(k => { k.updateMatrix(); uRest.value.multiply(k.matrix); });
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, { uRest, uEL: { value: EL }, uEQ: { value: EQ }, uEW: { value: EW }, uFaser: { value: muskel ? 1 : 0 }, uBump: { value: muskel ? 0.55 : 0.35 } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uRest; varying vec3 vRest;')
        .replace('#include <skinning_vertex>', '#include <skinning_vertex>\nvRest = (uRest * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_pars_fragment>', '#include <clipping_planes_pars_fragment>\n' + RELIEF_PARS)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          { float fett = smoothstep(0.12, 0.4, vColor.g); float hh = relief(vRest, fett);
            normal = reliefNormal(-vViewPosition, normal, vec2(dFdx(hh), dFdy(hh)) * uBump, faceDirection); }`);
    };
  }
  return m;
}

// ---------- Blutfluss (Koordinaten im Modellraum) ----------
const B = (x, y, z) => new THREE.Vector3(x, z, -y);
// Jede Bahn: Hohlvene/Lungenvene -> Vorhof -> Segelklappe (av) -> Kammer -> Taschenklappe (tk) -> Arterie
const BAHNEN = [
  { farbe: 0x3d49c9, av: [-14.6,-7.3,-4.7], tk: [9,-22.5,6], p: [[-37,8,84],[-36,8,50],[-34,8,24],[-30,4,8],[-14.6,-7.3,-4.7],[-1.9,-19.5,-30.4],[10,-24,-44],[4,-24,-26],[-1.2,-21.4,-9.9],[9,-22.5,6],[12,-18,28],[12,-2,46],[30,4,48],[50,10,46]] },
  { farbe: 0x3d49c9, av: [-14.6,-7.3,-4.7], tk: [9,-22.5,6], p: [[-31,20,-22],[-34,12,2],[-30,4,8],[-14.6,-7.3,-4.7],[-1.9,-19.5,-30.4],[8,-24,-40],[3,-24,-24],[-1.2,-21.4,-9.9],[9,-22.5,6],[12,-18,28],[12,-2,46],[-6,24,50],[-30,30,50],[-54,26,48]] },
  { farbe: 0xd2232a, av: [6.5,6,2.8], tk: [-5,1,8], p: [[42,48,26],[22,34,24],[2,30,16],[6.5,6,2.8],[27.1,-6.3,-30.4],[36,-14,-44],[22,-6,-24],[9.2,-3.6,-7.9],[-4,2,2],[-8,-2,28],[-9,-3,47],[-4,3,63],[8,15,71],[22,28,67],[30,38,56],[33,43,36]] },
  { farbe: 0xd2232a, av: [6.5,6,2.8], tk: [-5,1,8], p: [[-36,48,9],[-18,34,9],[2,30,14],[6.5,6,2.8],[25,-4,-28],[34,-12,-42],[20,-5,-22],[9.2,-3.6,-7.9],[-4,2,2],[-8,-2,28],[-9,-3,47],[-4,4,62],[-4,5,66],[-7,5,80],[-8,6,94]] },
];
// Klappenzustand im Herzzyklus (Phase 0..1), passend zur Animation aus Blender
export const segelklappenOffen = p => p >= 0.67 || p < 0.25;    // Füllung und Vorhofsystole
export const taschenklappenOffen = p => p >= 0.30 && p < 0.62;  // Austreibung
function naechsterParameter(kurve, punkt) {
  let best = 0, d = Infinity;
  for (let i = 0; i <= 600; i++) { const u = i / 600, q = kurve.getPointAt(u).distanceToSquared(punkt); if (q < d) { d = q; best = u; } }
  return best;
}
export function erzeugeBlutfluss(T, ebenen, proBahn = 90) {
  const gruppe = new THREE.Group(), kugel = new THREE.SphereGeometry(1.4, 10, 8), hilf = new THREE.Object3D();
  const stroeme = BAHNEN.map(b => {
    const kurve = new THREE.CatmullRomCurve3(b.p.map(q => B(...q)), false, 'centripetal');
    const im = new THREE.InstancedMesh(kugel, new THREE.MeshStandardMaterial({ color: b.farbe, emissive: b.farbe, emissiveIntensity: 0.55, roughness: 0.4, clippingPlanes: ebenen }), proBahn);
    gruppe.add(im);
    const laenge = kurve.getLength(), uAv = naechsterParameter(kurve, B(...b.av)), uTk = naechsterParameter(kurve, B(...b.tk));
    const r = Float32Array.from({ length: proBahn }, () => Math.random());       // eigener Warteplatz je Teilchen
    return { kurve, im, laenge, uAv, uTk, r,
      // Haltepunkte vor geschlossener Klappe: Teilchen verteilen sich im Vorhof bzw. in der Kammer
      haltAv: Float32Array.from(r, x => uAv - 0.01 - x * Math.min(0.14, uAv * 0.6)),
      haltTk: Float32Array.from(r, x => uTk - 0.01 - x * 0.75 * (uTk - uAv)),
      u: Float32Array.from({ length: proBahn }, (_, i) => i / proBahn + Math.random() * 0.006),
      v: Array.from({ length: proBahn }, () => new THREE.Vector3((Math.random() - .5) * 4, (Math.random() - .5) * 4, (Math.random() - .5) * 4)) };
  });
  function schritt(dt, phase, puls) {
    const av = segelklappenOffen(phase), tk = taschenklappenOffen(phase), f = puls / 75;
    for (const s of stroeme) {
      for (let i = 0; i < s.u.length; i++) {
        const u = s.u[i];
        // Tempo in mm/s je Abschnitt
        let mmps;
        if (u < s.uAv) mmps = av ? 70 : 35;            // Venen und Vorhof: Zufluss läuft immer, durch die Klappe nur wenn offen
        else if (u < s.uTk) mmps = tk ? 260 : 22;      // Kammer: langsames Füllen, schneller Auswurf
        else mmps = tk ? 220 : 55;                     // Arterien: Windkessel, Fluss auch in der Diastole
        let neu = u + dt * f * mmps / s.laenge;
        if (u < s.uAv && !av) neu = Math.min(neu, Math.max(u, s.haltAv[i]));                 // Segelklappe zu: Stau im Vorhof
        else if (u >= s.uAv && u < s.uTk && !tk) neu = Math.min(neu, Math.max(u, s.haltTk[i])); // Taschenklappe zu: Blut bleibt in der Kammer
        s.u[i] = neu >= 1 ? neu - 1 : neu;
        hilf.position.copy(s.kurve.getPointAt(s.u[i])).add(s.v[i]); hilf.updateMatrix(); s.im.setMatrixAt(i, hilf.matrix);
      }
      s.im.instanceMatrix.needsUpdate = true;
    }
  }
  return { gruppe, schritt };
}

// ---------- Zeitlupe: wohin fließt das Blut gerade? ----------
export const ZEITLUPE = 0.16;          // Anteil der normalen Geschwindigkeit
export function flussText(p) {
  if (p < 0.19) return ['Vorhöfe ziehen sich zusammen', 'Rechts: Vorhof → Segelklappe → rechte Kammer · Links: Vorhof → Segelklappe → linke Kammer'];
  if (p < 0.25) return ['Kammern werden erregt', 'Letztes Blut strömt aus den Vorhöfen in die Kammern'];
  if (p < 0.30) return ['Alle Klappen geschlossen', 'Das Blut steht in den Kammern – der Druck steigt'];
  if (p < 0.62) return ['Auswurf', 'Rechte Kammer → Taschenklappe → Truncus pulmonalis → Lunge · Linke Kammer → Taschenklappe → Aorta → Körper'];
  if (p < 0.67) return ['Alle Klappen geschlossen', 'Die Kammern erschlaffen – die Vorhöfe füllen sich weiter'];
  return ['Füllung', 'Hohlvenen → rechter Vorhof → rechte Kammer · Lungenvenen → linker Vorhof → linke Kammer'];
}

// ---------- EKG ----------
const g = (x, m, s) => Math.exp(-((x - m) ** 2) / (2 * s * s));
export const ekgWert = p => 0.15 * g(p, 0.07, 0.03) - 0.12 * g(p, 0.2, 0.011) + 1.0 * g(p, 0.217, 0.012) - 0.28 * g(p, 0.236, 0.011) + 0.3 * g(p, 0.48, 0.05);
export const PHASEN = [[0, 0.12, 'P', 'P-Welle: Vorhöfe werden erregt'], [0.12, 0.19, '', 'Vorhofsystole: Vorhöfe füllen die Kammern'],
  [0.19, 0.25, 'QRS', 'QRS: Kammern werden erregt'], [0.25, 0.29, '', 'Anspannung: Segelklappen schließen (1. Herzton)'],
  [0.29, 0.4, '', 'Austreibung: Taschenklappen offen, Blut in Aorta und Truncus'], [0.4, 0.58, 'T', 'T-Welle: Erregungsrückbildung'],
  [0.58, 0.67, '', 'Entspannung: Taschenklappen schließen (2. Herzton)'], [0.67, 1.01, '', 'Füllung: Segelklappen offen, Kammern füllen sich']];
export class Ekg {
  constructor(canvas, textEl, fenster = 3.2) { this.c = canvas; this.x = canvas.getContext('2d'); this.t = textEl; this.f = fenster; this.v = []; this.zeit = 0; this.zyk = 0; this.vor = null; }
  zeichne(phase, dt) {
    if (this.vor !== null) this.zyk += (phase - this.vor + 1) % 1;
    this.vor = phase; this.zeit += dt; this.v.push([this.zeit, this.zyk]);
    while (this.v.length > 2 && this.v[1][0] < this.zeit - this.f - 0.2) this.v.shift();
    const c = this.c, x = this.x, w = c.clientWidth, h = c.clientHeight, d = Math.min(devicePixelRatio, 2);
    if (!w) return;
    if (c.width !== Math.round(w * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); }
    x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h);
    const pps = w / this.f; x.strokeStyle = '#3a2f30'; x.lineWidth = 1;
    for (let k = 0; k <= this.f / 0.2; k++) { const xx = w - ((this.zeit % 0.2) + k * 0.2) * pps; x.beginPath(); x.moveTo(xx, 0); x.lineTo(xx, h); x.stroke(); }
    x.strokeStyle = '#3ddc84'; x.lineWidth = 2; x.lineJoin = 'round'; x.beginPath();
    let j = 0, start = true;
    for (let px = 0; px <= w; px++) {
      const t = this.zeit - (w - px) / pps; if (t < this.v[0][0]) continue;
      while (j < this.v.length - 2 && this.v[j + 1][0] < t) j++;
      const [t0, c0] = this.v[j], [t1, c1] = this.v[Math.min(j + 1, this.v.length - 1)];
      const cc = t1 > t0 ? c0 + (c1 - c0) * Math.min(1, (t - t0) / (t1 - t0)) : c0;
      const y = h * 0.6 - ekgWert(cc % 1) * h * 0.5; start ? x.moveTo(px, y) : x.lineTo(px, y); start = false;
    }
    x.stroke();
    if (this.t) this.t.textContent = PHASEN.find(p => phase >= p[0] && phase < p[1])[3];
  }
}

// ---------- Herztöne ----------
export class Herztoene {
  constructor() { this.an = false; this.ctx = null; }
  schalte(an) { this.an = an; if (an && !this.ctx) { try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} } this.ctx?.resume?.(); }
  ton(f, dauer, laut) {
    const a = this.ctx; if (!a) return; const t = a.currentTime, o = a.createOscillator(), v = a.createGain(), lp = a.createBiquadFilter();
    o.type = 'sine'; o.frequency.setValueAtTime(f * 1.4, t); o.frequency.exponentialRampToValueAtTime(f, t + dauer * 0.4);
    lp.type = 'lowpass'; lp.frequency.value = 180;
    v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(laut, t + 0.012); v.gain.exponentialRampToValueAtTime(0.001, t + dauer);
    o.connect(lp).connect(v).connect(a.destination); o.start(t); o.stop(t + dauer + 0.02);
  }
  pruefe(alt, neu) {
    if (!this.an) return; const k = x => (alt < x && neu >= x) || (alt > neu && (neu >= x || alt < x));
    if (k(0.265)) this.ton(52, 0.14, 0.9); if (k(0.645)) this.ton(72, 0.09, 0.7);
  }
}
