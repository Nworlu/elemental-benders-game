// Dress a body model in a custom fighter's look: recolour its skin, hair, top,
// trousers and trim, and hang its gear (a headband, bracers, a sash...) on its
// bones so it moves with them.
//
// The recolouring reads the body's own texture as it draws: the generated
// bodies are dressed for it (a white top, grey trousers, near-black belt,
// shoes and hair), so each texel is sorted by its colour (cloth is pale and
// grey, trim and hair nearly black, skin warm and saturated) and by its height
// on the body (top above the waist, hair above the neck), and given the chosen
// colour at the brightness the texture had there, so folds and shading stay.

import * as THREE from "three";
import type { BodyDef } from "./bodies";
import type { Look } from "./customCharacter";

/** Heights on the body, from the feet (0) to the top of the head (1). */
const WAIST = 0.55;
const NECK = 0.83;

type LookUniforms = {
  uSkin: { value: THREE.Color }; uHair: { value: THREE.Color }; uOutfit: { value: THREE.Color };
  uTrousers: { value: THREE.Color }; uTrim: { value: THREE.Color };
  uRef: { value: THREE.Vector3 }; uUp: { value: THREE.Vector3 }; uSpan: { value: THREE.Vector2 };
};

const PATCHED = "__lookUniforms";

function patchMaterial(mat: THREE.Material, u: LookUniforms): void {
  const m = mat as THREE.Material & { [PATCHED]?: LookUniforms };
  m[PATCHED] = u;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uUp;\nuniform vec2 uSpan;\nvarying float vLookH;")
      // The height in the body's own rest shape (before the skeleton poses it).
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLookH = (dot(position, uUp) - uSpan.x) / max(uSpan.y - uSpan.x, 1e-4);");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform vec3 uSkin; uniform vec3 uHair; uniform vec3 uOutfit; uniform vec3 uTrousers; uniform vec3 uTrim;
        uniform vec3 uRef; // the texture's typical brightness of skin, top and trousers
        varying float vLookH;`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        {
          vec3 c = diffuseColor.rgb;
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          float mx = max(c.r, max(c.g, c.b));
          float sat = (mx - min(c.r, min(c.g, c.b))) / max(mx, 1e-4);
          float dark = 1.0 - smoothstep(0.022, 0.05, l);
          float skin = smoothstep(0.28, 0.4, sat) * step(c.b, c.r) * (1.0 - dark);
          float cloth = (1.0 - smoothstep(0.16, 0.3, sat)) * (1.0 - dark);
          float top = smoothstep(${(WAIST - 0.02).toFixed(2)}, ${(WAIST + 0.02).toFixed(2)}, vLookH);
          vec3 fabric = mix(uTrousers * clamp(l / uRef.z, 0.25, 1.3), uOutfit * clamp(l / uRef.y, 0.3, 1.12), top);
          vec3 trim = mix(uTrim, uHair, step(${NECK.toFixed(2)}, vLookH)) * (0.6 + 0.4 * clamp(l / 0.02, 0.0, 2.0));
          vec3 col = c;
          col = mix(col, fabric, cloth);
          col = mix(col, uSkin * clamp(l / uRef.x, 0.35, 1.6), skin);
          col = mix(col, trim, dark);
          diffuseColor.rgb = col;
        }`,
      );
  };
  m.customProgramCacheKey = () => "look-v1";
  m.needsUpdate = true;
}

/** The body's up axis (the taller of Y and Z in its rest shape) and its height range along it. */
function restSpan(mesh: THREE.SkinnedMesh | THREE.Mesh): { up: THREE.Vector3; span: THREE.Vector2 } {
  const g = mesh.geometry;
  if (!g.boundingBox) g.computeBoundingBox();
  const b = g.boundingBox!;
  const yUp = b.max.y - b.min.y >= b.max.z - b.min.z;
  return yUp
    ? { up: new THREE.Vector3(0, 1, 0), span: new THREE.Vector2(b.min.y, b.max.y) }
    : { up: new THREE.Vector3(0, 0, 1), span: new THREE.Vector2(b.min.z, b.max.z) };
}

function setColours(u: LookUniforms, look: Look): void {
  u.uSkin.value.set(look.skin);
  u.uHair.value.set(look.hair);
  u.uOutfit.value.set(look.outfit);
  u.uTrousers.value.set(look.trousers);
  u.uTrim.value.set(look.trim);
}

/**
 * Recolour a body (a model loaded from body.model, already cloned for this
 * fighter). Its materials are copied first, so other fighters on the same
 * body keep their own colours. Call again with a new look to change it.
 */
export function recolourBody(object: THREE.Object3D, body: BodyDef, look: Look): void {
  object.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const existing = (mats[0] as THREE.Material & { [PATCHED]?: LookUniforms })[PATCHED];
    if (existing) {
      setColours(existing, look);
      return;
    }
    const { up, span } = restSpan(o);
    const u: LookUniforms = {
      uSkin: { value: new THREE.Color() }, uHair: { value: new THREE.Color() }, uOutfit: { value: new THREE.Color() },
      uTrousers: { value: new THREE.Color() }, uTrim: { value: new THREE.Color() },
      uRef: { value: new THREE.Vector3(body.ref.skin, body.ref.top, body.ref.trousers) }, uUp: { value: up }, uSpan: { value: span },
    };
    setColours(u, look);
    const copies = mats.map((mat) => {
      const copy = mat.clone();
      patchMaterial(copy, u);
      return copy;
    });
    o.material = Array.isArray(o.material) ? copies : copies[0];
  });
}

// --- gear ---------------------------------------------------------------------------

const GEAR_TAG = "__gear";

/** The distance from a bone to its child (the bone's length, in its own units). */
function boneLength(bone: THREE.Object3D | undefined, child: string): number {
  const c = bone?.getObjectByName(child);
  return c ? c.position.length() : 0;
}

function gearMaterial(colour: string): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: colour, roughness: 0.85 });
}

function attach(bone: THREE.Object3D | undefined, mesh: THREE.Object3D): void {
  if (!bone) return;
  mesh.userData[GEAR_TAG] = true;
  mesh.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = true;
  });
  bone.add(mesh);
}

/** Take off any gear this function put on before. */
export function removeGear(object: THREE.Object3D): void {
  const old: THREE.Object3D[] = [];
  object.traverse((o) => {
    if (o.userData[GEAR_TAG]) old.push(o);
  });
  for (const o of old) {
    o.removeFromParent();
    o.traverse((m) => {
      if (m instanceof THREE.Mesh) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    });
  }
}

/**
 * Hang the look's gear on the skeleton (Mixamo bone names). Sizes come from
 * the bones themselves, so the gear fits any body, in any units. Each bone's
 * own Y axis runs along it toward its child.
 */
export function dressGear(object: THREE.Object3D, look: Look): void {
  removeGear(object);
  const bone = (n: string) => object.getObjectByName(`mixamorig${n}`) ?? undefined;
  const trim = look.trim;

  // Head: a band round the brow (a bandana is deeper, with two tails behind the knot).
  if (look.gear.head !== "none") {
    const head = bone("Head");
    const h = boneLength(head, "mixamorigHeadTop_End") || 18;
    const band = look.gear.head === "bandana";
    const g = new THREE.Group();
    // (at the brow, hugging the head: a little above the eyes, the front lower than the back)
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.44, h * 0.46, h * (band ? 0.2 : 0.11), 28, 1, true), gearMaterial(band ? look.outfit : trim));
    (ring.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    ring.position.set(0, h * 0.64, -h * 0.02);
    ring.rotation.x = 0.18;
    g.add(ring);
    if (band) {
      for (const s of [-1, 1]) {
        const tail = new THREE.Mesh(new THREE.BoxGeometry(h * 0.1, h * 0.42, h * 0.02), gearMaterial(look.outfit));
        tail.position.set(s * h * 0.07, h * 0.42, -h * 0.46);
        tail.rotation.set(0.35, 0, s * 0.18);
        g.add(tail);
      }
    }
    attach(head, g);
  }

  // Forearms: leather bracers, or cloth wraps from the wrist halfway up.
  if (look.gear.arms !== "none") {
    for (const side of ["Left", "Right"]) {
      const fore = bone(`${side}ForeArm`);
      const len = boneLength(fore, `mixamorig${side}Hand`) || 25;
      const bracer = look.gear.arms === "bracers";
      const m = new THREE.Mesh(
        new THREE.CylinderGeometry(len * (bracer ? 0.15 : 0.13), len * (bracer ? 0.17 : 0.14), len * (bracer ? 0.42 : 0.5), 16, 1, true),
        gearMaterial(bracer ? trim : "#e9e2d2"),
      );
      (m.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      m.position.y = len * (bracer ? 0.7 : 0.72);
      attach(fore, m);
    }
  }

  // Waist: a sash tied over the belt, its ends hanging at one hip.
  if (look.gear.waist === "sash") {
    const hips = bone("Hips");
    const l = bone("LeftUpLeg");
    const r = bone("RightUpLeg");
    const w = l && r ? l.position.distanceTo(r.position) : 18;
    const g = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.8, w * 0.84, w * 0.34, 28, 1, true), gearMaterial(look.outfit === look.trim ? "#8b2e24" : trim));
    (ring.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    ring.position.y = w * 0.62;
    g.add(ring);
    for (const k of [0, 1]) {
      const end = new THREE.Mesh(new THREE.BoxGeometry(w * 0.28, w * 1.1, w * 0.04), ring.material);
      end.position.set(w * (0.62 + k * 0.12), w * 0.1, w * 0.4);
      end.rotation.set(0.1, 0.5, 0.08 + k * 0.1);
      g.add(end);
    }
    attach(hips, g);
  }
}
