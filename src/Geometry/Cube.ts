import Data from "../Data.ts";
import { type CubeEntry, type Vec3 } from "../SilverPack/Types.ts";
import { type VanillaCube } from "../Vanilla/Types.ts";
import type Bone from "./Bone.ts";
import GeometryUtils from "./GeometryUtils.ts";
import VecMath from "./VecMath.ts";

/** A cube of a geometry bone, converted to a flat silverpack cube with the bone hierarchy baked in */
export default class Cube {
    private readonly data: VanillaCube;
    private readonly bone: Bone;

    public constructor(data: VanillaCube, bone: Bone) {
        this.data = data;
        this.bone = bone;
    }

    public get rotation(): Vec3 {
        return Array.isArray(this.data.rotation) ? this.data.rotation : [0, 0, 0];
    }

    public get isRotated(): boolean {
        return !VecMath.isZero(this.rotation);
    }

    /** The cube's own pivot, or its origin when it has none */
    public get pivot(): Vec3 {
        return Array.isArray(this.data.pivot) ? this.data.pivot : this.data.origin;
    }

    public get mirror(): boolean {
        return !!(this.data.mirror ?? this.bone.mirror);
    }

    public toEntry(): CubeEntry {
        const entry: CubeEntry = { volume: this.volume(), faces: this.faces() };
        this.applyRotation(entry);

        entry.volume = this.flipXVolume(entry.volume);
        if (entry.pivot) entry.pivot = this.flipXPoint(entry.pivot);
        if (entry.rotation) entry.rotation = this.flipXRotation(entry.rotation);

        return entry;
    }

    // When the bone hierarchy displaces the pivot, cube origins must be offset
    // to maintain correct positioning. If the cube has its own rotation, the
    // offset must be transformed into the cube's local (unrotated) frame.

    private offset(): Vec3 {
        if (!(this.bone.isRotated && this.isRotated)) return this.bone.pivotDisplacement;
        const qcInv = GeometryUtils.degToQuat(this.rotation).invert();
        return GeometryUtils.rotateVec3(qcInv, this.bone.pivotDisplacement);
    }

    private volume(): CubeEntry["volume"] {
        const origin = this.data.origin;
        const offset = this.offset();
        return [this.toBlocks(VecMath.add(origin, offset)), this.toBlocks(VecMath.add(VecMath.add(origin, this.data.size), offset))];
    }

    /** Geometry pixels to blocks */
    private toBlocks(v: Vec3): Vec3 {
        return VecMath.scale(v, 1 / Data.PixelsPerBlock);
    }

    private faces(): CubeEntry["faces"] {
        const uv = this.data.uv;
        const [sx, sy, sz] = this.data.size;

        if (Array.isArray(uv)) return GeometryUtils.boxUVFaces(uv[0], uv[1], sx, sy, sz, this.mirror);

        const faces = uv && typeof uv === "object" ? GeometryUtils.perFaceUVToFaces(uv) : {};
        if (this.mirror) GeometryUtils.flipFacesHorizontally(faces);
        return faces;
    }

    private applyRotation(entry: CubeEntry): void {
        const bone = this.bone;

        let baked: { pivot: Vec3; rotation: Vec3 } | undefined;
        if (bone.isRotated && this.isRotated) {
            baked = GeometryUtils.composeRotations(bone.bakedPivot, bone.accumulatedRotation, this.pivot, this.rotation);
        } else if (bone.isRotated) {
            baked = { pivot: bone.bakedPivot, rotation: bone.accumulatedRotation };
        } else if (this.isRotated) {
            baked = { pivot: this.pivot, rotation: this.rotation };
        }

        if (!baked) return;
        entry.pivot = this.toBlocks(baked.pivot);
        entry.rotation = baked.rotation;
    }

    // Minecraft's model format stores origin/pivot/rotation with the X axis flipped
    // relative to how the model actually renders in-game — Blockbench compensates for
    // this in its viewport, but the raw geo JSON does not. Mirror everything on X here
    // so our output matches what Blockbench (and the game) actually display.

    // Mirroring the X axis preserves rotation about X but reverses the handedness
    // of rotations about Y and Z.

    private flipXVolume(v: [Vec3, Vec3]): [Vec3, Vec3] {
        return [
            [-v[1][0], v[0][1], v[0][2]],
            [-v[0][0], v[1][1], v[1][2]],
        ];
    }

    private flipXPoint(v: Vec3): Vec3 {
        return [-v[0], v[1], v[2]];
    }

    private flipXRotation(r: Vec3): Vec3 {
        return [r[0], -r[1], -r[2]];
    }
}
