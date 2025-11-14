// js/viewer-fbx.js
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
import { VRButton } from "three/addons/webxr/VRButton.js";
import { makeRenderer, makeCamera, basicLights, addGround, onResize } from "./common.js";

/**
 * bootViewer opciones:
 *  - modelUrl: ruta al .fbx
 *  - addGround: bool (si tu modelo NO tiene piso, usa true)
 *  - startInside: bool, coloca la cámara dentro del salón
 *  - materialsMode: "original" | "lambert" | "standard" | "smart"
 *      original  → usa lo que venga
 *      lambert   → convierte a MeshLambertMaterial (colores planos más claros)
 *      standard  → MeshStandardMaterial (PBR simple)
 *      smart     → intenta preservar mapas y color; corrige negros y activa DoubleSide
 */
export async function bootViewer({ modelUrl, addGround: addFloor = false, startInside = true, materialsMode = "smart" }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1020);

  const camera = makeCamera();
  const renderer = makeRenderer();
  renderer.xr.enabled = true;
  document.body.appendChild(renderer.domElement);
  document.body.appendChild(VRButton.createButton(renderer));

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.05;
  controls.maxDistance = 120;
  controls.minDistance = 0.2;
  controls.maxPolarAngle = Math.PI * 0.49;

  basicLights(scene);
  if (addFloor) addGround(scene);

  const loader = new FBXLoader();
  const overlay = document.getElementById("loading");

  try {
    const root = await loader.loadAsync(modelUrl);

    // === Auto-escala: mayor dimensión ≈ 12 m (ajústalo si tu salón mide distinto) ===
    const box0 = new THREE.Box3().setFromObject(root);
    const size0 = new THREE.Vector3(); box0.getSize(size0);
    const objetivo = 12;
    const maxDim = Math.max(size0.x, size0.y, size0.z) || 1;
    const s = objetivo / maxDim;
    root.scale.setScalar(s);

    // Centrar al origen tras la escala
    const c0 = box0.getCenter(new THREE.Vector3());
    root.position.sub(c0.multiplyScalar(s));

    // === Materiales ===
    root.traverse(o => {
      if (!o.isMesh) return;

      o.castShadow = true;
      o.receiveShadow = true;

      // Si hay vertex colors, actívalos
      if (o.geometry && o.geometry.getAttribute("color")) {
        if (o.material) o.material.vertexColors = true;
      }

      // Normaliza materiales
      if (materialsMode === "original") {
        // Solo corrige lado y espacios de color
        if (o.material) {
          setCommonMaterialProps(o.material);
        }
      } else if (materialsMode === "lambert") {
        o.material = makeLambert(o.material);
      } else if (materialsMode === "standard") {
        o.material = makeStandard(o.material);
      } else {
        // "smart": intenta respetar mapas, arreglar oscuros y caras inversas
        o.material = makeSmart(o.material);
      }
    });

    scene.add(root);

    // === Cámara interior ===
    const box = new THREE.Box3().setFromObject(root);
    const size = new THREE.Vector3(); box.getSize(size);
    const center = box.getCenter(new THREE.Vector3());

    const eyeY = Math.max(box.min.y + 1.6, center.y);
    const dz   = Math.max(size.z * 0.22, 1.2);

    controls.target.set(center.x, eyeY, center.z);
    if (startInside) {
      camera.position.set(controls.target.x, eyeY, controls.target.z + dz);
    } else {
      camera.position.set(center.x + size.x, eyeY, center.z + size.z);
    }
    camera.near = 0.02;
    camera.far  = 1200;
    camera.updateProjectionMatrix();

    // Atajos útiles
    window.addEventListener("keydown", (e) => {
      const k = e.key.toLowerCase();
      if (k === "f") {
        const diag = size.length();
        const dist = diag / (2 * Math.tan((camera.fov * Math.PI/180) / 2));
        controls.target.copy(center);
        camera.position.set(center.x, Math.max(center.y, eyeY), center.z + dist * 1.1);
      }
      if (k === "l") {
        renderer.toneMappingExposure = Math.min(renderer.toneMappingExposure + 0.2, 2.2);
        console.log("Exposure:", renderer.toneMappingExposure.toFixed(2));
      }
      if (k === "k") {
        renderer.toneMappingExposure = Math.max(renderer.toneMappingExposure - 0.2, 0.8);
        console.log("Exposure:", renderer.toneMappingExposure.toFixed(2));
      }
    });

  } catch (err) {
    console.error("Error cargando FBX:", err);
    alert("No se pudo cargar el modelo FBX. Revisa la ruta en model-vr.html → modelUrl.");
  } finally {
    overlay?.remove();
  }

  onResize(camera, renderer);
  renderer.setAnimationLoop(() => {
    controls.update();
    renderer.render(scene, camera);
  });
}

/* ---------------- helpers de materiales ---------------- */

function setCommonMaterialProps(mat) {
  if (Array.isArray(mat)) {
    mat.forEach(m => setCommonMaterialProps(m));
    return;
  }
  if (!mat) return;
  // Evita caras “transparentes” por reverso
  mat.side = THREE.DoubleSide;

  // Asegura sRGB en mapas albedo/emissive
  if (mat.map) mat.map.colorSpace = THREE.SRGBColorSpace;
  if (mat.emissiveMap) mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;

  // Algunos FBX traen colores casi negros; súbelos un poco
  if (mat.color && mat.color.r + mat.color.g + mat.color.b < 0.3) {
    const k = 0.4; // eleva el mínimo
    mat.color.r = Math.max(mat.color.r, k);
    mat.color.g = Math.max(mat.color.g, k);
    mat.color.b = Math.max(mat.color.b, k);
  }
}

function makeLambert(src) {
  const base = (Array.isArray(src) ? src[0] : src) || {};
  const mat = new THREE.MeshLambertMaterial({
    color: base.color ? base.color.clone() : new THREE.Color(0xcccccc),
    map: base.map || null,
    side: THREE.DoubleSide,
    vertexColors: !!base.vertexColors
  });
  setCommonMaterialProps(mat);
  return mat;
}

function makeStandard(src) {
  const base = (Array.isArray(src) ? src[0] : src) || {};
  const mat = new THREE.MeshStandardMaterial({
    color: base.color ? base.color.clone() : new THREE.Color(0xdddddd),
    map: base.map || null,
    normalMap: base.normalMap || null,
    roughnessMap: base.roughnessMap || null,
    metalnessMap: base.metalnessMap || null,
    roughness: base.roughness !== undefined ? base.roughness : 0.9,
    metalness: base.metalness !== undefined ? base.metalness : 0.0,
    side: THREE.DoubleSide,
    vertexColors: !!base.vertexColors
  });
  setCommonMaterialProps(mat);
  return mat;
}

function makeSmart(src) {
  // usa mapas si existen; si no, Lambert para colores planos, y aclara si estaba negro
  const hasMaps =
    !!(src && (src.map || src.normalMap || src.roughnessMap || src.metalnessMap));
  return hasMaps ? makeStandard(src) : makeLambert(src);
}
