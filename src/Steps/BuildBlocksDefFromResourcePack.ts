import fs from "fs";
import path from "path";
import { BLOB_BUILDER_DIR } from "../Data.ts";
import Utils from "../Utils.ts";
import { type BlockEntry, type PropertyValue } from "../Types.ts";

const FACE_PRIORITY = ["Up", "North", "South", "East", "West", "Down"] as const;
interface SkippedItem {
    id: string;
    reason: string;
}
let skippedBlocks: SkippedItem[] = [];

function normalizeGeometry(id: string | undefined): string | undefined {
    return id?.replace(/^geometry\./, "");
}

function resolveTerrainEntry(textureName: string, terrainData: Record<string, any>): string | null {
    const entry = terrainData[textureName];
    if (!entry) return null;

    let tex = entry.textures;
    if (Array.isArray(tex)) tex = tex[0];

    const texPath: string | undefined =
        typeof tex === "string" ? tex : typeof tex?.path === "string" ? tex.path : undefined;

    if (!texPath) return null;

    const prefix = "textures/blocks/";
    if (!texPath.startsWith(prefix)) return null;

    return `textures/blocks/${texPath.slice(prefix.length).replace(/\.(png|tga)$/i, "")}`;
}

// Maps RP face keys → Direction names (capitalized). "all" and "side" expand to multiple faces.
const FACE_EXPANSION: Record<string, string[]> = {
    all: ["Up", "Down", "North", "South", "East", "West"],
    side: ["North", "South", "East", "West"],
    up: ["Up"],
    down: ["Down"],
    north: ["North"],
    south: ["South"],
    east: ["East"],
    west: ["West"],
};

function resolveTexField(
    texField: string | Record<string, string>,
    terrainData: Record<string, any>,
): Record<string, string> | null {
    const faces: Record<string, string> = {};

    if (typeof texField === "string") {
        const resolved = resolveTerrainEntry(texField, terrainData);
        if (!resolved) return null;
        for (const dir of FACE_EXPANSION.all) faces[dir] = resolved;
    } else {
        for (const [key, texName] of Object.entries(texField)) {
            const resolved = resolveTerrainEntry(texName, terrainData);
            if (!resolved) continue;
            for (const dir of FACE_EXPANSION[key] ?? [key]) faces[dir] = resolved;
        }
    }

    return Object.keys(faces).length > 0 ? faces : null;
}

/**
 * Normalizes the `textures` field in an override before merging:
 * - `"blocks/stone"` (string) → all six faces set to that path
 * - `{ side: "blocks/stone", up: "blocks/grass_top" }` → expanded Direction map
 */
function normalizeOverride(override: Record<string, unknown>): Record<string, unknown> {
    const { textures } = override;
    if (!textures) return override;

    const faces: Record<string, string> = {};
    if (typeof textures === "string") {
        for (const dir of FACE_EXPANSION.all) faces[dir] = textures;
    } else if (typeof textures === "object") {
        for (const [key, val] of Object.entries(textures as Record<string, string>)) {
            for (const dir of FACE_EXPANSION[key] ?? [key]) faces[dir] = val;
        }
    }

    return Object.keys(faces).length > 0 ? { ...override, textures: faces } : override;
}

function parsePropertyValue(raw: string): PropertyValue {
    if (raw === "true") return true;
    if (raw === "false") return false;
    const n = Number(raw);
    return raw.trim() !== "" && !Number.isNaN(n) ? n : raw;
}

/** Parses an override key like "minecraft:wooden_door[upper_block_bit=1,condition=3]" into its base id and match criteria. */
function parseVariantKey(key: string): { baseId: string; match: Record<string, PropertyValue> } | null {
    const match = key.match(/^([^[]+)\[([^\]]*)\]$/);
    if (!match) return null;

    const [, baseId, propsStr] = match;
    const properties: Record<string, PropertyValue> = {};
    for (const pair of propsStr.split(",")) {
        const [name, rawValue] = pair.split("=").map((s) => s.trim());
        if (!name || rawValue === undefined) continue;
        properties[name] = parsePropertyValue(rawValue);
    }
    return { baseId, match: properties };
}

function inferTextureFromUnitFaces(textures: string | Record<string, string>): string | undefined {
    if (typeof textures === "string") return textures;
    for (const face of FACE_PRIORITY) {
        const tex = textures[face];
        if (typeof tex === "string" && tex.length > 0) return tex;
    }
    return Object.values(textures).find((tex) => typeof tex === "string" && tex.length > 0);
}

/**
 * Ensures a model entry is complete after merge so partial overrides can inherit
 * missing fields from the block's base definition.
 */
function completeModelEntry(base: BlockEntry | undefined, merged: BlockEntry, id: string): BlockEntry {
    if (merged.type !== "model") return merged;

    const model = merged as Partial<BlockEntry & { type: "model" }> & { type: "model" };

    if (!model.texture) {
        if (base?.type === "model") {
            model.texture = base.texture;
        } else if (base?.type === "unit") {
            const unitTexture = Utils.unitTexture(base);
            const inherited = unitTexture && inferTextureFromUnitFaces(unitTexture);
            if (inherited) model.texture = inherited;
        }
    }

    if (!model.geometry) {
        if (base?.type === "model") {
            model.geometry = normalizeGeometry(base.geometry);
        } else if (base?.type === "unit") {
            // Unit blocks are cubes by default; use a cube geometry when converting to model.
            model.geometry = "full_block";
        }
    } else {
        model.geometry = normalizeGeometry(model.geometry);
    }

    if (!model.texture || !model.geometry) {
        const missing: string[] = [];
        if (!model.texture) missing.push("texture");
        if (!model.geometry) missing.push("geometry");
        console.warn(`  [blocks] Model override for "${id}" is missing ${missing.join(" and ")}`);
    }

    return model as BlockEntry;
}

export function buildBlocksFromResourcePack(rpDir: string): Record<string, BlockEntry> {
    skippedBlocks = [];
    const blocksPath = path.join(rpDir, "blocks.json");
    const terrainPath = path.join(rpDir, "textures/terrain_texture.json");

    if (!fs.existsSync(blocksPath)) throw new Error(`Not found: ${blocksPath}`);
    if (!fs.existsSync(terrainPath)) throw new Error(`Not found: ${terrainPath}`);

    const blocks: Record<string, any> = JSON.parse(fs.readFileSync(blocksPath, "utf-8"));
    const terrainData = Utils.readJsonc(terrainPath).texture_data;

    const generated: Record<string, BlockEntry> = {};
    let processed = 0,
        skipped = 0;

    for (const [blockName, blockDef] of Object.entries(blocks)) {
        if (blockName === "format_version" || !blockDef) {
            skipped++;
            continue;
        }
        const texField = (blockDef as any).textures ?? (blockDef as any).carried_textures;
        if (!texField) {
            skippedBlocks.push({ id: `minecraft:${blockName}`, reason: "No textures or carried_textures field" });
            skipped++;
            continue;
        }
        const texture = resolveTexField(texField, terrainData);
        if (!texture) {
            skippedBlocks.push({ id: `minecraft:${blockName}`, reason: "Could not resolve texture from terrain_texture.json" });
            skipped++;
            continue;
        }
        generated[`minecraft:${blockName}`] = { type: "unit", textures: texture };
        processed++;
    }

    const overridesPath = path.join(BLOB_BUILDER_DIR, "injections/block.json");
    const rawOverrides: Record<string, any> = fs.existsSync(overridesPath)
        ? JSON.parse(fs.readFileSync(overridesPath, "utf-8"))
        : {};

    const plainOverrides: Record<string, any> = {};
    const variantOverrides: { baseId: string; match: Record<string, PropertyValue>; override: any }[] = [];
    for (const [key, value] of Object.entries(rawOverrides)) {
        const normalized =
            value && typeof value === "object" ? normalizeOverride(value as Record<string, unknown>) : value;
        const parsed = parseVariantKey(key);
        if (parsed) variantOverrides.push({ ...parsed, override: normalized });
        else plainOverrides[key] = normalized;
    }

    const output: Record<string, BlockEntry> = {};
    for (const key of new Set([...Object.keys(generated), ...Object.keys(plainOverrides)])) {
        const merged = Utils.mergeEntry(generated[key], plainOverrides[key]);
        if (merged === undefined) continue;
        if (merged.type === "unit" && !Utils.unitTexture(merged)) {
            console.warn(
                `  [blocks] Override for "${key}" is type "unit" but has no base or textures to inherit from, skipping`,
            );
            continue;
        }
        output[key] = completeModelEntry(generated[key], merged, key);
    }

    let variantsAdded = 0;
    for (const { baseId, match, override } of variantOverrides) {
        if (!output[baseId]) {
            console.warn(`  [blocks] Variant override for unknown block "${baseId}", skipping`);
            continue;
        }
        const entry = Utils.mergeEntry(output[baseId], override);
        if (!entry) continue;
        const completedEntry = completeModelEntry(output[baseId], entry, `${baseId}[variant]`);
        delete completedEntry.variants; // a variant's own entry shouldn't carry the base's full variant list
        const variant = { match, entry: completedEntry };
        (output[baseId].variants ??= []).push(variant);
        variantsAdded++;
    }
    // Most-specific (most matched properties) first, so the runtime picks the tightest match.
    for (const entry of Object.values(output)) {
        entry.variants?.sort((a, b) => Object.keys(b.match).length - Object.keys(a.match).length);
    }

    const variantNote = variantsAdded ? ` (+ ${variantsAdded} variant${variantsAdded !== 1 ? "s" : ""})` : "";
    const skippedNote = skipped > 0 ? ` (${skipped} skipped)` : "";
    console.log(`  Resource pack blocks: ${Object.keys(output).length}${variantNote}${skippedNote}`);
    return output;
}

export function getSkippedBlocks(): SkippedItem[] {
    return skippedBlocks;
}
