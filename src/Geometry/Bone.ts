import { type Vec3 } from "../SilverPack/Types.ts";
import { type VanillaBone } from "../Vanilla/Types.ts";
import Cube from "./Cube.ts";
import GeometryUtils from "./GeometryUtils.ts";
import VecMath from "./VecMath.ts";

/** Hierarchy-walking state for one bone: its rotation and pivot, baked through its ancestors */
interface BoneFrame {
    isRotated: boolean;
    accumulatedRotation: Vec3;
    bakedPivot: Vec3;
    pivotDisplacement: Vec3;
}

/** A geometry bone, linked to its parent so its rotation and pivot can be baked through the hierarchy */
export default class Bone {
    public readonly name: string | undefined;
    public readonly mirror: boolean | undefined;
    public readonly cubes: Cube[];
    private readonly data: VanillaBone;
    private parent: Bone | undefined;
    private frameCache: BoneFrame | undefined;

    private constructor(data: VanillaBone) {
        this.data = data;
        this.name = data.name;
        this.mirror = data.mirror;
        this.cubes = Array.isArray(data.cubes) ? data.cubes.map((cube) => new Cube(cube, this)) : [];
    }

    /** Wraps each bone and links it to its parent by name */
    public static buildHierarchy(bones: VanillaBone[]): Bone[] {
        const wrapped = bones.map((data) => new Bone(data));

        const byName = new Map<string, Bone>();
        for (const bone of wrapped) if (bone.name) byName.set(bone.name, bone);
        for (const bone of wrapped) bone.parent = bone.data.parent ? byName.get(bone.data.parent) : undefined;

        return wrapped;
    }

    public get pivot(): Vec3 {
        return Array.isArray(this.data.pivot) ? this.data.pivot : [0, 0, 0];
    }

    public get rotation(): Vec3 {
        return Array.isArray(this.data.rotation) ? this.data.rotation : [0, 0, 0];
    }

    public get isRotated(): boolean {
        return this.frame.isRotated;
    }

    public get accumulatedRotation(): Vec3 {
        return this.frame.accumulatedRotation;
    }

    public get bakedPivot(): Vec3 {
        return this.frame.bakedPivot;
    }

    public get pivotDisplacement(): Vec3 {
        return this.frame.pivotDisplacement;
    }

    private get frame(): BoneFrame {
        this.frameCache ??= this.computeFrame();
        return this.frameCache;
    }

    // Hierarchy chain from root to this bone
    private chain(): Bone[] {
        const chain: Bone[] = [this];
        const visited = new Set<string>(this.name ? [this.name] : []);
        let current = this.parent;

        while (current) {
            const boneName = current.name;
            if (boneName && visited.has(boneName)) {
                // Circular reference: treat as root
                break;
            }
            if (boneName) visited.add(boneName);
            chain.unshift(current);
            current = current.parent;
        }

        return chain;
    }

    private computeFrame(): BoneFrame {
        const chain = this.chain();
        const accumulatedRotation = this.computeAccumulatedRotation(chain);
        const isRotated = !VecMath.isZero(accumulatedRotation);
        const bakedPivot = this.computeBakedPivot(chain);

        // Offset to apply to cube origins when the hierarchy displaces the bone pivot.
        // This can be non-zero even when accumulated rotations cancel (e.g. [0,90,0] + [0,-90,0])
        // because intermediate rotations still move the pivot through space.
        const pivotDisplacement = VecMath.sub(bakedPivot, this.pivot);

        return { isRotated, accumulatedRotation, bakedPivot, pivotDisplacement };
    }

    // Accumulate all ancestor rotations (from root to this bone); the chain always holds at least this bone
    private computeAccumulatedRotation(chain: Bone[]): Vec3 {
        const rotations = chain.map((bone) => bone.rotation);

        // Compose all rotations in hierarchy order (root to leaf)
        if (rotations.length === 1) return rotations[0];

        const q = GeometryUtils.degToQuat(rotations[0]);
        for (let i = 1; i < rotations.length; i++) q.multiply(GeometryUtils.degToQuat(rotations[i]));
        return GeometryUtils.quatToEuler(q);
    }

    // Bake the pivot by transforming it through the parent hierarchy
    private computeBakedPivot(chain: Bone[]): Vec3 {
        let bakedPivot = this.pivot;

        // Transform pivot through each ancestor's rotation and pivot, nearest parent first
        for (let i = chain.length - 2; i >= 0; i--) {
            const ancestorPivot = chain[i].pivot;

            // Transform: result = ancestorPivot + rotation * (point - ancestorPivot)
            const rotated = GeometryUtils.rotateVec3(GeometryUtils.degToQuat(chain[i].rotation), VecMath.sub(bakedPivot, ancestorPivot));
            bakedPivot = VecMath.add(ancestorPivot, rotated);
        }

        return bakedPivot;
    }
}
