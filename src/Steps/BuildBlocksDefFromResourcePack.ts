import fs from "fs";
import path from "path";
import Data from "../Data.ts";
import Utils from "../Utils.ts";
import { type BlockEntry, type PropertyValue, type TerrainData } from "../Types.ts";

const facePriority = ["Up", "North", "South", "East", "West", "Down"] as const;
interface SkippedItem {
    id: string;
    reason: string;
}
type TextureField = string | Record<string, string>;
interface RPBlockDefinition {
    textures?: TextureField;
    carried_textures?: TextureField;
}
/** An override from injections/block.json; `false` removes the block */
type BlockOverride = Partial<BlockEntry> | false;

// Maps RP face keys → Direction names (capitalized). "all" and "side" expand to multiple faces.
const faceExpansion: Record<string, string[]> = {
    all: ["Up", "Down", "North", "South", "East", "West"],
    side: ["North", "South", "East", "West"],
    up: ["Up"],
    down: ["Down"],
    north: ["North"],
    south: ["South"],
    east: ["East"],
    west: ["West"],
};

/**
 * Normalizes the `textures` field in an override before merging:
 * - `"blocks/stone"` (string) → all six faces set to that path
 * - `{ side: "blocks/stone", up: "blocks/grass_top" }` → expanded Direction map
 */

/** Parses an override key like "minecraft:wooden_door[upper_block_bit=1,condition=3]" into its base id and match criteria. */

/**
 * Ensures a model entry is complete after merge so partial overrides can inherit
 * missing fields from the block's base definition.
 */

/** A block override that matches one property state, e.g. `minecraft:wooden_door[upper_block_bit=1]` */
interface VariantOverride {
    baseId: string;
    match: Record<string, PropertyValue>;
    override: BlockOverride;
}

/** Builds a unit block for each entry of blocks.json that resolves to a terrain texture */

/** Splits block.json overrides into plain ones (keyed by block id) and variant ones (keyed by property state) */

/** Adds each variant to its base block's `variants`; returns how many were added */

export default class BuildBlocksDefFromResourcePack {
    private static skippedBlocks: SkippedItem[] = [];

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
            for (const dir of faceExpansion.all) faces[dir] = resolved;
        } else {
            for (const [key, texName] of Object.entries(texField)) {
                const resolved = BuildBlocksDefFromResourcePack.resolveTerrainEntry(texName, terrainData);
                if (!resolved) continue;
                for (const dir of faceExpansion[key] ?? [key]) faces[dir] = resolved;
            }
        }

        return Object.keys(faces).length > 0 ? faces : null;
    }

    private static normalizeOverride(override: Record<string, unknown>): Record<string, unknown> {
        const { textures } = override;
        if (!textures) return override;

        const faces: Record<string, string> = {};
        if (typeof textures === "string") {
            for (const dir of faceExpansion.all) faces[dir] = textures;
        } else if (typeof textures === "object") {
            for (const [key, val] of Object.entries(textures as Record<string, string>)) {
                for (const dir of faceExpansion[key] ?? [key]) faces[dir] = val;
            }
        }

        return Object.keys(faces).length > 0 ? { ...override, textures: faces } : override;
    }

    private static parsePropertyValue(raw: string): PropertyValue {
        if (raw === "true") return true;
        if (raw === "false") return false;
        const n = Number(raw);
        return raw.trim() !== "" && !Number.isNaN(n) ? n : raw;
    }

    private static parseVariantKey(key: string): { baseId: string; match: Record<string, PropertyValue> } | null {
        const match = key.match(/^([^[]+)\[([^\]]*)\]$/);
        if (!match) return null;

        const [, baseId, propsStr] = match;
        const properties: Record<string, PropertyValue> = {};
        for (const pair of propsStr.split(",")) {
            const [name, rawValue] = pair.split("=").map((s) => s.trim());
            if (!name || rawValue === undefined) continue;
            properties[name] = BuildBlocksDefFromResourcePack.parsePropertyValue(rawValue);
        }
        return { baseId, match: properties };
    }

    private static inferTextureFromUnitFaces(textures: string | Record<string, string>): string | undefined {
        if (typeof textures === "string") return textures;
        for (const face of facePriority) {
            const tex = textures[face];
            if (typeof tex === "string" && tex.length > 0) return tex;
        }
        return Object.values(textures).find((tex) => typeof tex === "string" && tex.length > 0);
    }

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

    private static collectGeneratedBlocks(
        blocks: Record<string, unknown>,
        terrainData: TerrainData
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
                BuildBlocksDefFromResourcePack.skippedBlocks.push({
                    id: `minecraft:${blockName}`,
                    reason: "No textures or carried_textures field",
                });
                skipped++;
                continue;
            }
            const texture = BuildBlocksDefFromResourcePack.resolveTexField(texField, terrainData);
            if (!texture) {
                BuildBlocksDefFromResourcePack.skippedBlocks.push({
                    id: `minecraft:${blockName}`,
                    reason: "Could not resolve texture from terrain_texture.json",
                });
                skipped++;
                continue;
            }
            generated[`minecraft:${blockName}`] = { type: "unit", textures: texture };
        }

        return { generated, skipped };
    }

    private static collectOverrides(rawOverrides: Record<string, unknown>): {
        plainOverrides: Record<string, BlockOverride>;
        variantOverrides: VariantOverride[];
    } {
        const plainOverrides: Record<string, BlockOverride> = {};
        const variantOverrides: VariantOverride[] = [];
        for (const [key, value] of Object.entries(rawOverrides)) {
            const normalized = (
                value && typeof value === "object"
                    ? BuildBlocksDefFromResourcePack.normalizeOverride(value as Record<string, unknown>)
                    : value
            ) as BlockOverride;
            const parsed = BuildBlocksDefFromResourcePack.parseVariantKey(key);
            if (parsed) variantOverrides.push({ ...parsed, override: normalized });
            else plainOverrides[key] = normalized;
        }
        return { plainOverrides, variantOverrides };
    }

    private static applyPlainOverrides(
        generated: Record<string, BlockEntry>,
        plainOverrides: Record<string, BlockOverride>,
        output: Record<string, BlockEntry>
    ): void {
        for (const key of new Set([...Object.keys(generated), ...Object.keys(plainOverrides)])) {
            const merged = Utils.mergeEntry(generated[key], plainOverrides[key]);
            if (merged === undefined) continue;
            if (merged.type === "unit" && !Utils.unitTexture(merged)) {
                console.warn(`  [blocks] Override for "${key}" is type "unit" but has no base or textures to inherit from, skipping`);
                continue;
            }
            output[key] = BuildBlocksDefFromResourcePack.completeModelEntry(generated[key], merged, key);
        }
    }

    private static applyVariantOverrides(output: Record<string, BlockEntry>, variantOverrides: VariantOverride[]): number {
        let variantsAdded = 0;
        for (const { baseId, match, override } of variantOverrides) {
            if (!output[baseId]) {
                console.warn(`  [blocks] Variant override for unknown block "${baseId}", skipping`);
                continue;
            }
            const entry = Utils.mergeEntry(output[baseId], override);
            if (!entry) continue;
            const completedEntry = BuildBlocksDefFromResourcePack.completeModelEntry(output[baseId], entry, `${baseId}[variant]`);
            delete completedEntry.variants; // a variant's own entry shouldn't carry the base's full variant list
            const variant = { match, entry: completedEntry };
            (output[baseId].variants ??= []).push(variant);
            variantsAdded++;
        }
        return variantsAdded;
    }

    public static buildBlocksFromResourcePack(rpDir: string): Record<string, BlockEntry> {
        BuildBlocksDefFromResourcePack.skippedBlocks = [];
        const blocksPath = path.join(rpDir, "blocks.json");
        const terrainPath = path.join(rpDir, "textures/terrain_texture.json");

        if (!fs.existsSync(blocksPath)) throw new Error(`Not found: ${blocksPath}`);
        if (!fs.existsSync(terrainPath)) throw new Error(`Not found: ${terrainPath}`);

        const blocks: Record<string, unknown> = JSON.parse(fs.readFileSync(blocksPath, "utf-8"));
        const terrainData = Utils.readJsonc<{ texture_data: TerrainData }>(terrainPath).texture_data;
        const { generated, skipped } = BuildBlocksDefFromResourcePack.collectGeneratedBlocks(blocks, terrainData);

        const overridesPath = path.join(Data.blobBuilderDir, "injections/block.json");
        const rawOverrides: Record<string, unknown> = fs.existsSync(overridesPath)
            ? JSON.parse(fs.readFileSync(overridesPath, "utf-8"))
            : {};
        const { plainOverrides, variantOverrides } = BuildBlocksDefFromResourcePack.collectOverrides(rawOverrides);

        const output: Record<string, BlockEntry> = {};
        BuildBlocksDefFromResourcePack.applyPlainOverrides(generated, plainOverrides, output);
        const variantsAdded = BuildBlocksDefFromResourcePack.applyVariantOverrides(output, variantOverrides);

        // Most-specific (most matched properties) first, so the runtime picks the tightest match.
        for (const entry of Object.values(output)) {
            entry.variants?.sort((a, b) => Object.keys(b.match).length - Object.keys(a.match).length);
        }

        const variantNote = variantsAdded ? ` (+ ${variantsAdded} variant${variantsAdded !== 1 ? "s" : ""})` : "";
        const skippedNote = skipped > 0 ? ` (${skipped} skipped)` : "";
        console.log(`  Resource pack blocks: ${Object.keys(output).length}${variantNote}${skippedNote}`);
        return output;
    }

    public static getSkippedBlocks(): SkippedItem[] {
        return BuildBlocksDefFromResourcePack.skippedBlocks;
    }
}
