# Lizenzen und Herkunft

Diese Datei listet alles auf, was nicht selbst geschrieben wurde, und die Bedingungen, unter denen es genutzt wird. Alle Dateien werden von der eigenen Adresse ausgeliefert; die Seiten laden nichts von fremden Servern.

## three.js r160 (`vendor/three/`)

3D-Bibliothek. Die Dateien `build/three.module.js` sowie aus `examples/jsm/` die Dateien `loaders/GLTFLoader.js`, `utils/BufferGeometryUtils.js`, `controls/OrbitControls.js`, `environments/RoomEnvironment.js` und `renderers/CSS3DRenderer.js` stammen unverändert aus dem npm-Paket `three@0.160.0` (https://github.com/mrdoob/three.js). MIT-Lizenz, Wortlaut in `lizenzen/three.js-LICENSE.txt`.

## MindAR 1.2.5 (`vendor/mindar/`)

Bilderkennung für den Arbeitsblatt-Marker. Die Dateien `mindar-image-three.prod.js`, `controller-mGt1s8dJ.js` und `ui-fBadYuor.js` stammen unverändert aus dem npm-Paket `mind-ar@1.2.5` (https://github.com/hiukim/mind-ar-js). MIT-Lizenz, Copyright (c) 2020 hiukim, Wortlaut in `lizenzen/MindAR-LICENSE.txt`.

## TensorFlow.js (in `vendor/mindar/controller-mGt1s8dJ.js` enthalten)

MindAR bringt Teile von TensorFlow.js mit (Google LLC). Apache-Lizenz 2.0; die Hinweise der Autoren stehen unverändert in der Datei, der Lizenztext in `lizenzen/TensorFlow.js-Apache-2.0.txt`.

## Eigene Arbeit

- Herzmodell (`herz.glb`): in Blender per Skript aus anatomischen Maßen berechnet, keine fremden Modelle oder Vorlagen.
- Markerbild (`marker.png`), Erkennungsdaten (`marker.mind`) und Arbeitsblatt: aus dem eigenen Herz-Rendering erstellt.
- Seiten, Bedienung, Blutfluss, EKG, Herztöne und Texte: für dieses Projekt geschrieben.
- Bekannte Verfahren, selbst umgesetzt: Surface Nets (Sarah F. Gibson, 1998), weiches Minimum „smin“ (Inigo Quilez).
- Schriften werden nicht mitgeliefert: Die Seiten nutzen die Schriften des Geräts.

Entwickelt und erstellt von Jörn Löwenstein mit Hilfe von künstlicher Intelligenz (Claude)
