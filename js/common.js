// js/common.js
import * as THREE from "three";

export function makeRenderer() {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  r.setSize(window.innerWidth, window.innerHeight);
  r.outputColorSpace = THREE.SRGBColorSpace;

  // Exposición/tono para interiores
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.6;   // súbelo a 1.8–2.0 si lo ves oscuro
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  return r;
}

export function makeCamera() {
  const cam = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.02, 1200);
  cam.position.set(3, 1.6, 3);
  return cam;
}

export function basicLights(scene) {
  // Mezcla que funciona bien con materiales simples de SketchUp
  const amb  = new THREE.AmbientLight(0xffffff, 0.45);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x4c5566, 0.55);
  const dir  = new THREE.DirectionalLight(0xffffff, 1.35);
  dir.position.set(8, 12, 6);
  dir.castShadow = true;
  dir.shadow.mapSize.set(1024, 1024);

  scene.add(amb, hemi, dir);
}

export function addGround(scene) {
  const geo = new THREE.PlaneGeometry(200, 200);
  const mat = new THREE.MeshStandardMaterial({ color: 0x2a2f3a, roughness: 0.95 });
  const floor = new THREE.Mesh(geo, mat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
}

export function onResize(camera, renderer) {
  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
}
