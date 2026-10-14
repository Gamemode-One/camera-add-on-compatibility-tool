import fs from "fs";
import path from "path";
import { type BlockEntry, type EntityEntry, type PropertyValue, type UnitTexture } from "./Types.ts";
import { BP_BLOB_DIR, VANILLA_RP_DIR } from "./Data.ts";

const UnitFaces = ["Up", "Down", "North", "South", "East", "West"] as const;

export default class Utils {
    /** A unit block's texture: `texture`, or the legacy `textures` key older silverpacks use */
    static unitTexture(entry: BlockEntry): UnitTexture | undefined {
        return entry.type === "unit" ? (entry.texture ?? entry.textures) : undefined;
    }

    /**
     * Puts unit blocks into their output form: the texture under `texture` (accepting the legacy `textures` key),
     * and a single path when all six faces share one texture, e.g. `"texture": "textures/blocks/concrete_orange"`.
     * Applies to variants too.
     */
    static normalizeUnitTextures(blocks: Record<string, BlockEntry>): void {
        const normalize = (entry: BlockEntry) => {
            if (entry.type !== "unit") return;
            const texture = Utils.unitTexture(entry);
            delete entry.textures;
            if (texture === undefined) return;

            if (typeof texture === "object") {
                const first = texture[UnitFaces[0]];
                const uniform =
                    first !== undefined && Object.keys(texture).length === UnitFaces.length && UnitFaces.every((face) => texture[face] === first);
                entry.texture = uniform ? first : texture;
            } else {
                entry.texture = texture;
            }
        };

        for (const block of Object.values(blocks)) {
            normalize(block);
            for (const variant of block.variants ?? []) normalize(variant.entry);
        }
    }

    /** Renames a loaded entry's legacy `textures` (and its variants') to `texture`, so packs using either key merge */
    private static renameLegacyTextures<T extends BlockEntry>(entry: T): T {
        if (entry.type === "unit" && entry.textures !== undefined) {
            entry.texture ??= entry.textures;
            delete entry.textures;
        }
        for (const variant of entry.variants ?? []) Utils.renameLegacyTextures(variant.entry);
        return entry;
    }

    /** Expands a single-path unit texture to all six faces, so a per-face override merges into it rather than replacing it */
    private static expandTexture<T extends BlockEntry>(entry: T): T {
        if (entry.type !== "unit" || typeof entry.texture !== "string") return entry;
        const texture = entry.texture;
        return { ...entry, texture: Object.fromEntries(UnitFaces.map((face) => [face, texture])) };
    }

    static now(): string {
        return new Date().toLocaleTimeString();
    }

    private static deepMerge<T extends Record<string, any>>(base: T, override: T): T {
        const result = { ...base };
        for (const key of Object.keys(override)) {
            const overrideValue = override[key];
            const baseValue = result[key];

            if (overrideValue !== null && typeof overrideValue === "object" && !Array.isArray(overrideValue)) {
                if (baseValue !== null && typeof baseValue === "object" && !Array.isArray(baseValue)) {
                    result[key] = Utils.deepMerge(baseValue, overrideValue) as any;
                } else {
                    result[key] = overrideValue;
                }
            } else {
                result[key] = overrideValue;
            }
        }
        return result;
    }

    static collectAllowedModels(
        blocks: Record<string, BlockEntry>,
        entities: Record<string, EntityEntry>,
    ): Set<string> {
        const stripNamespace = (id: string): string => id.replace(/^minecraft:/, "");
        const geometries = new Set<string>();

        for (const block of Object.values(blocks)) {
            if (block.type === "model" && block.geometry) geometries.add(stripNamespace(block.geometry));
            for (const variant of block.variants ?? []) {
                if (variant.entry.type === "model" && variant.entry.geometry) geometries.add(stripNamespace(variant.entry.geometry));
            }
        }

        for (const entity of Object.values(entities)) {
            if (entity.geometry) geometries.add(stripNamespace(entity.geometry));
            for (const variant of entity.variants ?? []) {
                if (variant.entry.geometry) geometries.add(stripNamespace(variant.entry.geometry));
            }
        }

        return geometries;
    }

    static collectTextureKeys(
        blocks: Record<string, BlockEntry>,
        entities: Record<string, EntityEntry>,
    ): string[] {
        const textures = new Set<string>();

        const addTexture = (texture: string | undefined) => {
            if (texture) textures.add(texture);
        };

        const addEntry = (entry: BlockEntry) => {
            if (entry.type === "model") return addTexture(entry.texture);
            const texture = Utils.unitTexture(entry);
            if (typeof texture === "string") addTexture(texture);
            else for (const face of Object.values(texture ?? {})) addTexture(face);
        };

        for (const block of Object.values(blocks)) {
            addEntry(block);
            for (const variant of block.variants ?? []) addEntry(variant.entry);
        }

        for (const entity of Object.values(entities)) {
            addTexture(entity.texture);
            for (const variant of entity.variants ?? []) {
                addTexture(variant.entry.texture);
            }
        }

        return Array.from(textures);
    }

    static async loadSilverPacks(
        silverPackPaths: string[],
    ): Promise<{ blocks: Record<string, BlockEntry>; entities: Record<string, EntityEntry> }> {
        const blocks: Record<string, BlockEntry> = {};
        const entities: Record<string, EntityEntry> = {};

        for (let i = 0; i < silverPackPaths.length; i++) {
            const silverPackDir = silverPackPaths[i];
            console.log(`  [${i + 1}/${silverPackPaths.length}] ${silverPackDir}`);

            const blockDefPath = path.join(silverPackDir, "definitions", "blocks.json");
            const entityDefPath = path.join(silverPackDir, "definitions", "entities.json");

            if (fs.existsSync(blockDefPath)) {
                const loadedBlocks: Record<string, BlockEntry> = JSON.parse(fs.readFileSync(blockDefPath, "utf-8"));
                for (const [key, loaded] of Object.entries(loadedBlocks)) {
                    const value = Utils.renameLegacyTextures(loaded);
                    const base = blocks[key];
                    const perFaceOverride = value.type === "unit" && typeof value.texture === "object";
                    blocks[key] = base ? Utils.deepMerge(perFaceOverride ? Utils.expandTexture(base) : base, value) : value;
                }
            }

            if (fs.existsSync(entityDefPath)) {
                const loadedEntities: Record<string, EntityEntry> = JSON.parse(fs.readFileSync(entityDefPath, "utf-8"));
                for (const [key, value] of Object.entries(loadedEntities)) {
                    entities[key] = entities[key] ? Utils.deepMerge(entities[key], value) : value;
                }
            }
        }

        Utils.foldVariantKeys(blocks, "block");
        Utils.foldVariantKeys(entities, "entity");
        // Compiled output always uses `texture`, collapsed to a single path where every face matches
        Utils.normalizeUnitTextures(blocks);

        return { blocks, entities };
    }

    /** Moves `base[prop=value]` entries into their base entry's `variants`, most-specific match first. */
    private static foldVariantKeys(entries: Record<string, any>, kind: string): void {
        for (const key of Object.keys(entries)) {
            const parsed = Utils.parseVariantKey(key);
            if (!parsed) continue;

            const override = entries[key];
            delete entries[key];

            const base = entries[parsed.baseId];
            if (!base) {
                console.warn(`  [${kind}s] Variant "${key}" has no base ${kind} "${parsed.baseId}", skipping`);
                continue;
            }

            const { variants: _baseVariants, ...baseWithoutVariants } = base;
            const entry = Utils.mergeEntry(baseWithoutVariants, override);
            if (!entry) continue;
            (base.variants ??= []).push({ match: parsed.match, entry });
        }

        for (const entry of Object.values(entries)) {
            entry.variants?.sort(
                (a: { match: object }, b: { match: object }) => Object.keys(b.match).length - Object.keys(a.match).length,
            );
        }
    }

    static parsePropertyValue(raw: string): PropertyValue {
        if (raw === "true") return true;
        if (raw === "false") return false;
        const n = Number(raw);
        return raw.trim() !== "" && !Number.isNaN(n) ? n : raw;
    }

    static parseVariantKey(key: string): { baseId: string; match: Record<string, PropertyValue> } | null {
        const m = key.match(/^([^[]+)\[([^\]]*)\]$/);
        if (!m) return null;

        const [, baseId, propsStr] = m;
        const properties: Record<string, PropertyValue> = {};
        for (const pair of propsStr.split(",")) {
            const [name, rawValue] = pair.split("=").map((s) => s.trim());
            if (!name || rawValue === undefined) continue;
            properties[name] = Utils.parsePropertyValue(rawValue);
        }
        return { baseId, match: properties };
    }

    static mergeEntry<T extends object>(
        base: T | undefined,
        override: (Partial<T> & { type?: unknown }) | false | undefined,
    ): T | undefined {
        if (override === false) return undefined;
        if (override === undefined) return base;

        const typedBase = base as (T & { type?: unknown }) | undefined;
        const changesType =
            override.type !== undefined && typedBase?.type !== undefined && override.type !== typedBase.type;

        return { ...(changesType ? undefined : typedBase), ...override } as T;
    }

    static mergeWithOverrides<T extends object>(
        generated: Record<string, T>,
        overridesPath: string,
    ): Record<string, T> {
        const overrides: Record<string, (Partial<T> & { type?: unknown }) | false> = fs.existsSync(overridesPath)
            ? JSON.parse(fs.readFileSync(overridesPath, "utf-8"))
            : {};
        const output: Record<string, T> = {};
        for (const key of new Set([...Object.keys(generated), ...Object.keys(overrides)])) {
            const merged = Utils.mergeEntry(generated[key], overrides[key]);
            if (merged !== undefined) output[key] = merged;
        }
        return output;
    }

    static writeBlobs(filename: string, data: unknown): void {
        const filePath = path.join(BP_BLOB_DIR, filename);
        fs.mkdirSync(path.dirname(filePath), { recursive: true });
        fs.writeFileSync(filePath, `export default ${JSON.stringify(data)}\n`);
    }

    static readJsonc(filePath: string): any {
        return JSON.parse(fs.readFileSync(filePath, "utf-8").replace(/^\s*\/\/[^\n]*/gm, ""));
    }

    static resolveRPPath(): string {
        const args = process.argv.slice(2);
        const rpPath = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--only") ?? VANILLA_RP_DIR;
        const rpDir = path.resolve(rpPath);
        if (!fs.existsSync(rpDir)) throw new Error(`Resource pack path does not exist: ${rpDir}`);
        return rpDir;
    }
}
