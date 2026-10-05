import Data from "../Data.ts";
import { type BlockDefinitions, type BlockEntry, type Direction, type FaceTextures } from "../SilverPack/Types.ts";
import { type VanillaBehaviorBlockFile, type VanillaMaterialInstances } from "./Types.ts";
import type VanillaPack from "./VanillaPack.ts";

/** Builds block definitions from a behavior pack's block files */
export default class BehaviorBlockBuilder {
    /** Material instance keys, in the order their faces are written; `*` covers every face */
    private readonly faceMapping: Record<string, readonly Direction[]> = {
        "*": Data.Faces,
        ...Data.VanillaFaceGroups,
    };

    private readonly faceOrder = Object.keys(Data.VanillaFaces);

    private readonly pack: VanillaPack;

    public constructor(pack: VanillaPack) {
        this.pack = pack;
    }

    public build(): BlockDefinitions {
        const files = this.pack.readBehaviorPackBlocks();
        const blocks: BlockDefinitions = {};
        let added = 0;
        for (const file of files) if (this.addBlock(file, blocks)) added++;

        const built = Object.keys(blocks).length;
        console.log(`Blocks: ${built.toLocaleString()} built from ${files.length.toLocaleString()} behavior pack block files`);
        const skipped = files.length - added;
        if (skipped > 0) console.log(`  ${skipped.toLocaleString()} skipped (no identifier, geometry or texture)`);
        const duplicates = added - built;
        if (duplicates > 0) console.log(`  ${duplicates.toLocaleString()} duplicate identifiers (the last file wins)`);
        return blocks;
    }

    /** Adds the block a file defines; false when it has no identifier, geometry or texture */
    private addBlock(blockDef: VanillaBehaviorBlockFile, blocks: BlockDefinitions): boolean {
        const identifier = blockDef["minecraft:block"]?.description?.identifier;
        const components = blockDef["minecraft:block"]?.components;
        const rawGeometry = components?.["minecraft:geometry"];
        const materials = components?.["minecraft:material_instances"];
        const geometryId = typeof rawGeometry === "string" ? rawGeometry : rawGeometry?.identifier;
        if (!identifier || !geometryId || !materials) return false;

        const entry =
            geometryId === Data.VanillaFullBlockGeometry ? this.buildUnitBlock(materials) : this.buildModelBlock(geometryId, materials);
        if (!entry) return false;
        blocks[identifier] = entry;
        return true;
    }

    private buildUnitBlock(materials: VanillaMaterialInstances): BlockEntry | null {
        const faceTextures = this.extractPerFaceTextures(materials);
        return faceTextures ? { type: "unit", texture: this.resolvePerFaceTextures(faceTextures) } : null;
    }

    private buildModelBlock(geometry: string, materials: VanillaMaterialInstances): BlockEntry | null {
        const texture = this.extractTexture(materials);
        return texture ? { type: "model", geometry, texture: this.resolveTexture(texture) } : null;
    }

    private extractPerFaceTextures(instances: VanillaMaterialInstances): FaceTextures | null {
        if (Array.isArray(instances)) return null;

        const result: FaceTextures = {};
        for (const [key, directions] of Object.entries(this.faceMapping)) {
            const texture = instances[key]?.texture;
            if (texture) for (const dir of directions) result[dir] = texture;
        }
        return Object.keys(result).length > 0 ? result : null;
    }

    /** The texture of a block that is not a unit: the wildcard's, else the first face's, else any */
    private extractTexture(instances: VanillaMaterialInstances): string | undefined {
        if (Array.isArray(instances)) return instances[0]?.texture;

        const candidates = [instances["*"], ...this.faceOrder.map((face) => instances[face]), ...Object.values(instances)];
        return candidates.find((instance) => instance?.texture)?.texture;
    }

    private resolveTexture(textureName: string): string {
        return this.pack.resolveTerrainTexturePath(textureName) ?? `textures/${textureName}`;
    }

    private resolvePerFaceTextures(faceTextures: FaceTextures): FaceTextures {
        return Object.fromEntries(Object.entries(faceTextures).map(([face, name]) => [face, this.resolveTexture(name)]));
    }
}
