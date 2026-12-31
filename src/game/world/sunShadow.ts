// The shadows the sun casts. One map stretched over a whole arena is too coarse
// for a fighter's shadow (3 cm to a dot, and a low sun draws every dot out to
// twice that), so there are two: a fine one over what is near the camera, where
// the fight is, and one over the arena. three.js draws and blends them (its
// SunLight); what each one covers is decided here.

import * as THREE from "three";
import { SunLightShadow } from "three/addons/lights/SunLightShadow.js";

export const SUN_SHADOW = {
  /** Dots across each of the two maps. */
  mapSize: { high: 2048, low: 1024 },
  /** The fine map covers a ball of this radius (m) in front of the camera: always the same, so its dots never change size, or the edges would crawl. */
  near: 12.5,
  /** It gives way to the other one over this last share of its reach. */
  fade: 0.12,
  /** The other covers the ground this far (m) from the middle, and what stands on it up to `tall` (m). */
  arena: 30, tall: 12,
  /** How far (m) past the middle of the arena the light goes on. */
  beyond: 85,
  /** Kept clear of the surface that casts them (m), or it would shade itself: by a little more in the coarser map. */
  clear: 0.012, clearFar: 0.04,
  /** (Crisp: the edge of a shadow is a line, like the rest of the drawing.) */
  softness: 1,
} as const;

/**
 * The slice of the view a ball of radius `r` can hold: how deep it goes, and how
 * far in front of the camera the ball's middle is. `spread` is the picture's
 * half-diagonal one metre away.
 */
export function sliceInBall(r: number, spread: number): { depth: number; middle: number } {
  // A wide view is bound by its far corners, a narrow one by its length.
  const depth = spread >= 1 ? r / spread : (2 * r) / (1 + spread * spread);
  return { depth, middle: Math.min(depth, (depth * (1 + spread * spread)) / 2) };
}

/** What the arena's map covers, up and down as the sun sees it, with the sun `rise` (the sine of its height) above the horizon: the lower it is, the flatter the ground looks to it. */
export function arenaSpan(rise: number): { top: number; bottom: number } {
  const { arena, tall } = SUN_SHADOW;
  return { bottom: -arena * rise, top: arena * rise + tall * Math.sqrt(Math.max(0, 1 - rise * rise)) };
}

const LOOP = /for \( int i = SUN_LIGHT_CASCADES - 1;[\s\S]*?return shadow;/;

/**
 * three.js loops over both maps for every dot of the picture, which costs a good
 * millisecond a frame (1920 by 1080). Here each dot picks its map
 * first and reads only that one; over the stretch where the fine map gives way,
 * neighbouring dots pick differently, so there is no seam.
 */
export function readOneMap(chunk: string): string {
  return chunk.replace(LOOP, `
			vec4 fine = sunShadowCascade[ cascadeOffset ];
			float giveWay = smoothstep( fine.z, fine.y, viewDepth );
			int map = giveWay > fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) ? 1 : 0;
			return getShadow( shadowMap, sunLightShadow.shadowMapSize, sunLightShadow.shadowIntensity, sunLightShadow.shadowBias, sunLightShadow.shadowRadius, sunShadowMatrix[ cascadeOffset + map ] * shadowWorldPosition );`);
}
// (for every material: they all take the sun's shadow from this one piece of shader)
THREE.ShaderChunk.shadowmap_pars_fragment = readOneMap(THREE.ShaderChunk.shadowmap_pars_fragment);

/** What three.js reads from a sun's shadow that its types leave out. */
type Inner = {
  _viewports: THREE.Vector4[];
  /** For each map, how far from the camera it begins, ends, and begins to give way. */
  _cascadeData: THREE.Vector4[];
  _updateMatrix(camera: THREE.OrthographicCamera, matrix: THREE.Matrix4, frustum: THREE.Frustum, viewport: THREE.Vector4): void;
};

const FAR_AWAY = 1e10;
const _toSun = new THREE.Vector3(), _up = new THREE.Vector3(), _at = new THREE.Vector3(), _look = new THREE.Vector3(), ORIGIN = new THREE.Vector3();
const _facing = new THREE.Matrix4(), _back = new THREE.Matrix4();

/** The two maps of a fight's sun (which stands where its light comes from, and shines at the middle of the arena). */
export class FightSunShadow extends SunLightShadow {
  constructor(mapSize: number) {
    super();
    this.mapSize.set(mapSize, mapSize);
    this.radius = SUN_SHADOW.softness;
    this.normalBias = 0.015;
  }

  override updateMatrices(light: THREE.Light, view?: THREE.Camera): void {
    if (!(view instanceof THREE.PerspectiveCamera)) return super.updateMatrices(light, view);
    const inner = this as unknown as Inner;
    _toSun.setFromMatrixPosition(light.matrixWorld);
    const away = _toSun.length();
    _toSun.divideScalar(away || 1);
    _up.set(0, 1, 0);
    if (Math.abs(_toSun.y) > 0.99) _up.set(0, 0, 1);
    _facing.lookAt(_toSun, ORIGIN, _up);
    _back.copy(_facing).transpose();
    // (a margin round each map, so that softening one never reads from the other beside it)
    const margin = 2 / this.mapSize.x, dots = this.mapSize.x * (1 - 2 * margin);
    for (let i = 0; i < 2; i++) inner._viewports[i].set(i + margin, margin, 1 - 2 * margin, 1 - 2 * margin);

    const tall = Math.tan(THREE.MathUtils.degToRad(view.fov) / 2) / view.zoom;
    const { depth, middle } = sliceInBall(SUN_SHADOW.near, tall * Math.hypot(1, view.aspect));
    view.getWorldDirection(_look);
    _at.setFromMatrixPosition(view.matrixWorld).addScaledVector(_look, middle).applyMatrix4(_back);
    // It moves with the camera a whole dot at a time, or the edges of still shadows would shimmer.
    const dot = (2 * SUN_SHADOW.near) / dots;
    const x = Math.round(_at.x / dot) * dot, y = Math.round(_at.y / dot) * dot, r = SUN_SHADOW.near;
    this.cover(0, away, x - r, x + r, y + r, y - r, SUN_SHADOW.clear);
    const { top, bottom } = arenaSpan(_toSun.y);
    this.cover(1, away, -SUN_SHADOW.arena, SUN_SHADOW.arena, top, bottom, SUN_SHADOW.clearFar);
    const fadeFrom = depth * (1 - SUN_SHADOW.fade);
    inner._cascadeData[0].set(-FAR_AWAY, depth, fadeFrom, 0);
    inner._cascadeData[1].set(fadeFrom, FAR_AWAY, FAR_AWAY / 2, 0);
  }

  /** Point one map's camera from the sun at a rectangle, as the sun sees it, `clear` metres off every surface. */
  private cover(i: number, away: number, left: number, right: number, top: number, bottom: number, clear: number): void {
    const camera = this.getCamera(i), inner = this as unknown as Inner, near = 0.5, far = away + SUN_SHADOW.beyond;
    camera.position.copy(_toSun).multiplyScalar(away);
    camera.quaternion.setFromRotationMatrix(_facing);
    camera.left = left; camera.right = right; camera.top = top; camera.bottom = bottom;
    camera.near = near; camera.far = far;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    inner._updateMatrix(camera, this.getMatrix(i), this.getFrustum(i), inner._viewports[i]);
    this.getMatrix(i).elements[14] -= clear / (far - near);
  }
}
