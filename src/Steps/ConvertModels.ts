import fs from "fs";
import path from "path";
import * as THREE from "three";
import type { CubeEntry, FaceUV, GeoEntry, Vec3 } from "../Types.ts";

// ── rotation math (Three.js) ─────────────────────────────────────────────────

const euler = new THREE.Euler();
const quat = new THREE.Quaternion();
const quatA = new THREE.Quaternion();
const quatB = new THREE.Quaternion();
const mat3 = new THREE.Matrix3();
const mat4 = new THREE.Matrix4();
const vec = new THREE.Vector3();

/** Minecraft Bedrock Euler angles (degrees) → THREE.Quaternion.
 *  Bedrock rotates in ZYX order, but its X and Z angles have the opposite sign to a standard right-handed rotation. */

/** THREE.Quaternion → Minecraft Bedrock Euler angles (degrees). */

/** Apply a quaternion rotation to a Vec3. */

/**
 * Compose a bone rotation (outer) and a cube rotation (inner) into a single
 * equivalent rotation + pivot. All coordinates in the same space (geo pixels).
 *
 * Transform chain: result = R_bone(P_bone, R_cube(P_cube, v))
 * Combined: R = R_bone·R_cube, pivot P = (I−R)⁻¹·T
 * where T = P_bone + R_bone·(P_cube−P_bone) − R·P_cube
 */

// Box UV layout for cube size [W, H, D] at UV offset [u0, v0]:
//   Up:    (u0+D,       v0),     W×D
//   Down:  (u0+D+W,     v0),     W×D
//   East:  (u0,         v0+D),   D×H
//   North: (u0+D,       v0+D),   W×H
//   West:  (u0+D+W,     v0+D),   D×H
//   South: (u0+D+W+D,   v0+D),   W×H

/** Box UV layout; a mirrored box swaps its East/West rects and flips every face horizontally. */

// Minecraft's model format stores origin/pivot/rotation with the X axis flipped
// relative to how the model actually renders in-game — Blockbench compensates for
// this in its viewport, but the raw geo JSON does not. Mirror everything on X here
// so our output matches what Blockbench (and the game) actually display.

// Mirroring the X axis preserves rotation about X but reverses the handedness
// of rotations about Y and Z.

const faceMap: Record<string, keyof CubeEntry["faces"]> = {
    north: "North",
    south: "South",
    east: "East",
    west: "West",
    up: "Up",
    down: "Down",
};

interface BedrockFaceUV {
    uv: [number, number];
    uv_size?: [number, number];
    uv_rotation?: number;
}

interface BedrockCube {
    origin: Vec3;
    size: Vec3;
    rotation?: Vec3;
    pivot?: Vec3;
    mirror?: boolean;
    uv?: [number, number] | Record<string, BedrockFaceUV>;
}

interface BedrockBone {
    name?: string;
    parent?: string;
    pivot?: Vec3;
    rotation?: Vec3;
    mirror?: boolean;
    cubes?: BedrockCube[];
}

/** Hierarchy-walking state for one bone: its rotation and pivot, baked through its ancestors */
interface BoneFrame {
    boneIsRotated: boolean;
    accumulatedBoneRotation: Vec3;
    bakedBonePivot: Vec3;
    pivotDisplacement: Vec3;
}

// Get hierarchy chain from root to given bone

// Accumulate all ancestor rotations (from root to the given bone)

// Bake the pivot by transforming it through the parent hierarchy

// ── raw geometry collection (pre-inheritance) ──────────────────────────────────

/** A geometry as declared in a single file, before resolving its "id:parent" inheritance (if any). */
interface RawGeo {
    parent?: string;
    textureWidth?: number;
    textureHeight?: number;
    bones: BedrockBone[];
}

/** A `minecraft:geometry` entry in the current format */
interface NewFormatGeometry {
    description?: { identifier?: string; texture_width?: number; texture_height?: number };
    bones?: BedrockBone[];
}

/** A `geometry.*` entry in the legacy format */
interface LegacyFormatGeometry {
    bones?: BedrockBone[];
    texturewidth?: unknown;
    textureheight?: unknown;
}

// ── inheritance resolution ──────────────────────────────────────────────────────

interface ResolvedGeo {
    bones: BedrockBone[];
    textureWidth: number;
    textureHeight: number;
}

/** Merge parent bones with child bones, matching by name — child wins on conflicts, order is preserved. */

export default class ConvertModels {
    private static degToQuat(deg: Vec3, target: THREE.Quaternion = quat): THREE.Quaternion {
        const toRad = THREE.MathUtils.degToRad;
        euler.set(-toRad(deg[0]), toRad(deg[1]), -toRad(deg[2]), "ZYX");
        return target.setFromEuler(euler);
    }

    private static quatToEuler(q: THREE.Quaternion): Vec3 {
        const toDeg = THREE.MathUtils.radToDeg;
        euler.setFromQuaternion(q, "ZYX");
        return [parseFloat((-toDeg(euler.x)).toFixed(4)), parseFloat(toDeg(euler.y).toFixed(4)), parseFloat((-toDeg(euler.z)).toFixed(4))];
    }

    private static rotateVec3(q: THREE.Quaternion, v: Vec3): Vec3 {
        vec.set(v[0], v[1], v[2]).applyQuaternion(q);
        return [vec.x, vec.y, vec.z];
    }

    private static composeRotations(bonePivot: Vec3, boneRot: Vec3, cubePivot: Vec3, cubeRot: Vec3): { pivot: Vec3; rotation: Vec3 } {
        const qBone = ConvertModels.degToQuat(boneRot, quatA.clone());
        const qCube = ConvertModels.degToQuat(cubeRot, quatB.clone());
        const qCombined = qBone.clone().multiply(qCube);

        const pcMinusPb: Vec3 = [cubePivot[0] - bonePivot[0], cubePivot[1] - bonePivot[1], cubePivot[2] - bonePivot[2]];
        const RbPcMinusPb = ConvertModels.rotateVec3(qBone, pcMinusPb);
        const RPc = ConvertModels.rotateVec3(qCombined, cubePivot);
        const T: Vec3 = [
            bonePivot[0] + RbPcMinusPb[0] - RPc[0],
            bonePivot[1] + RbPcMinusPb[1] - RPc[1],
            bonePivot[2] + RbPcMinusPb[2] - RPc[2],
        ];

        // P = (I - R)^-1 · T
        mat4.makeRotationFromQuaternion(qCombined);
        mat3.setFromMatrix4(mat4);
        const r = mat3.elements; // column-major
        const IminusR = new THREE.Matrix3().set(1 - r[0], -r[3], -r[6], -r[1], 1 - r[4], -r[7], -r[2], -r[5], 1 - r[8]);
        const det = IminusR.determinant();
        let pivot: Vec3;
        if (Math.abs(det) > 1e-10) {
            IminusR.invert();
            vec.set(T[0], T[1], T[2]).applyMatrix3(IminusR);
            pivot = [vec.x, vec.y, vec.z];
        } else {
            pivot = bonePivot;
        }
        return { pivot, rotation: ConvertModels.quatToEuler(qCombined) };
    }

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

    private static flipFacesHorizontally(faces: CubeEntry["faces"]): void {
        for (const key of Object.keys(faces) as (keyof typeof faces)[]) {
            const faceUV = faces[key];
            if (faceUV) {
                faceUV[0] += faceUV[2];
                faceUV[2] = -faceUV[2];
            }
        }
    }

    public static boxUVFaces(u0: number, v0: number, W: number, H: number, D: number, mirror: boolean): CubeEntry["faces"] {
        const faces = ConvertModels.boxUVToFaces(u0, v0, W, H, D);
        if (mirror) {
            [faces.East, faces.West] = [faces.West, faces.East];
            ConvertModels.flipFacesHorizontally(faces);
        }
        return faces;
    }

    private static flipXVolume(v: [Vec3, Vec3]): [Vec3, Vec3] {
        return [
            [-v[1][0], v[0][1], v[0][2]],
            [-v[0][0], v[1][1], v[1][2]],
        ];
    }

    private static flipXPoint(v: Vec3): Vec3 {
        return [-v[0], v[1], v[2]];
    }

    private static flipXRotation(r: Vec3): Vec3 {
        return [r[0], -r[1], -r[2]];
    }

    private static perFaceUVToFaces(
        uvObj: Record<string, { uv: [number, number]; uv_size?: [number, number]; uv_rotation?: number }>
    ): CubeEntry["faces"] {
        const faces: CubeEntry["faces"] = {};
        for (const [key, label] of Object.entries(faceMap)) {
            const face = uvObj[key];
            if (!face) continue;
            const [u, v] = face.uv;
            const [w, h] = face.uv_size ?? [1, 1];
            const rotation = (((Math.round((face.uv_rotation ?? 0) / 90) * 90) % 360) + 360) % 360;
            faces[label] = (rotation ? [u, v, w, h, rotation] : [u, v, w, h]) as FaceUV;
        }
        return faces;
    }

    private static getHierarchyChain(bone: BedrockBone, boneMap: Map<string, BedrockBone>): BedrockBone[] {
        const chain: BedrockBone[] = [];
        const visited = new Set<string>();
        let current: BedrockBone | null | undefined = bone;

        while (current) {
            const boneName = current.name;
            if (boneName && visited.has(boneName)) {
                // Circular reference: treat as root
                break;
            }
            if (boneName) visited.add(boneName);
            chain.unshift(current);

            const parentName: string | undefined = current.parent;
            current = parentName ? boneMap.get(parentName) : null;
        }

        return chain;
    }

    private static getAccumulatedBoneRotation(bone: BedrockBone, boneMap: Map<string, BedrockBone>): Vec3 {
        const chain = ConvertModels.getHierarchyChain(bone, boneMap);
        const rotations: Vec3[] = [];

        for (const b of chain) {
            const rawRot: Vec3 = Array.isArray(b.rotation) ? b.rotation : [0, 0, 0];
            rotations.push(rawRot);
        }

        // Compose all rotations in hierarchy order (root to leaf)
        if (rotations.length === 0) return [0, 0, 0];
        if (rotations.length === 1) return rotations[0];

        const q = ConvertModels.degToQuat(rotations[0]).clone();
        for (let i = 1; i < rotations.length; i++) {
            q.multiply(ConvertModels.degToQuat(rotations[i]));
        }
        return ConvertModels.quatToEuler(q);
    }

    private static getBakedPivot(bone: BedrockBone, bonePivot: Vec3, boneMap: Map<string, BedrockBone>): Vec3 {
        const chain = ConvertModels.getHierarchyChain(bone, boneMap);
        let bakedPivot = bonePivot;

        // Transform pivot through each ancestor's rotation and pivot, nearest parent first
        for (let i = chain.length - 2; i >= 0; i--) {
            const ancestor = chain[i];
            const ancestorPivot: Vec3 = Array.isArray(ancestor.pivot) ? ancestor.pivot : [0, 0, 0];
            const ancestorRot: Vec3 = Array.isArray(ancestor.rotation) ? ancestor.rotation : [0, 0, 0];

            // Transform: result = ancestorPivot + rotation * (point - ancestorPivot)
            const relative: Vec3 = [bakedPivot[0] - ancestorPivot[0], bakedPivot[1] - ancestorPivot[1], bakedPivot[2] - ancestorPivot[2]];
            const q = ConvertModels.degToQuat(ancestorRot);
            const rotated = ConvertModels.rotateVec3(q, relative);
            bakedPivot = [ancestorPivot[0] + rotated[0], ancestorPivot[1] + rotated[1], ancestorPivot[2] + rotated[2]];
        }

        return bakedPivot;
    }

    private static getBoneFrame(bone: BedrockBone, boneMap: Map<string, BedrockBone>): BoneFrame {
        const accumulatedBoneRotation = ConvertModels.getAccumulatedBoneRotation(bone, boneMap);
        const boneIsRotated = accumulatedBoneRotation[0] !== 0 || accumulatedBoneRotation[1] !== 0 || accumulatedBoneRotation[2] !== 0;
        const bonePivot: Vec3 = Array.isArray(bone.pivot) ? bone.pivot : [0, 0, 0];
        const bakedBonePivot = ConvertModels.getBakedPivot(bone, bonePivot, boneMap);

        // Offset to apply to cube origins when the hierarchy displaces the bone pivot.
        // This can be non-zero even when accumulated rotations cancel (e.g. [0,90,0] + [0,-90,0])
        // because intermediate rotations still move the pivot through space.
        const pivotDisplacement: Vec3 = [
            bakedBonePivot[0] - bonePivot[0],
            bakedBonePivot[1] - bonePivot[1],
            bakedBonePivot[2] - bonePivot[2],
        ];

        return { boneIsRotated, accumulatedBoneRotation, bakedBonePivot, pivotDisplacement };
    }

    private static cubeToEntry(cube: BedrockCube, bone: BedrockBone, frame: BoneFrame): CubeEntry {
        const { boneIsRotated, accumulatedBoneRotation, bakedBonePivot, pivotDisplacement } = frame;
        const origin: Vec3 = cube.origin;
        const size: Vec3 = cube.size;
        const [sx, sy, sz] = size;

        const cubeRotation: Vec3 = Array.isArray(cube.rotation) ? cube.rotation : [0, 0, 0];
        const cubeIsRotated = cubeRotation[0] !== 0 || cubeRotation[1] !== 0 || cubeRotation[2] !== 0;

        // When the bone hierarchy displaces the pivot, cube origins must be offset
        // to maintain correct positioning. If the cube has its own rotation, the
        // offset must be transformed into the cube's local (unrotated) frame.
        let offset: Vec3 = pivotDisplacement;
        if (boneIsRotated && cubeIsRotated) {
            const qcInv = ConvertModels.degToQuat(cubeRotation).clone().invert();
            offset = ConvertModels.rotateVec3(qcInv, pivotDisplacement);
        }

        const volume: CubeEntry["volume"] = [
            [(origin[0] + offset[0]) / 16, (origin[1] + offset[1]) / 16, (origin[2] + offset[2]) / 16],
            [(origin[0] + sx + offset[0]) / 16, (origin[1] + sy + offset[1]) / 16, (origin[2] + sz + offset[2]) / 16],
        ];

        const mirror = !!(cube.mirror ?? bone.mirror);
        let faces: CubeEntry["faces"];
        if (Array.isArray(cube.uv)) {
            faces = ConvertModels.boxUVFaces(cube.uv[0], cube.uv[1], sx, sy, sz, mirror);
        } else {
            faces = cube.uv && typeof cube.uv === "object" ? ConvertModels.perFaceUVToFaces(cube.uv) : {};
            if (mirror) ConvertModels.flipFacesHorizontally(faces);
        }

        const entry: CubeEntry = { volume, faces };
        if (boneIsRotated && cubeIsRotated) {
            const cubePivot: Vec3 = Array.isArray(cube.pivot) ? cube.pivot : origin;
            const { pivot, rotation } = ConvertModels.composeRotations(bakedBonePivot, accumulatedBoneRotation, cubePivot, cubeRotation);
            entry.pivot = [pivot[0] / 16, pivot[1] / 16, pivot[2] / 16];
            entry.rotation = rotation;
        } else if (boneIsRotated) {
            entry.pivot = [bakedBonePivot[0] / 16, bakedBonePivot[1] / 16, bakedBonePivot[2] / 16];
            entry.rotation = accumulatedBoneRotation;
        } else if (cubeIsRotated) {
            const cubePivot: Vec3 = Array.isArray(cube.pivot) ? cube.pivot : origin;
            entry.pivot = [cubePivot[0] / 16, cubePivot[1] / 16, cubePivot[2] / 16];
            entry.rotation = cubeRotation;
        }

        entry.volume = ConvertModels.flipXVolume(entry.volume);
        if (entry.pivot) entry.pivot = ConvertModels.flipXPoint(entry.pivot);
        if (entry.rotation) entry.rotation = ConvertModels.flipXRotation(entry.rotation);

        return entry;
    }

    private static extractCubes(bones: BedrockBone[]): CubeEntry[] {
        // Build a map of bone name → bone for hierarchy traversal
        const boneMap = new Map<string, BedrockBone>();
        for (const bone of bones) {
            if (bone?.name) boneMap.set(bone.name, bone);
        }

        const entries: CubeEntry[] = [];
        for (const bone of bones) {
            if (!Array.isArray(bone.cubes)) continue;

            const frame = ConvertModels.getBoneFrame(bone, boneMap);
            for (const cube of bone.cubes) {
                entries.push(ConvertModels.cubeToEntry(cube, bone, frame));
            }
        }
        return entries;
    }

    private static stripNamespace(id: string): string {
        return id.replace(/^minecraft:/, "");
    }

    private static parseGeoFile(filePath: string, raw: Record<string, RawGeo>): void {
        const data: Record<string, unknown> = JSON.parse(fs.readFileSync(filePath, "utf-8"));

        if (Array.isArray(data["minecraft:geometry"])) {
            for (const geo of data["minecraft:geometry"] as NewFormatGeometry[]) {
                const id = geo?.description?.identifier;
                if (!id || !Array.isArray(geo.bones)) continue;
                raw[ConvertModels.stripNamespace(id)] = {
                    textureWidth: geo.description?.texture_width,
                    textureHeight: geo.description?.texture_height,
                    bones: geo.bones,
                };
            }
            return;
        }

        // Old-format files can declare multiple top-level geometries, each its own key.
        // A key can also be "childId:parentId" — the child inherits the parent's bones,
        // overriding/extending them by bone name, and may itself define no bones at all.
        for (const [key, value] of Object.entries(data) as [string, LegacyFormatGeometry][]) {
            if (!key.startsWith("geometry.") || typeof value !== "object" || value === null) continue;
            const [id, parent] = key.split(":");
            const bones = Array.isArray(value.bones) ? value.bones : [];
            if (bones.length === 0 && !parent) continue;
            raw[ConvertModels.stripNamespace(id)] = {
                parent: parent ? ConvertModels.stripNamespace(parent) : undefined,
                textureWidth: typeof value.texturewidth === "number" ? value.texturewidth : undefined,
                textureHeight: typeof value.textureheight === "number" ? value.textureheight : undefined,
                bones,
            };
        }
    }

    private static mergeBones(parentBones: BedrockBone[], childBones: BedrockBone[]): BedrockBone[] {
        const byName = new Map<string, BedrockBone>();
        for (const bone of parentBones) if (bone?.name) byName.set(bone.name, bone);
        for (const bone of childBones) if (bone?.name) byName.set(bone.name, bone);
        return [...byName.values()];
    }

    private static resolveGeo(
        id: string,
        raw: Record<string, RawGeo>,
        cache: Map<string, ResolvedGeo>,
        stack: Set<string>
    ): ResolvedGeo | undefined {
        if (cache.has(id)) return cache.get(id);

        const entry = raw[id];
        if (!entry) return undefined;

        if (stack.has(id)) {
            console.warn(`  [models] Circular geometry inheritance at "${id}", ignoring parent`);
            return { bones: entry.bones, textureWidth: entry.textureWidth ?? 64, textureHeight: entry.textureHeight ?? 64 };
        }
        stack.add(id);

        let parent: ResolvedGeo | undefined;
        if (entry.parent) {
            parent = ConvertModels.resolveGeo(entry.parent, raw, cache, stack);
            if (!parent) console.warn(`  [models] "${id}" inherits from missing geometry "${entry.parent}"`);
        }
        stack.delete(id);

        const resolved: ResolvedGeo = {
            bones: parent ? ConvertModels.mergeBones(parent.bones, entry.bones) : entry.bones,
            textureWidth: entry.textureWidth ?? parent?.textureWidth ?? 64,
            textureHeight: entry.textureHeight ?? parent?.textureHeight ?? 64,
        };
        cache.set(id, resolved);
        return resolved;
    }

    private static scanGeoFiles(dir: string): string[] {
        const files: string[] = [];
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) files.push(...ConvertModels.scanGeoFiles(full));
            else if (entry.name.endsWith(".json")) files.push(full);
        }
        return files;
    }

    public static generateModels(modelsDirs: string[], allowedModels?: Set<string>): Record<string, GeoEntry> {
        const geoFiles = modelsDirs.filter((d) => fs.existsSync(d)).flatMap((d) => ConvertModels.scanGeoFiles(d));
        return ConvertModels.generateModelsFromFiles(geoFiles, allowedModels);
    }

    public static generateModelsFromFiles(geoFiles: string[], allowedModels?: Set<string>): Record<string, GeoEntry> {
        const raw: Record<string, RawGeo> = {};
        for (const file of geoFiles) ConvertModels.parseGeoFile(file, raw);

        const cache = new Map<string, ResolvedGeo>();
        const all: Record<string, GeoEntry> = {};
        for (const id of Object.keys(raw)) {
            const resolved = ConvertModels.resolveGeo(id, raw, cache, new Set());
            if (!resolved) continue;
            all[id] = {
                textureWidth: resolved.textureWidth,
                textureHeight: resolved.textureHeight,
                cubes: ConvertModels.extractCubes(resolved.bones),
            };
        }

        const output = allowedModels ? Object.fromEntries(Object.entries(all).filter(([id]) => allowedModels.has(id))) : all;

        const totalCubes = Object.values(output).reduce((s, g) => s + g.cubes.length, 0);
        const filterNote = allowedModels ? ` (filtered from ${Object.keys(all).length})` : "";
        console.log(`  [models] ${Object.keys(output).length} geometries${filterNote}, ${totalCubes} cubes`);
        return output;
    }
}
