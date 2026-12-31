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
import { patchShader, toonBands } from "../animation/materials";
import type { BodyDef } from "./bodies";
import type { Finish, Look } from "./customCharacter";

/** Heights on the body, from the feet (0) to the top of the head (1). */
const WAIST = 0.55;
const NECK = 0.83;

type LookUniforms = {
  uSkin: { value: THREE.Color }; uHair: { value: THREE.Color }; uOutfit: { value: THREE.Color };
  uTrousers: { value: THREE.Color }; uTrim: { value: THREE.Color };
  uRef: { value: THREE.Vector3 }; uUp: { value: THREE.Vector3 }; uSpan: { value: THREE.Vector2 };
  /** The finish: x silk (cloth), y metallic (trim), z glow (trim), each 0 or 1. */
  uFinish: { value: THREE.Vector3 };
};

const FINISH_VEC: Record<Finish, [number, number, number]> = { matte: [0, 0, 0], silk: [1, 0, 0], metallic: [0, 1, 0], glow: [0, 0, 1] };

const PATCHED = "__lookUniforms";

/** A drawn highlight, hard edged, up on the shoulder of whatever is polished: silk, metal. */
const SHINE = /* glsl */ `float shine = smoothstep(0.90, 0.92, dot(normal, normalize(normalize(vViewPosition) + vec3(0.25, 0.55, 0.0))));`;

function patchMaterial(mat: THREE.Material, u: LookUniforms): void {
  const m = mat as THREE.Material & { [PATCHED]?: LookUniforms };
  m[PATCHED] = u;
  patchShader(m, "look", (shader) => {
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
        uniform vec3 uFinish; // silk, metallic, glow
        varying float vLookH;
        float lookCloth; float lookTrim; vec3 lookTrimColour; // (found in map_fragment, used for the finish below)`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        {
          vec3 c = diffuseColor.rgb;
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          float mx = max(c.r, max(c.g, c.b));
          float sat = (mx - min(c.r, min(c.g, c.b))) / max(mx, 1e-4);
          // Skin first, by its warmth (strongly coloured, red over blue), however dark it is;
          // then near-black trim and hair, which are nearly grey; the rest of the grey is cloth.
          float skin = smoothstep(0.3, 0.45, sat) * step(c.b, c.r) * step(0.003, l);
          float dark = (1.0 - smoothstep(0.022, 0.05, l)) * (1.0 - skin);
          float cloth = (1.0 - smoothstep(0.16, 0.3, sat)) * (1.0 - dark) * (1.0 - skin);
          float top = smoothstep(${(WAIST - 0.02).toFixed(2)}, ${(WAIST + 0.02).toFixed(2)}, vLookH);
          vec3 fabric = mix(uTrousers * clamp(l / uRef.z, 0.25, 1.3), uOutfit * clamp(l / uRef.y, 0.3, 1.12), top);
          vec3 trim = mix(uTrim, uHair, step(${NECK.toFixed(2)}, vLookH)) * (0.6 + 0.4 * clamp(l / 0.02, 0.0, 2.0));
          vec3 col = c;
          col = mix(col, fabric, cloth);
          col = mix(col, uSkin * clamp(l / uRef.x, 0.35, 1.6), skin);
          col = mix(col, trim, dark);
          diffuseColor.rgb = col;
          lookCloth = cloth;
          lookTrim = dark * (1.0 - step(${NECK.toFixed(2)}, vLookH)); // the belt and shoes, not the hair
          lookTrimColour = uTrim;
        }`,
      )
      // The finish: silk makes the cloth glossy; metallic makes the trim polished metal; glow lights it.
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.32, lookCloth * uFinish.x);
        roughnessFactor = mix(roughnessFactor, 0.28, lookTrim * uFinish.y);`,
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, 0.95, lookTrim * uFinish.y);`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += lookTrimColour * lookTrim * uFinish.z * 1.6;
        #ifdef TOON
          ${SHINE}
          totalEmissiveRadiance += diffuseColor.rgb * (lookCloth * uFinish.x * 0.30 + lookTrim * uFinish.y * 1.1) * shine;
        #endif`,
      );
  });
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
  u.uFinish.value.set(...FINISH_VEC[look.finish ?? "matte"]);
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
    if (mats[0] instanceof THREE.ShaderMaterial) return; // (the ink line round it)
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
      uFinish: { value: new THREE.Vector3() },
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

/** An ellipse fitted round the body at one height along a bone, in that bone's own space (Y along the bone). */
type Fit = { cx: number; cy: number; cz: number; rx: number; rz: number; span: number };

const _bind = new THREE.Matrix4();

/**
 * Measure the body round a bone: take the vertices that mostly move with
 * `owners`, put them in `attach`'s space (as the skin was bound), and fit an
 * ellipse to the slice of them at height `at` (a share of their extent along
 * the bone, or { y } in the bone's units). Percentiles, not extremes, so a
 * spike of hair or a flap of cloth does not blow it up. Null when the body has
 * too few vertices there (then the gear is left off).
 */
function fitAround(object: THREE.Object3D, attach: string, owners: readonly string[], at: number | { y: number }, thick = 0.05): Fit | null {
  const pts: THREE.Vector3[] = [];
  object.traverse((o) => {
    if (!(o instanceof THREE.SkinnedMesh)) return;
    const bones = o.skeleton.bones;
    const ai = bones.findIndex((b) => b.name === attach);
    if (ai < 0) return;
    const own = new Set(owners.map((n) => bones.findIndex((b) => b.name === n)).filter((i) => i >= 0));
    _bind.multiplyMatrices(o.skeleton.boneInverses[ai], o.bindMatrix);
    const g = o.geometry;
    const pos = g.getAttribute("position");
    const si = g.getAttribute("skinIndex");
    const sw = g.getAttribute("skinWeight");
    if (!pos || !si || !sw) return;
    for (let i = 0; i < pos.count; i++) {
      let best = -1;
      let bw = 0;
      for (let k = 0; k < 4; k++) {
        const w = sw.getComponent(i, k);
        if (w > bw) { bw = w; best = si.getComponent(i, k); }
      }
      if (own.has(best)) pts.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(_bind));
    }
  });
  if (pts.length < 30) return null;
  const pick = (a: number[], f: number) => a[Math.min(a.length - 1, Math.max(0, Math.floor(a.length * f)))];
  const ys = pts.map((p) => p.y).sort((a, b) => a - b);
  const lo = pick(ys, 0.02);
  const span = pick(ys, 0.98) - lo;
  const y = typeof at === "number" ? lo + at * span : at.y;
  const d = Math.max(thick * span, 1e-6);
  const slice = pts.filter((p) => Math.abs(p.y - y) < d);
  if (slice.length < 10) return null;
  const xs = slice.map((p) => p.x).sort((a, b) => a - b);
  const zs = slice.map((p) => p.z).sort((a, b) => a - b);
  const x0 = pick(xs, 0.03), x1 = pick(xs, 0.97), z0 = pick(zs, 0.03), z1 = pick(zs, 0.97);
  return { cx: (x0 + x1) / 2, cy: y, cz: (z0 + z1) / 2, rx: (x1 - x0) / 2, rz: (z1 - z0) / 2, span };
}

/** An open band round a fitted ellipse, a little proud of the surface so it sits on it. */
function band(fit: Fit, height: number, pad: number, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 32, 1, true), mat);
  m.scale.set(fit.rx * pad, height, fit.rz * pad);
  m.position.set(fit.cx, fit.cy, fit.cz);
  return m;
}

/** Gear in a colour, in the look's finish (metallic polishes it, glow lights it; silk is for cloth, so gear stays as made). */
function gearMaterial(colour: string, finish: Finish = "matte"): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({ color: colour, gradientMap: toonBands() });
  if (finish === "glow") { m.emissive.set(colour); m.emissiveIntensity = 1.4; }
  if (finish === "metallic") {
    patchShader(m, "metal", (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        ${SHINE}
        totalEmissiveRadiance += diffuseColor.rgb * shine * 1.1;`);
    });
  }
  return m;
}

function attach(bone: THREE.Object3D | undefined, mesh: THREE.Object3D): void {
  if (!bone) return;
  mesh.userData[GEAR_TAG] = true;
  mesh.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true;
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
 * Hang the look's gear on the skeleton (Mixamo bone names), each piece fitted
 * to this body's own mesh (see fitAround), so it sits right on any body, in
 * any units. Bones' own Y axes run along them; their Z faces forward.
 */
export function dressGear(object: THREE.Object3D, look: Look): void {
  removeGear(object);
  const bone = (n: string) => object.getObjectByName(`mixamorig${n}`) ?? undefined;
  const trim = look.trim;
  const finish = look.finish ?? "matte";

  // Head: a band round the brow; a bandana is deeper, knotted behind with two tails; a circlet is a thin
  // ring (metal unless the finish says otherwise) with a stone over the brow.
  if (look.gear.head === "circlet") {
    const head = bone("Head");
    const skull = head?.getObjectByName("mixamorigHeadTop_End")?.position.length() ?? 0;
    const fit = skull > 0 ? fitAround(object, "mixamorigHead", ["mixamorigHead", "mixamorigHeadTop_End"], { y: skull * 0.74 }, 0.035) : null;
    if (fit && head) {
      const g = new THREE.Group();
      g.add(band(fit, fit.span * 0.035, 1.04, gearMaterial(trim, finish === "matte" ? "metallic" : finish)));
      const stone = new THREE.Mesh(new THREE.OctahedronGeometry(fit.rx * 0.13), new THREE.MeshToonMaterial({ color: look.outfit, gradientMap: toonBands(), emissive: look.outfit, emissiveIntensity: 0.25 }));
      stone.scale.set(1, 1.3, 0.6);
      stone.position.set(fit.cx, fit.cy, fit.cz + fit.rz * 1.06);
      g.add(stone);
      attach(head, g);
    }
  } else if (look.gear.head !== "none") {
    const bandana = look.gear.head === "bandana";
    const head = bone("Head");
    // The brow's height from the skull's own joints (the head joint to the top of the head), so hair
    // and neck in the mesh do not move it; its width from the mesh there.
    const skull = head?.getObjectByName("mixamorigHeadTop_End")?.position.length() ?? 0;
    const fit = skull > 0 ? fitAround(object, "mixamorigHead", ["mixamorigHead", "mixamorigHeadTop_End"], { y: skull * (bandana ? 0.73 : 0.71) }, 0.035) : null;
    if (fit && head) {
      const mat = gearMaterial(trim, finish);
      const g = new THREE.Group();
      g.add(band(fit, fit.span * (bandana ? 0.2 : 0.08), 1.05, mat));
      if (bandana) {
        for (const s of [-1, 1]) {
          const tail = new THREE.Mesh(new THREE.BoxGeometry(fit.rx * 0.22, fit.span * 0.4, fit.rx * 0.04), mat);
          tail.position.set(fit.cx + s * fit.rx * 0.14, fit.cy - fit.span * 0.16, fit.cz - fit.rz * 1.08);
          tail.rotation.set(0.25, 0, s * 0.2);
          g.add(tail);
        }
      }
      attach(head, g);
    }
  }

  // Upper arms: two thin bands round each, just under the shoulder.
  if (look.gear.arms === "armbands") {
    for (const side of ["Left", "Right"]) {
      const name = `mixamorig${side}Arm`;
      const arm = bone(`${side}Arm`);
      const g = new THREE.Group();
      for (const at of [0.42, 0.5]) {
        const fit = fitAround(object, name, [name], at, 0.06);
        if (fit) g.add(band(fit, fit.span * 0.05, 1.09, gearMaterial(trim, finish)));
      }
      if (arm && g.children.length) attach(arm, g);
    }
  }
  // Forearms: gauntlets, long over the forearm and flared into a cuff at the wrist.
  if (look.gear.arms === "gauntlets") {
    for (const side of ["Left", "Right"]) {
      const name = `mixamorig${side}ForeArm`;
      const fore = bone(`${side}ForeArm`);
      const body = fitAround(object, name, [name], 0.6, 0.06);
      const wrist = fitAround(object, name, [name], 0.9, 0.06);
      if (!fore || !body) continue;
      const g = new THREE.Group();
      g.add(band(body, body.span * 0.62, 1.14, gearMaterial(trim, finish)));
      if (wrist) {
        const cuff = new THREE.Mesh(new THREE.CylinderGeometry(1.32, 1.12, 1, 28, 1, true), gearMaterial(trim, finish));
        cuff.scale.set(wrist.rx, wrist.span * 0.12, wrist.rz);
        cuff.position.set(wrist.cx, wrist.cy, wrist.cz);
        g.add(cuff);
      }
      attach(fore, g);
    }
  }
  // Forearms: leather bracers, or cloth wraps, toward the wrist.
  if (look.gear.arms === "bracers" || look.gear.arms === "wraps") {
    const bracer = look.gear.arms === "bracers";
    for (const side of ["Left", "Right"]) {
      const name = `mixamorig${side}ForeArm`;
      const fit = fitAround(object, name, [name], 0.68, 0.06);
      const fore = bone(`${side}ForeArm`);
      if (fit && fore) attach(fore, band(fit, fit.span * (bracer ? 0.38 : 0.5), bracer ? 1.12 : 1.06, gearMaterial(bracer ? trim : "#e9e2d2", bracer ? finish : "matte")));
    }
  }

  // Waist: a sash over the belt (where the spine meets the hips), its ends hanging at one hip.
  if (look.gear.waist === "sash") {
    const fit = fitAround(object, "mixamorigSpine", ["mixamorigHips", "mixamorigSpine"], { y: 0 }, 0.04);
    const spine = bone("Spine");
    if (fit && spine) {
      const mat = gearMaterial(look.outfit === look.trim ? "#8b2e24" : trim, finish);
      const g = new THREE.Group();
      const h = fit.rx * 0.32;
      g.add(band(fit, h, 1.07, mat));
      for (const k of [0, 1]) {
        const end = new THREE.Mesh(new THREE.BoxGeometry(fit.rx * 0.26, fit.rx * 1.1, fit.rx * 0.04), mat);
        end.position.set(fit.cx + fit.rx * (0.62 + k * 0.1), fit.cy - fit.rx * 0.55, fit.cz + fit.rz * 0.85);
        end.rotation.set(0.1, 0.45, 0.08 + k * 0.1);
        g.add(end);
      }
      attach(spine, g);
    }
  }

  // Waist: tassets, four plates hung from a belt, over the front and back of each thigh.
  if (look.gear.waist === "tassets") {
    const fit = fitAround(object, "mixamorigSpine", ["mixamorigHips", "mixamorigSpine"], { y: 0 }, 0.04);
    const spine = bone("Spine");
    if (fit && spine) {
      const mat = gearMaterial(trim, finish);
      const g = new THREE.Group();
      g.add(band(fit, fit.rx * 0.22, 1.08, mat));
      for (const a of [0.62, -0.62, Math.PI - 0.62, Math.PI + 0.62]) {
        // (a plate hung by its top edge from the belt, facing out, tilted out over the billow of the trousers)
        const plate = new THREE.Mesh(new THREE.BoxGeometry(fit.rx * 0.8, fit.rx * 1.25, fit.rx * 0.06), mat);
        plate.geometry.translate(0, -fit.rx * 0.6, 0);
        plate.position.set(fit.cx + Math.sin(a) * fit.rx * 1.06, fit.cy + fit.rx * 0.06, fit.cz + Math.cos(a) * fit.rz * 1.06);
        plate.rotation.set(-0.42, a, 0, "YXZ");
        g.add(plate);
      }
      attach(spine, g);
    }
  }

  // Shoulders: guards, a flared cap of two layers round the top of each upper arm.
  if (look.gear.shoulders === "guards") {
    for (const side of ["Left", "Right"]) {
      const name = `mixamorig${side}Arm`;
      const arm = bone(`${side}Arm`);
      const fit = fitAround(object, name, [name], 0.12, 0.08);
      if (!arm || !fit) continue;
      const mat = gearMaterial(trim, finish);
      const g = new THREE.Group();
      // (each layer flares wide toward the shoulder, the outer one wider, like plates over the joint)
      for (const [k, at] of [[0, -0.03], [1, 0.08]] as const) {
        const layer = new THREE.Mesh(new THREE.CylinderGeometry(1.18 - k * 0.06, 1.62 - k * 0.14, 1, 28, 1, true), mat);
        layer.scale.set(fit.rx, fit.span * 0.15, fit.rz);
        layer.position.set(fit.cx, fit.cy + at * fit.span, fit.cz);
        g.add(layer);
      }
      attach(arm, g);
    }
  }
}
