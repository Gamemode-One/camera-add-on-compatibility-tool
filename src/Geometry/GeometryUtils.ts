import * as THREE from "three";
import Data from "../Data.ts";
import { type CubeEntry, type Direction, type FaceUV, type Vec3 } from "../SilverPack/Types.ts";
import { type VanillaCube, type VanillaFaceUV } from "../Vanilla/Types.ts";
import VecMath from "./VecMath.ts";

/** Rotation maths for Bedrock Euler angles (using Three.js), and conversion between vanilla cube UVs and per-face UV rects */
export default class GeometryUtils {
    //#region Rotation

    /** Minecraft Bedrock Euler angles (degrees) → a new THREE.Quaternion.
     *  Bedrock rotates in ZYX order, but its X and Z angles have the opposite sign to a standard right-handed rotation. */
    public static degToQuat(deg: Vec3): THREE.Quaternion {
        const toRad = THREE.MathUtils.degToRad;
        return new THREE.Quaternion().setFromEuler(new THREE.Euler(-toRad(deg[0]), toRad(deg[1]), -toRad(deg[2]), "ZYX"));
    }

    /** THREE.Quaternion → Minecraft Bedrock Euler angles (degrees). */
    public static quatToEuler(q: THREE.Quaternion): Vec3 {
        const toDeg = THREE.MathUtils.radToDeg;
        const euler = new THREE.Euler().setFromQuaternion(q, "ZYX");
        return [parseFloat((-toDeg(euler.x)).toFixed(4)), parseFloat(toDeg(euler.y).toFixed(4)), parseFloat((-toDeg(euler.z)).toFixed(4))];
    }

    /** Apply a quaternion rotation to a Vec3. */
    public static rotateVec3(q: THREE.Quaternion, v: Vec3): Vec3 {
        return new THREE.Vector3(...v).applyQuaternion(q).toArray();
    }

    /**
     * Compose a bone rotation (outer) and a cube rotation (inner) into a single
     * equivalent rotation + pivot. All coordinates in the same space (geo pixels).
     *
     * Transform chain: result = R_bone(P_bone, R_cube(P_cube, v))
     * Combined: R = R_bone·R_cube, pivot P = (I−R)⁻¹·T
     * where T = P_bone + R_bone·(P_cube−P_bone) − R·P_cube
     */
    public static composeRotations(bonePivot: Vec3, boneRot: Vec3, cubePivot: Vec3, cubeRot: Vec3): { pivot: Vec3; rotation: Vec3 } {
        const qBone = this.degToQuat(boneRot);
        const qCombined = qBone.clone().multiply(this.degToQuat(cubeRot));

        const RbPcMinusPb = this.rotateVec3(qBone, VecMath.sub(cubePivot, bonePivot));
        const RPc = this.rotateVec3(qCombined, cubePivot);
        const T = VecMath.sub(VecMath.add(bonePivot, RbPcMinusPb), RPc);

        // P = (I - R)^-1 · T
        const r = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(qCombined)).elements; // column-major
        const IminusR = new THREE.Matrix3().set(1 - r[0], -r[3], -r[6], -r[1], 1 - r[4], -r[7], -r[2], -r[5], 1 - r[8]);
        const pivot: Vec3 =
            Math.abs(IminusR.determinant()) > 1e-10 ? new THREE.Vector3(...T).applyMatrix3(IminusR.invert()).toArray() : bonePivot;

        return { pivot, rotation: this.quatToEuler(qCombined) };
    }

    //#endregion

    //#region Box UV

    /** Box UV layout; a mirrored box swaps its East/West rects and flips every face horizontally. */
    public static boxUVFaces(u0: number, v0: number, W: number, H: number, D: number, mirror: boolean): CubeEntry["faces"] {
        const faces = this.boxUVToFaces(u0, v0, W, H, D);
        if (mirror) {
            [faces.East, faces.West] = [faces.West, faces.East];
            this.flipFacesHorizontally(faces);
        }
        return faces;
    }

    public static flipFacesHorizontally(faces: CubeEntry["faces"]): void {
        for (const key of Object.keys(faces) as (keyof typeof faces)[]) {
            const faceUV = faces[key];
            if (faceUV) {
                faceUV[0] += faceUV[2];
                faceUV[2] = -faceUV[2];
            }
        }
    }

    public static perFaceUVToFaces(uvObj: Record<string, VanillaFaceUV>): CubeEntry["faces"] {
        const faces: CubeEntry["faces"] = {};
        for (const [key, label] of Object.entries(Data.VanillaFaces)) {
            const face = uvObj[key];
            if (!face) continue;
            const [u, v] = face.uv;
            const [w, h] = face.uv_size ?? [1, 1];
            const rotation = (((Math.round((face.uv_rotation ?? 0) / 90) * 90) % 360) + 360) % 360;
            faces[label] = (rotation ? [u, v, w, h, rotation] : [u, v, w, h]) as FaceUV;
        }
        return faces;
    }

    /** The inverse of `perFaceUVToFaces` */
    public static facesToPerFaceUV(faces: CubeEntry["faces"]): Partial<Record<Lowercase<Direction>, VanillaFaceUV>> {
        const uv: Partial<Record<Lowercase<Direction>, VanillaFaceUV>> = {};
        for (const [face, rect] of Object.entries(faces) as [Direction, FaceUV][]) {
            const [u, v, w, h, rotation] = rect;
            uv[face.toLowerCase() as Lowercase<Direction>] = {
                uv: [u, v],
                uv_size: [w, h],
                ...(rotation ? { uv_rotation: rotation } : {}),
            };
        }
        return uv;
    }

    /** A cube's per-face UV rects, from either its box UV or its per-face UV, flipped when the cube is mirrored */
    public static cubeFaces(cube: VanillaCube, mirror: boolean): CubeEntry["faces"] {
        const uv = cube.uv;
        const [sx, sy, sz] = cube.size;
        if (Array.isArray(uv)) return this.boxUVFaces(uv[0], uv[1], sx, sy, sz, mirror);

        const faces = uv && typeof uv === "object" ? this.perFaceUVToFaces(uv) : {};
        if (mirror) this.flipFacesHorizontally(faces);
        return faces;
    }

    /** Recovers `[u0, v0]` (and mirror) if the faces are exactly what `boxUVFaces` would produce for this size. */
    public static detectBoxUV(faces: CubeEntry["faces"], [W, H, D]: Vec3): { u0: number; v0: number; mirror: boolean } | null {
        const up = faces.Up;
        if (!up) return null;

        const mirror = up[2] < 0;
        const u0 = up[0] - D - (mirror ? W : 0);
        const v0 = up[1];

        const expected = this.boxUVFaces(u0, v0, W, H, D, mirror);
        const keys = Object.keys(expected) as (keyof CubeEntry["faces"])[];
        const matches =
            keys.length === Object.keys(faces).length &&
            keys.every((k) => {
                const a = expected[k];
                const b = faces[k];
                return !!a && !!b && a.every((n, i) => Math.abs((n ?? 0) - (b[i] ?? 0)) < 1e-3);
            });
        return matches ? { u0, v0, mirror } : null;
    }

    // Box UV layout for cube size [W, H, D] at UV offset [u0, v0]:
    //   Up:    (u0+D,       v0),     W×D
    //   Down:  (u0+D+W,     v0),     W×D
    //   East:  (u0,         v0+D),   D×H
    //   North: (u0+D,       v0+D),   W×H
    //   West:  (u0+D+W,     v0+D),   D×H
    //   South: (u0+D+W+D,   v0+D),   W×H
    private static boxUVToFaces(u0: number, v0: number, W: number, H: number, D: number): CubeEntry["faces"] {
        return {
            Up: [u0 + D, v0, W, D],
            Down: [u0 + D + W, v0, W, D],
            East: [u0, v0 + D, D, H],
            North: [u0 + D, v0 + D, W, H],
            West: [u0 + D + W, v0 + D, D, H],
            South: [u0 + D + W + D, v0 + D, W, H],
        };
    }

    //#endregion
}
