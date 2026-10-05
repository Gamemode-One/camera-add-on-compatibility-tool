import Data from "../Data.ts";
import { type BlockDefinitions, type Direction, type FaceTextures } from "../SilverPack/Types.ts";
import { type VanillaBlockTextures, type VanillaResourceBlocksFile } from "./Types.ts";
import type VanillaPack from "./VanillaPack.ts";

/** Builds unit block definitions from a resource pack's blocks.json */
export default class ResourceBlockBuilder {
    /** The faces each blocks.json texture key covers; "all" and "side" expand to several */
    private readonly faceExpansion: Record<string, readonly Direction[]> = {
        all: Data.Faces,
        side: ["North", "South", "East", "West"],
        ...Data.VanillaFaceGroups,
    };

    private readonly pack: VanillaPack;

    public constructor(pack: VanillaPack) {
        this.pack = pack;
    }

    public build(): BlockDefinitions {
        return this.collectGeneratedBlocks(this.pack.readResourcePackBlocks());
    }

    /** Builds a unit block for each entry of blocks.json that resolves to a terrain texture */
    private collectGeneratedBlocks(blocks: VanillaResourceBlocksFile): BlockDefinitions {
        const generated: BlockDefinitions = {};
        let entryCount = 0;

        for (const [blockName, blockDef] of Object.entries(blocks)) {
            // Also skips `format_version`
            if (typeof blockDef !== "object" || blockDef === null) continue;
            entryCount++;

            const texField = blockDef.textures ?? blockDef.carried_textures;
            if (!texField) continue;

            const faces = this.resolveTexField(texField);
            if (faces) generated[`${Data.VanillaNamespace}${blockName}`] = { type: "unit", texture: faces };
        }

        const built = Object.keys(generated).length;
        console.log(`Blocks: ${built.toLocaleString()} built from ${entryCount.toLocaleString()} blocks.json entries`);
        const skipped = entryCount - built;
        if (skipped > 0) console.log(`  ${skipped.toLocaleString()} skipped (no block texture in terrain_texture.json)`);
        return generated;
    }

    private resolveTexField(texField: VanillaBlockTextures): FaceTextures | null {
        const resolved: Record<string, string> = {};
        const textures = typeof texField === "string" ? { all: texField } : texField;
        for (const [key, texName] of Object.entries(textures)) {
            const texturePath = this.resolveTerrainEntry(texName);
            if (texturePath) resolved[key] = texturePath;
        }

        const faces = this.expandFaces(resolved);
        return Object.keys(faces).length > 0 ? faces : null;
    }

    private resolveTerrainEntry(textureName: string): string | null {
        const texture = this.pack.resolveTerrainTexturePath(textureName);
        return texture?.startsWith(Data.VanillaBlockTexturesDir) ? texture : null;
    }

    /** Expands face groups such as `all` and `side` into the individual faces they cover; unknown keys are dropped */
    private expandFaces(textures: Record<string, string>): FaceTextures {
        const faces: FaceTextures = {};
        for (const [key, value] of Object.entries(textures)) {
            for (const face of this.faceExpansion[key] ?? []) faces[face] = value;
        }
        return faces;
    }
}
