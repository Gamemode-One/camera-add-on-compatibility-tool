import fs from "fs";
import path from "path";
import Data from "../Data.ts";
import SkipLog from "../Helpers/SkipLog.ts";
import { type BlockEntry, type TerrainData } from "../Types.ts";
import Utils from "../Utils.ts";

type TextureField = string | Record<string, string>;

interface RPBlockDefinition {
    textures?: TextureField;
    carried_textures?: TextureField;
}

/** An override from injections/block.json; `false` removes the block */
type BlockOverride = Partial<BlockEntry> | false;

export default class BuildBlocksDefFromResourcePack {
    private static normalizeGeometry(id: string | undefined): string | undefined {
        return id?.replace(/^geometry\./, "");
    }

    private static resolveTerrainEntry(textureName: string, terrainData: TerrainData): string | null {
        const entry = terrainData[textureName];
        if (!entry) return null;

        const texPath = Utils.terrainTexturePath(entry);
        if (!texPath) return null;

        const prefix = "textures/blocks/";
        if (!texPath.startsWith(prefix)) return null;

        return `textures/blocks/${texPath.slice(prefix.length).replace(/\.(png|tga)$/i, "")}`;
    }

    private static resolveTexField(texField: TextureField, terrainData: TerrainData): Record<string, string> | null {
        const faces: Record<string, string> = {};

        if (typeof texField === "string") {
            const resolved = BuildBlocksDefFromResourcePack.resolveTerrainEntry(texField, terrainData);
            if (!resolved) return null;
            for (const dir of Utils.faceExpansion.all) faces[dir] = resolved;
        } else {
            for (const [key, texName] of Object.entries(texField)) {
                const resolved = BuildBlocksDefFromResourcePack.resolveTerrainEntry(texName, terrainData);
                if (!resolved) continue;
                for (const dir of Utils.faceExpansion[key] ?? [key]) faces[dir] = resolved;
            }
        }

        return Object.keys(faces).length > 0 ? faces : null;
    }

    /**
     * Normalizes the `textures` field in an override before merging:
     * - `"blocks/stone"` (string) → all six faces set to that path
     * - `{ side: "blocks/stone", up: "blocks/grass_top" }` → expanded Direction map
     */
    private static normalizeOverride(override: Record<string, unknown>): Record<string, unknown> {
        const { textures } = override;
        if (!textures) return override;

        const faces: Record<string, string> = {};
        if (typeof textures === "string") {
            for (const dir of Utils.faceExpansion.all) faces[dir] = textures;
        } else if (typeof textures === "object") {
            for (const [key, val] of Object.entries(textures as Record<string, string>)) {
                for (const dir of Utils.faceExpansion[key] ?? [key]) faces[dir] = val;
            }
        }

        return Object.keys(faces).length > 0 ? { ...override, textures: faces } : override;
    }

    private static inferTextureFromUnitFaces(textures: string | Record<string, string>): string | undefined {
        if (typeof textures === "string") return textures;
        for (const face of Utils.facePriority) {
            const tex = textures[face];
            if (typeof tex === "string" && tex.length > 0) return tex;
        }
        return Object.values(textures).find((tex) => typeof tex === "string" && tex.length > 0);
    }

    /**
     * Ensures a model entry is complete after merge so partial overrides can inherit
     * missing fields from the block's base definition.
     */
    private static completeModelEntry(base: BlockEntry | undefined, merged: BlockEntry, id: string): BlockEntry {
        if (merged.type !== "model") return merged;

        const model = merged as Partial<BlockEntry & { type: "model" }> & { type: "model" };

        if (!model.texture) {
            if (base?.type === "model") {
                model.texture = base.texture;
            } else if (base?.type === "unit") {
                const unitTexture = Utils.unitTexture(base);
                const inherited = unitTexture && BuildBlocksDefFromResourcePack.inferTextureFromUnitFaces(unitTexture);
                if (inherited) model.texture = inherited;
            }
        }

        if (!model.geometry) {
            if (base?.type === "model") {
                model.geometry = BuildBlocksDefFromResourcePack.normalizeGeometry(base.geometry);
            } else if (base?.type === "unit") {
                // Unit blocks are cubes by default; use a cube geometry when converting to model.
                model.geometry = "full_block";
            }
        } else {
            model.geometry = BuildBlocksDefFromResourcePack.normalizeGeometry(model.geometry);
        }

        if (!model.texture || !model.geometry) {
            const missing: string[] = [];
            if (!model.texture) missing.push("texture");
            if (!model.geometry) missing.push("geometry");
            console.warn(`  [blocks] Model override for "${id}" is missing ${missing.join(" and ")}`);
        }

        return model as BlockEntry;
    }

    /** Builds a unit block for each entry of blocks.json that resolves to a terrain texture */
    private static collectGeneratedBlocks(
        blocks: Record<string, unknown>,
        terrainData: TerrainData,
        skipLog: SkipLog
    ): { generated: Record<string, BlockEntry>; skipped: number } {
        const generated: Record<string, BlockEntry> = {};
        let skipped = 0;

        for (const [blockName, blockDef] of Object.entries(blocks)) {
            if (blockName === "format_version" || !blockDef) {
                skipped++;
                continue;
            }
            const { textures, carried_textures: carriedTextures } = blockDef as RPBlockDefinition;
            const texField = textures ?? carriedTextures;
            if (!texField) {
                skipLog.add(`minecraft:${blockName}`, "No textures or carried_textures field");
                skipped++;
                continue;
            }
            const texture = BuildBlocksDefFromResourcePack.resolveTexField(texField, terrainData);
            if (!texture) {
                skipLog.add(`minecraft:${blockName}`, "Could not resolve texture from terrain_texture.json");
                skipped++;
                continue;
            }
            generated[`minecraft:${blockName}`] = { type: "unit", textures: texture };
        }

        return { generated, skipped };
    }

    /** Builds the resource pack's blocks, then applies the block overrides from injections/block.json */
    public static buildBlocksFromResourcePack(rpDir: string, skipLog: SkipLog): Record<string, BlockEntry> {
        const blocksPath = path.join(rpDir, "blocks.json");
        const terrainPath = path.join(rpDir, "textures/terrain_texture.json");

        if (!fs.existsSync(blocksPath)) throw new Error(`Not found: ${blocksPath}`);
        if (!fs.existsSync(terrainPath)) throw new Error(`Not found: ${terrainPath}`);

        const blocks: Record<string, unknown> = JSON.parse(fs.readFileSync(blocksPath, "utf-8"));
        const terrainData = Utils.readJsonc<{ texture_data: TerrainData }>(terrainPath).texture_data;
        const { generated, skipped } = BuildBlocksDefFromResourcePack.collectGeneratedBlocks(blocks, terrainData, skipLog);

        const overridesPath = path.join(Data.blobBuilderDir, "injections/block.json");
        const rawOverrides: Record<string, unknown> = fs.existsSync(overridesPath)
            ? JSON.parse(fs.readFileSync(overridesPath, "utf-8"))
            : {};
        const normalized: Record<string, BlockOverride> = Object.fromEntries(
            Object.entries(rawOverrides).map(([key, value]) => [
                key,
                (value && typeof value === "object"
                    ? BuildBlocksDefFromResourcePack.normalizeOverride(value as Record<string, unknown>)
                    : value) as BlockOverride,
            ])
        );
        const { plain, variants } = Utils.splitOverrides(normalized);

        const output = Utils.applyPlainOverrides(generated, plain, (base, merged, key) => {
            if (merged.type === "unit" && !Utils.unitTexture(merged)) {
                console.warn(`  [blocks] Override for "${key}" is type "unit" but has no base or textures to inherit from, skipping`);
                return undefined;
            }
            return BuildBlocksDefFromResourcePack.completeModelEntry(base, merged, key);
        });
        const variantsAdded = Utils.applyVariantOverrides(output, variants, "block", (base, entry, label) =>
            BuildBlocksDefFromResourcePack.completeModelEntry(base, entry, label)
        );
        Utils.sortVariants(output);

        const variantNote = variantsAdded ? ` (+ ${variantsAdded} variant${variantsAdded !== 1 ? "s" : ""})` : "";
        const skippedNote = skipped > 0 ? ` (${skipped} skipped)` : "";
        console.log(`  Resource pack blocks: ${Object.keys(output).length}${variantNote}${skippedNote}`);
        return output;
    }
}
