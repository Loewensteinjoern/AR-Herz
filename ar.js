// Herz in AR – zwei Wege: im Raum aufstellen (WebXR, Android/Chrome) oder über dem Arbeitsblatt (Marker, alle Handys)
// Entwickelt und erstellt von Jörn Löwenstein mit Hilfe von künstlicher Intelligenz (Claude)
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { gewebeMaterial, erzeugeBlutfluss, Ekg, Herztoene, ladeModell, flussText, ZEITLUPE } from './herz-kern.js';
{
const $ = id => document.getElementById(id);
const zeigeInfo = (() => { let t; return s => { $('info-t').textContent = s; $('info-t').classList.add('an'); clearTimeout(t); t = setTimeout(() => $('info-t').classList.remove('an'), 2600); }; })();

let modus = null, renderer, szene, kamera;
let gltf, herz, wrap, mixer, schlag, auf, dauer = 0.77, blut, ekg, toene, meshes = [];
let puls = 75, groesse = 100, letztePhase = 0, zeitFaktor = 1;
const ebene = new THREE.Plane(new THREE.Vector3(0, 0, -1), 1000), lokalEbene = new THREE.Plane(new THREE.Vector3(0, 0, -1), 1000);
// Marker
let mindar, anker, halter, festhalten = false, aufrecht = false, drehung = 0;
// Raum
let sitzung, hitQuelle, refRaum, ring, platziert = false, raumWinkel = 0; const raumBasis = new THREE.Vector3();

const modellPromise = ladeModell(p => $('lade').textContent = 'Modell: ' + p).then(g => (gltf = g));

// Raum-AR nur anbieten, wo der Browser es kann (Android mit Chrome)
const raumMoeglich = navigator.xr && navigator.xr.isSessionSupported ? navigator.xr.isSessionSupported('immersive-ar').catch(() => false) : Promise.resolve(false);
raumMoeglich.then(ok => { $('b-raum').hidden = !ok; $('hinweis-raum').hidden = ok; });

// ---------- gemeinsamer Teil ----------
function herzEinrichten() {
  if (herz) return;
  herz = gltf.scene; herz.userData.herzWurzel = true;
  wrap = new THREE.Group(); wrap.add(herz); herz.updateMatrixWorld(true);
  herz.traverse(o => { if (o.isMesh) { o.material = gewebeMaterial(THREE, o, o.name || o.parent?.name || '', [ebene]); meshes.push(o); } });
  mixer = new THREE.AnimationMixer(herz);
  const clip = n => gltf.animations.find(a => a.name === n);
  schlag = mixer.clipAction(clip('Herzschlag')); dauer = clip('Herzschlag').duration; schlag.play();
  auf = mixer.clipAction(clip('Aufklappen')); auf.setLoop(THREE.LoopOnce); auf.clampWhenFinished = true; auf.play(); auf.paused = true;
  blut = erzeugeBlutfluss(THREE, [ebene]); blut.gruppe.visible = false; herz.add(blut.gruppe);
  ekg = new Ekg($('ekg-c'), $('phase'));
  setzePuls(puls);
}
function lichter(sz, r) {
  sz.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
  sz.add(new THREE.HemisphereLight(0xfff4ee, 0x402020, 1.0));
  const sonne = new THREE.DirectionalLight(0xffffff, 1.5); sonne.position.set(0.5, 1, 1); sz.add(sonne);
}
function aktualisiere(echt) {
  const dt = echt * zeitFaktor;          // Zeitlupe verlangsamt Herz, Blut und EKG gemeinsam
  mixer.update(dt);
  const phase = (schlag.time / dauer) % 1;
  if (blut.gruppe.visible) blut.schritt(dt, phase, puls);
  if (!schlag.paused) { ekg.zeichne(phase, dt); toene.pruefe(letztePhase, phase); letztePhase = phase; }
  if (zeitFaktor < 1) { const [t, w] = flussText(phase); if ($('fluss-t').textContent !== t) { $('fluss-t').textContent = t; $('fluss-w').textContent = w; } }
  herz.updateMatrixWorld(true); ebene.copy(lokalEbene).applyMatrix4(herz.matrixWorld);   // Schnitt wandert mit dem Herzen
}
function zeigeAR(m) {
  modus = m; $('start').hidden = true; $('pult').hidden = false;
  document.querySelectorAll('[data-modus]').forEach(b => { b.hidden = b.dataset.modus !== m; });
  setzeGroesse(groesse);
}
function fehler(e, text) {
  console.error(e);
  $('start').hidden = false; $('lade').textContent = text;
  $('b-raum').disabled = false; $('b-marker').disabled = false;
}

// ---------- Weg 1: im Raum aufstellen (WebXR) ----------
$('b-raum').addEventListener('click', async () => {
  $('b-raum').disabled = true; toene = new Herztoene();
  try {
    await modellPromise; herzEinrichten();
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight);
    renderer.xr.enabled = true; renderer.localClippingEnabled = true; $('raum').appendChild(renderer.domElement);
    szene = new THREE.Scene(); kamera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.01, 30); lichter(szene, renderer);
    ring = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.075, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xe0a94a }));
    ring.matrixAutoUpdate = false; ring.visible = false; szene.add(ring);
    wrap.rotation.set(0, 0, 0); wrap.visible = false; szene.add(wrap);
    sitzung = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test'], optionalFeatures: ['dom-overlay'], domOverlay: { root: $('overlay') } });
    renderer.xr.setReferenceSpaceType('local'); await renderer.xr.setSession(sitzung);
    refRaum = renderer.xr.getReferenceSpace();
    try { hitQuelle = await sitzung.requestHitTestSource({ space: await sitzung.requestReferenceSpace('viewer') }); } catch (e) { hitQuelle = null; }
    sitzung.addEventListener('select', () => { if (!platziert && ring.visible) platziere(); });
    sitzung.addEventListener('end', () => location.reload());
    $('suche-t').textContent = 'Handy langsam über Tisch oder Boden bewegen. Erscheint der Ring, antippen.'; $('suche').classList.add('an');
    zeigeAR('raum');
    const uhr = new THREE.Clock();
    renderer.setAnimationLoop((t, frame) => {
      const dt = Math.min(uhr.getDelta(), 0.05);
      if (frame && hitQuelle && !platziert) {
        const treffer = frame.getHitTestResults(hitQuelle);
        const pose = treffer.length ? treffer[0].getPose(refRaum) : null;
        ring.visible = !!pose; if (pose) ring.matrix.fromArray(pose.transform.matrix);
      }
      aktualisiere(dt); renderer.render(szene, kamera);
    });
  } catch (e) { fehler(e, 'Raum-AR ließ sich nicht starten. Öffne die Seite direkt in Chrome (eigener Tab) oder nutze „Mit Arbeitsblatt“.'); }
});
function platziere() {
  const cam = renderer.xr.getCamera(), cp = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
  raumBasis.setFromMatrixPosition(ring.matrix);
  raumWinkel = Math.atan2(cp.x - raumBasis.x, cp.z - raumBasis.z);   // Vorderseite zum Betrachter
  wrap.visible = true; platziert = true; ring.visible = false; setzeGroesse(groesse);
  $('suche').classList.remove('an'); zeigeInfo('Geh ruhig näher heran – auch ins Herz hinein');
}
$('b-neu').addEventListener('click', () => { platziert = false; wrap.visible = false; $('suche').classList.add('an'); });
// Knöpfe in der Steuerung sollen das Herz nicht neu aufstellen
$('pult').addEventListener('beforexrselect', e => e.preventDefault());

// ---------- Weg 2: über dem Arbeitsblatt (Marker) ----------
$('b-marker').addEventListener('click', async () => {
  $('b-marker').disabled = true; $('b-marker').firstChild.textContent = 'Kamera wird gestartet …'; toene = new Herztoene();
  try {
    await modellPromise; herzEinrichten();
    const { MindARThree } = await import('mindar-image-three');
    // missTolerance: kurze Aussetzer der Erkennung überbrücken, statt das Herz sofort auszublenden
    mindar = new MindARThree({ container: $('ar'), imageTargetSrc: './marker.mind', uiScanning: 'no', uiLoading: 'no', uiError: 'no', filterMinCF: 0.0001, filterBeta: 0.004, warmupTolerance: 3, missTolerance: 15 });
    ({ renderer, scene: szene, camera: kamera } = mindar);
    renderer.localClippingEnabled = true; lichter(szene, renderer);
    anker = mindar.addAnchor(0);
    halter = new THREE.Group(); halter.matrixAutoUpdate = false; halter.visible = false; szene.add(halter);
    anker.group.add(wrap);
    anker.onTargetFound = () => { $('suche').classList.remove('an'); if (halter.visible) { anker.group.add(wrap); halter.visible = false; } };
    anker.onTargetLost = () => {
      // Festhalten: letzte Lage übernehmen. matrixWorldNeedsUpdate ist nötig, sonst landet das Herz in der Kamera.
      if (festhalten) { halter.matrix.copy(anker.group.matrix); halter.matrixWorldNeedsUpdate = true; halter.add(wrap); halter.visible = true; }
      else $('suche').classList.add('an');
    };
    await mindar.start();
    zeigeAR('marker'); $('suche').classList.add('an');
    const uhr = new THREE.Clock();
    renderer.setAnimationLoop(() => { aktualisiere(Math.min(uhr.getDelta(), 0.05)); renderer.render(szene, kamera); });
  } catch (e) { $('b-marker').firstChild.textContent = 'Mit Arbeitsblatt'; fehler(e, 'Die Kamera ließ sich nicht starten. Bitte Kamera erlauben und die Seite in Safari oder Chrome öffnen.'); }
});

// ---------- Steuerung ----------
function setzeGroesse(v) {
  groesse = v; $('o-groesse').textContent = v + ' %';
  if (!wrap) return;
  if (modus === 'marker') {
    const s = (1 / 170) * v / 100; wrap.scale.setScalar(s);
    // liegend: Vorderseite zeigt aus dem Blatt heraus (von oben = Ansicht von vorne, auch für ein Blatt an der Tafel)
    // aufrecht: Herz steht senkrecht auf dem Blatt
    if (aufrecht) { wrap.rotation.set(Math.PI / 2, drehung, 0); wrap.position.set(0, -0.05, 105 * s + 0.12); }
    else { wrap.rotation.set(0, drehung, 0); wrap.position.set(0, 4 * s, 50 * s + 0.06); }
  }
  if (modus === 'raum') { const s = 0.0012 * v / 100; wrap.scale.setScalar(s); wrap.rotation.set(0, raumWinkel + drehung, 0); wrap.position.set(raumBasis.x, raumBasis.y + 105 * s + 0.02, raumBasis.z); }
}
function setzePuls(v) { puls = v; $('o-puls').textContent = v + '/min'; if (schlag) schlag.timeScale = (v / 60) * dauer; }
const schalte = (id, fn) => $(id).addEventListener('click', e => { const an = e.currentTarget.getAttribute('aria-pressed') !== 'true'; e.currentTarget.setAttribute('aria-pressed', an); fn(an); });
schalte('b-schlag', an => { if (schlag) schlag.paused = !an; });
schalte('b-blut', an => { if (blut) blut.gruppe.visible = an; if (an) zeigeInfo('Tipp: „Durchsichtig“ zeigt das Blut innen'); });
schalte('b-auf', an => { if (!auf) return; auf.paused = false; auf.timeScale = an ? 1 : -1; if (!an && auf.time === 0) auf.time = auf.getClip().duration; });
schalte('b-glas', an => meshes.forEach(o => { if (!o.material.userData.glas) return; o.material.transparent = an; o.material.opacity = an ? 0.28 : 1; o.material.depthWrite = !an; o.material.needsUpdate = true; }));
schalte('b-ton', an => toene?.schalte(an));
schalte('b-ekg', an => { $('ekg').style.display = an ? 'block' : 'none'; });
schalte('b-fest', an => { festhalten = an; zeigeInfo(an ? 'Herz bleibt stehen, auch ohne Blatt im Bild' : 'Herz folgt wieder dem Blatt'); if (!an && halter?.visible) { anker.group.add(wrap); halter.visible = false; } });
$('b-ende').addEventListener('click', () => { if (modus === 'raum' && sitzung) sitzung.end(); else location.reload(); });
$('r-puls').addEventListener('input', e => setzePuls(+e.target.value));
schalte('b-zeitlupe', an => {
  zeitFaktor = an ? ZEITLUPE : 1; $('fluss').hidden = !an;
  if (an) { for (const id of ['b-blut', 'b-glas']) if ($(id).getAttribute('aria-pressed') !== 'true') $(id).click(); zeigeInfo('Zeitlupe: etwa 6-mal langsamer'); }
});
$('r-groesse').addEventListener('input', e => setzeGroesse(+e.target.value));
$('r-drehen').addEventListener('input', e => { const v = +e.target.value; drehung = v * Math.PI / 180; $('o-drehen').textContent = v + '°'; setzeGroesse(groesse); });
schalte('b-aufrecht', an => { aufrecht = an; setzeGroesse(groesse); zeigeInfo(an ? 'Herz steht auf dem Blatt' : 'Herz liegt auf dem Blatt, Vorderseite nach oben'); });
$('r-schnitt').addEventListener('input', e => { const v = +e.target.value; lokalEbene.constant = v === 0 ? 1000 : 60 - v; $('o-schnitt').textContent = v === 0 ? 'aus' : v + ' %'; });
$('griff').addEventListener('click', () => { const offen = !$('pult').classList.toggle('zu'); $('griff').setAttribute('aria-expanded', offen); $('griff-t').textContent = offen ? 'Steuerung ausblenden' : 'Steuerung einblenden'; });

// Antippen benennt die Struktur (Marker-Weg; im Raum-Weg dient Antippen zum Aufstellen)
const strahl = new THREE.Raycaster(); let unten = null;
$('ar').addEventListener('pointerdown', e => unten = [e.clientX, e.clientY]);
$('ar').addEventListener('pointerup', e => {
  if (modus !== 'marker' || !unten || Math.hypot(e.clientX - unten[0], e.clientY - unten[1]) > 6) return;
  strahl.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, -e.clientY / innerHeight * 2 + 1), kamera);
  const t = strahl.intersectObjects(meshes, false).find(t => ebene.distanceToPoint(t.point) >= 0);
  if (t) zeigeInfo((t.object.name || t.object.parent?.name || '').replace(/_/g, ' ').replace(/ \((abnehmbar|aufklappbar)\)/, '').replace(' Vorderwand', ''));
});
}
