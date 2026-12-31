"use client";

import { Fragment, useLayoutEffect, useMemo } from "react";
import { createPortal } from "@react-three/fiber";
import { Outlines } from "@react-three/drei";
import * as THREE from "three";
import { bodyAt } from "./fineMesh";
import type { Quality } from "../graphics";
import { OUTLINE, posedOutline, unitsPerMetre } from "./outlineShader";

/** An ink line round a fighter's model, gear and all. `scale`: what the model is shown at; `quality`: how fine its body is (fineMesh.ts; give it a new `key` when that changes); `thickness` in metres. */
export function FighterOutlines({ model, scale, quality, thickness = OUTLINE.thickness }: { model: THREE.Object3D; scale: number; quality: Quality; thickness?: number }) {
  const meshes = useMemo(() => {
    const out: { mesh: THREE.Mesh; units: number }[] = [];
    model.traverse((o) => { if (o instanceof THREE.Mesh) out.push({ mesh: o, units: unitsPerMetre(o, model, scale) }); });
    return out;
  }, [model, scale]);

  // (after the outlines have made their meshes)
  useLayoutEffect(() => {
    for (const { mesh } of meshes) {
      mesh.traverse((o) => {
        if (o === mesh || !(o instanceof THREE.Mesh) || !(o.material instanceof THREE.ShaderMaterial) || !("thickness" in o.material.uniforms)) return;
        if (mesh instanceof THREE.SkinnedMesh) o.geometry = bodyAt(mesh.geometry, quality).ink; // (pushed out as one smooth skin, so the line has no gaps at the seams)
        o.frustumCulled = false; // (its bounds do not follow the pose, as the fighter's own do not)
        const posed = posedOutline(o.material.vertexShader);
        if (posed !== o.material.vertexShader) { o.material.vertexShader = posed; o.material.needsUpdate = true; }
      });
    }
  }, [meshes, quality]);

  return (
    <>
      {/* (`screenspace` is drei's name for a line that belongs to the model, in its own units; without it the thickness is in pixels) */}
      {meshes.map(({ mesh, units }) => (
        <Fragment key={mesh.uuid}>{createPortal(<Outlines screenspace angle={mesh instanceof THREE.SkinnedMesh ? 0 : Math.PI} thickness={thickness * units} color={OUTLINE.color} toneMapped={false} />, mesh)}</Fragment>
      ))}
    </>
  );
}
