// Herz in 3D – 3D-Ansicht
// Entwickelt und erstellt von Jörn Löwenstein mit Hilfe von künstlicher Intelligenz (Claude)
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { erzeugeBlutfluss, flussText, ZEITLUPE } from './herz-kern.js';
{
const $ = id => document.getElementById(id);
const huelle = $('szene');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.localClippingEnabled = true;
huelle.appendChild(renderer.domElement);
const szene = new THREE.Scene();
szene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const kamera = new THREE.PerspectiveCamera(40, 1, 0.5, 4000);
const sonne = new THREE.DirectionalLight(0xffffff, 1.6); sonne.position.set(-120, 200, 180); szene.add(sonne);
szene.add(new THREE.HemisphereLight(0xfff4ee, 0x402020, 0.6));
const steuerung = new OrbitControls(kamera, renderer.domElement);
steuerung.enableDamping = true; steuerung.minDistance = 2; steuerung.maxDistance = 900;

// Blender-Koordinaten (mm, Z oben, Y hinten) -> three (Y oben, Z vorne)
const B = (x, y, z) => new THREE.Vector3(x, z, -y);

// --- Schnittebene ---
const ebene = new THREE.Plane(new THREE.Vector3(0, 0, -1), 1000);
const ebenen = [ebene];

// --- Laden mit Fortschritt ---
async function ladeGLB(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(url);
  const gesamt = +r.headers.get('Content-Length') || 3560000;
  const leser = r.body.getReader(); const teile = []; let n = 0;
  for (;;) {
    const { done, value } = await leser.read(); if (done) break;
    teile.push(value); n += value.length;
    $('fortschritt').style.width = Math.min(100, n / gesamt * 100) + '%';
    $('bytes').textContent = (n / 1048576).toFixed(1) + ' MB';
  }
  const txt = new Uint8Array(n); let o = 0; for (const t of teile) { txt.set(t, o); o += t.length; }
  if (!url.endsWith('.txt')) return txt.buffer;
  // Modell als Base64-Text (Claude-Hosting erlaubt keine .glb-Dateien)
  const bin = atob(new TextDecoder().decode(txt).trim());
  const buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  return buf.buffer;
}
// --- Gewebe-Material: feuchter Glanz + Relief (Muskelfasern, Fettläppchen, Gewebekorn) ---
const EL = new THREE.Vector3(0.8630, 0.0, 0.5052), EQ = new THREE.Vector3(0.1521, 0.9536, -0.2598), EW = new THREE.Vector3(0.4817, -0.3011, -0.8230);   // Herzachse (Blender-Koordinaten)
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
function gewebeMaterial(o, name) {
  const muskel = /Kammer/.test(name), gewebe = /Kammer|Vorh|Tür/.test(name), klappe = /klappe/i.test(name);
  const m = new THREE.MeshPhysicalMaterial({
    vertexColors: true, metalness: 0, side: THREE.DoubleSide, clippingPlanes: ebenen,
    roughness: gewebe ? 0.62 : klappe ? 0.5 : 0.32,
    clearcoat: gewebe ? 0.5 : 0.25, clearcoatRoughness: gewebe ? 0.38 : 0.2,
    sheen: gewebe ? 0.35 : 0, sheenRoughness: 0.55, sheenColor: new THREE.Color(0xffd6c4) });
  m.userData.glas = !klappe;
  if (gewebe) {
    herz.updateMatrixWorld(true);
    const uRest = { value: o.matrixWorld.clone() };            // Ruhelage: Relief wandert beim Aufklappen mit
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, { uRest, uEL: { value: EL }, uEQ: { value: EQ }, uEW: { value: EW },
        uFaser: { value: muskel ? 1 : 0 }, uBump: { value: muskel ? 0.55 : 0.35 } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uRest; varying vec3 vRest;')
        .replace('#include <skinning_vertex>', '#include <skinning_vertex>\nvRest = (uRest * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_pars_fragment>', '#include <clipping_planes_pars_fragment>\n' + RELIEF_PARS)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          { float fett = smoothstep(0.12, 0.4, vColor.g);
            float hh = relief(vRest, fett);
            normal = reliefNormal(-vViewPosition, normal, vec2(dFdx(hh), dFdy(hh)) * uBump, faceDirection); }`);
    };
  }
  return m;
}
const loader = new GLTFLoader();

let mixer, schlagAktion, aufAktion, schlagDauer = 0.77, herz;
const herzMeshes = [];
const NAMEN = s => s.replace(/_/g, ' ').replace(/\.\d+$/, '').replace(/ \((abnehmbar|aufklappbar)\)/, '').replace(' Vorderwand', '');

ladeGLB('herz.glb').catch(() => ladeGLB('herz_modell.txt')).then(buf => loader.parse(buf, '', gltf => {
  herz = gltf.scene; szene.add(herz);
  herz.traverse(o => {
    if (!o.isMesh) return;
    const name = o.name || o.parent?.name || '';
    o.material = gewebeMaterial(o, name);
    herzMeshes.push(o);
  });
  mixer = new THREE.AnimationMixer(herz);
  const clip = n => gltf.animations.find(a => a.name === n);
  schlagAktion = mixer.clipAction(clip('Herzschlag')); schlagDauer = clip('Herzschlag').duration;
  schlagAktion.play();
  aufAktion = mixer.clipAction(clip('Aufklappen'));
  aufAktion.setLoop(THREE.LoopOnce); aufAktion.clampWhenFinished = true;
  aufAktion.play(); aufAktion.paused = true; aufAktion.time = 0;
  setzePuls(75);
  $('laden').remove();
  fliege('aussen', true);
  if (location.hash === '#innen') setTimeout(() => fliege('rv'), 400);
}), e => { $('laden').textContent = 'Modell konnte nicht geladen werden.'; console.error(e); });

// --- Blutfluss: gemeinsamer Code aus herz-kern.js, Klappen steuern den Fluss ---
const blutfluss = erzeugeBlutfluss(THREE, ebenen);
const blut = blutfluss.gruppe; blut.visible = false; szene.add(blut);
function blutSchritt(dt, phase) { blutfluss.schritt(dt, phase, puls); }

// --- Kamera-Stationen für die Innenansicht ---
const ZIELE = {
  aussen: { pos: B(60, -330, 40), ziel: B(0, 5, 0) },
  ra:     { pos: B(-44, -8, 14), ziel: B(-14.6, -7.3, -4.7) },
  rv:     { pos: B(4, -22, -36), ziel: B(-14.6, -7.3, -2) },
  lv:     { pos: B(30, -10, -38), ziel: B(6.5, 6, 2.8) },
  aorta:  { pos: B(-8, -2, 30), ziel: B(-5, 1, 6) },
};
let flug = null;
function fliege(name, sofort) {
  const z = ZIELE[name];
  if (sofort) { kamera.position.copy(z.pos); steuerung.target.copy(z.ziel); return; }
  flug = { t: 0, p0: kamera.position.clone(), z0: steuerung.target.clone(), p1: z.pos, z1: z.ziel };
  if (name !== 'aussen' && ebene.constant > 900) zeigeInfo('Innenansicht – mit einem Finger umsehen');
}
document.querySelectorAll('[data-ziel]').forEach(b => b.addEventListener('click', () => fliege(b.dataset.ziel)));

// --- Knöpfe und Regler ---
const schalte = (id, fn) => $(id).addEventListener('click', e => {
  const an = e.currentTarget.getAttribute('aria-pressed') !== 'true';
  e.currentTarget.setAttribute('aria-pressed', an); fn(an);
});
schalte('b-schlag', an => { if (schlagAktion) schlagAktion.paused = !an; });
schalte('b-blut', an => { blut.visible = an; if (an && !$('b-glas').matches('[aria-pressed=true]')) zeigeInfo('Tipp: „Durchsichtig“ oder „Schnitt“ zeigt das Blut innen'); });
schalte('b-auf', an => { if (!aufAktion) return; aufAktion.paused = false; aufAktion.timeScale = an ? 1 : -1; if (!an && aufAktion.time === 0) aufAktion.time = aufAktion.getClip().duration; });
schalte('b-glas', an => herzMeshes.forEach(o => { if (!o.material.userData.glas) return; o.material.transparent = an; o.material.opacity = an ? 0.28 : 1; o.material.depthWrite = !an; o.material.needsUpdate = true; }));
$('b-ar').addEventListener('click', async () => {
  try { const r = await fetch('ar.html', { method: 'HEAD' }); if (r.ok) { location.href = 'ar.html'; return; } } catch (e) {}
  $('hinweis').classList.add('an');      // in der Claude-Vorschau gibt es keine AR-Seite
});
$('hw-zu').addEventListener('click', () => $('hinweis').classList.remove('an'));
let puls = 75;
function setzePuls(v) { puls = v; $('o-puls').textContent = v + '/min'; if (schlagAktion) schlagAktion.timeScale = (v / 60) * schlagDauer; }
$('r-puls').addEventListener('input', e => setzePuls(+e.target.value));
$('r-schnitt').addEventListener('input', e => {
  const v = +e.target.value;
  ebene.constant = v === 0 ? 1000 : 60 - v * 1.0;      // schneidet von vorne nach hinten
  $('o-schnitt').textContent = v === 0 ? 'aus' : v + ' %';
});

// --- Antippen benennt die Struktur ---
const strahl = new THREE.Raycaster(); let down = null, infoTimer;
function zeigeInfo(t) { const el = $('info'); el.textContent = t; el.classList.add('an'); clearTimeout(infoTimer); infoTimer = setTimeout(() => el.classList.remove('an'), 2600); }
renderer.domElement.addEventListener('pointerdown', e => down = [e.clientX, e.clientY]);
renderer.domElement.addEventListener('pointerup', e => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6 || !herz) return;
  const r = renderer.domElement.getBoundingClientRect();
  strahl.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), kamera);
  const treffer = strahl.intersectObjects(herzMeshes, false).find(t => ebene.distanceToPoint(t.point) >= 0);
  if (treffer) zeigeInfo(NAMEN(treffer.object.name || treffer.object.parent?.name || ''));
});

// --- EKG synchron zum Herzschlag (Phase 0..1 des Zyklus) ---
const g = (x, m, s) => Math.exp(-((x - m) ** 2) / (2 * s * s));
// Phasen bei 75/min (0,8 s): P ~100 ms, PQ ~160 ms, QRS ~90 ms, T ~160 ms
const ekgWert = p => 0.15 * g(p, 0.07, 0.03) - 0.12 * g(p, 0.2, 0.011) + 1.0 * g(p, 0.217, 0.012) - 0.28 * g(p, 0.236, 0.011) + 0.3 * g(p, 0.48, 0.05);
const PHASEN = [[0, 0.12, 'P', 'P-Welle: Vorhöfe werden erregt'], [0.12, 0.19, '', 'Vorhofsystole: Vorhöfe füllen die Kammern'],
  [0.19, 0.25, 'QRS', 'QRS: Kammern werden erregt'], [0.25, 0.29, '', 'Anspannung: Segelklappen schließen (1. Herzton)'],
  [0.29, 0.4, '', 'Austreibung: Taschenklappen offen, Blut in Aorta und Truncus'], [0.4, 0.58, 'T', 'T-Welle: Erregungsrückbildung'],
  [0.58, 0.67, '', 'Entspannung: Taschenklappen schließen (2. Herzton)'], [0.67, 1.01, '', 'Füllung: Segelklappen offen, Kammern füllen sich']];
const ekgC = $('ekg-c'), ekgX = ekgC.getContext('2d');
let letztePhase = 0, ekgAn = true;
// Verlauf als (Zeit, fortlaufende Phase); gezeichnet wird pixelgenau, damit kein QRS verloren geht
const verlauf = []; let ekgZeit = 0, ekgZyklen = 0, ekgVorher = null;
const FENSTER = 3.2;                       // Sekunden sichtbar, wie Monitor-Ablauf
function ekgZeichnen(phase, dt) {
  if (ekgVorher !== null) ekgZyklen += (phase - ekgVorher + 1) % 1;
  ekgVorher = phase; ekgZeit += dt;
  verlauf.push([ekgZeit, ekgZyklen]);
  while (verlauf.length > 2 && verlauf[1][0] < ekgZeit - FENSTER - 0.2) verlauf.shift();
  const w = ekgC.clientWidth, h = ekgC.clientHeight, d = Math.min(devicePixelRatio, 2);
  if (ekgC.width !== Math.round(w * d)) { ekgC.width = Math.round(w * d); ekgC.height = Math.round(h * d); }
  const dunkel = (document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';
  ekgX.setTransform(d, 0, 0, d, 0, 0); ekgX.clearRect(0, 0, w, h);
  const pps = w / FENSTER;
  ekgX.strokeStyle = dunkel ? '#3a2f30' : '#d8ccc6'; ekgX.lineWidth = 1;
  for (let k = 0; k <= FENSTER / 0.2; k++) { const x = w - ((ekgZeit % 0.2) + k * 0.2) * pps; ekgX.beginPath(); ekgX.moveTo(x, 0); ekgX.lineTo(x, h); ekgX.stroke(); }
  ekgX.strokeStyle = dunkel ? '#3ddc84' : '#0b7a3b'; ekgX.lineWidth = 2; ekgX.lineJoin = 'round';
  ekgX.beginPath(); let j = 0, start = true;
  for (let x = 0; x <= w; x += 1) {
    const t = ekgZeit - (w - x) / pps;
    if (t < verlauf[0][0]) continue;
    while (j < verlauf.length - 2 && verlauf[j + 1][0] < t) j++;
    const [t0, c0] = verlauf[j], [t1, c1] = verlauf[Math.min(j + 1, verlauf.length - 1)];
    const c = t1 > t0 ? c0 + (c1 - c0) * Math.min(1, (t - t0) / (t1 - t0)) : c0;
    const y = h * 0.6 - ekgWert(c % 1) * h * 0.5;
    start ? ekgX.moveTo(x, y) : ekgX.lineTo(x, y); start = false;
  }
  ekgX.stroke();
  const ph = PHASEN.find(p => phase >= p[0] && phase < p[1]);
  $('welle').textContent = ph[2]; $('phase').textContent = ph[3];
}
// Herztöne: kurze tieffrequente Schläge, erzeugt im Browser
let audio = null, tonAn = false;
function herzton(f, dauer, laut) {
  if (!audio) return; const t = audio.currentTime;
  const o = audio.createOscillator(), v = audio.createGain(), lp = audio.createBiquadFilter();
  o.type = 'sine'; o.frequency.setValueAtTime(f * 1.4, t); o.frequency.exponentialRampToValueAtTime(f, t + dauer * 0.4);
  lp.type = 'lowpass'; lp.frequency.value = 180;
  v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(laut, t + 0.012); v.gain.exponentialRampToValueAtTime(0.001, t + dauer);
  o.connect(lp).connect(v).connect(audio.destination); o.start(t); o.stop(t + dauer + 0.02);
}
function toeneAusloesen(alt, neu) {
  const kreuzt = x => (alt < x && neu >= x) || (alt > neu && (neu >= x || alt < x));
  if (!tonAn) return;
  if (kreuzt(0.265)) herzton(52, 0.14, 0.9);   // 1. Herzton (Segelklappenschluss)
  if (kreuzt(0.645)) herzton(72, 0.09, 0.7);   // 2. Herzton (Taschenklappenschluss)
}
schalte('b-ton', an => { tonAn = an; if (an && !audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { zeigeInfo('Ton wird hier nicht unterstützt'); } } audio?.resume?.(); });
schalte('b-ekg', an => { ekgAn = an; $('ekg').style.display = an ? '' : 'none'; });

// --- Steuerung ein-/ausklappen (auf dem Handy startet sie eingeklappt) ---
function pultZu(zu) {
  $('pult').classList.toggle('zu', zu);
  $('griff').setAttribute('aria-expanded', !zu);
  $('griff-text').textContent = zu ? 'Steuerung einblenden' : 'Steuerung ausblenden';
}
pultZu(matchMedia('(max-width: 600px)').matches);   // Handy: eingeklappt starten (nichts wird gespeichert)
$('griff').addEventListener('click', () => pultZu(!$('pult').classList.contains('zu')));

// --- Größe und Schleife ---
function groesse() {
  const w = huelle.clientWidth, h = huelle.clientHeight;
  renderer.setSize(w, h, false); kamera.aspect = w / h; kamera.updateProjectionMatrix();
}
const beobachter = new ResizeObserver(groesse); beobachter.observe(huelle); groesse();
const uhr = new THREE.Clock();
// Zeitlupe: Blutfluss und Durchsichtig werden dazu eingeschaltet, damit man den Weg des Blutes sieht
let zeitFaktor = 1;
schalte('b-zeitlupe', an => {
  zeitFaktor = an ? ZEITLUPE : 1; $('fluss').hidden = !an;
  if (an) { for (const id of ['b-blut', 'b-glas']) if ($(id).getAttribute('aria-pressed') !== 'true') $(id).click(); zeigeInfo('Zeitlupe: etwa 6-mal langsamer'); }
});
renderer.setAnimationLoop(() => {
  const echt = Math.min(uhr.getDelta(), 0.05), dt = echt * zeitFaktor;   // Zeitlupe verlangsamt Herz, Blut und EKG gemeinsam
  if (mixer) mixer.update(dt);
  if (flug) {
    flug.t = Math.min(1, flug.t + echt / 1.4); const k = flug.t * flug.t * (3 - 2 * flug.t);
    kamera.position.lerpVectors(flug.p0, flug.p1, k); steuerung.target.lerpVectors(flug.z0, flug.z1, k);
    if (flug.t === 1) flug = null;
  }
  const phase = schlagAktion ? (schlagAktion.time / schlagDauer) % 1 : 0;
  if (blut.visible) blutSchritt(dt, phase);
  if (schlagAktion && !schlagAktion.paused) { if (ekgAn) ekgZeichnen(phase, dt); toeneAusloesen(letztePhase, phase); letztePhase = phase; }
  if (zeitFaktor < 1) { const [t, w] = flussText(phase); if ($('fluss-t').textContent !== t) { $('fluss-t').textContent = t; $('fluss-w').textContent = w; } }
  steuerung.update(); renderer.render(szene, kamera);
});
}
