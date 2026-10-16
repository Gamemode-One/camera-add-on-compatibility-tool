import fs from "fs";
import path from "path";
import {
    type BlockEntry,
    type Direction,
    type EntityDefinitions,
    type EntityEntry,
    type PropertyValue,
    type SilverPack,
    type TerrainTextureEntry,
    type UnitTexture,
    type Variant,
    type VariantOverride,
} from "./Types.ts";

interface VariantHolder {
    variants?: Variant<object>[];
}

export default class Utils {
    /** The six faces of a unit block, in output order */
    public static readonly faces = ["Up", "Down", "North", "South", "East", "West"] as const;

    /** Order in which a unit block's faces are tried when one texture is needed to stand in for all of them */
    public static readonly facePriority = ["Up", "North", "South", "East", "West", "Down"] as const;

    /** Maps resource pack texture keys to face names; "all" and "side" expand to several faces */
    public static readonly faceExpansion: Record<string, readonly string[]> = {
        all: Utils.faces,
        side: ["North", "South", "East", "West"],
        up: ["Up"],
        down: ["Down"],
        north: ["North"],
        south: ["South"],
        east: ["East"],
        west: ["West"],
    };

    /** Maps Bedrock geometry face names to face names */
    public static readonly bedrockFaces: Record<string, Direction> = {
        north: "North",
        south: "South",
        east: "East",
        west: "West",
        up: "Up",
        down: "Down",
    };

    /**
     * The Bedrock name written for each face by the debug output. North and South are swapped relative to `bedrockFaces`,
     * as in the original DebugGeometry mapping.
     */
    public static readonly directionToBedrock: Record<Direction, string> = {
        South: "north",
        North: "south",
        West: "west",
        East: "east",
        Up: "up",
        Down: "down",
    };

    /** A unit block's texture: `texture`, or the legacy `textures` key older silverpacks use */
    public static unitTexture(entry: BlockEntry): UnitTexture | undefined {
        return entry.type === "unit" ? (entry.texture ?? entry.textures) : undefined;
    }

    /**
     * Puts unit blocks into their output form: the texture under `texture` (accepting the legacy `textures` key),
     * and a single path when all six faces share one texture, e.g. `"texture": "textures/blocks/concrete_orange"`.
     * Applies to variants too.
     */
    public static normalizeUnitTextures(blocks: Record<string, BlockEntry>): void {
        const normalize = (entry: BlockEntry) => {
            if (entry.type !== "unit") return;
            const texture = Utils.unitTexture(entry);
            delete entry.textures;
            if (texture === undefined) return;

            if (typeof texture === "object") {
                const first = texture[Utils.faces[0]];
                const uniform =
                    first !== undefined &&
                    Object.keys(texture).length === Utils.faces.length &&
                    Utils.faces.every((face) => texture[face] === first);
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
        return { ...entry, texture: Object.fromEntries(Utils.faces.map((face) => [face, texture])) };
    }

    public static now(): string {
        return new Date().toLocaleTimeString();
    }

    /** Entity definitions without `type`, which the compiled output leaves out */
    public static withoutType(entities: EntityDefinitions): Record<string, object> {
        return Object.fromEntries(
            Object.entries(entities).map(([id, entry]) => [id, Object.fromEntries(Object.entries(entry).filter(([key]) => key !== "type"))])
        );
    }

    /** The message of a thrown value, whether or not it is an Error */
    public static errorMessage(err: unknown): string {
        return err instanceof Error ? err.message : String(err);
    }

    /** Every file under `dir`, recursively, whose name passes `include` */
    public static walkFiles(dir: string, include: (fileName: string) => boolean = () => true): string[] {
        return fs.readdirSync(dir).flatMap((file) => {
            const filePath = path.join(dir, file);
            if (fs.statSync(filePath).isDirectory()) return Utils.walkFiles(filePath, include);
            return include(file) ? [filePath] : [];
        });
    }

    private static deepMerge<T extends object>(base: T, override: T): T {
        const result: Record<string, unknown> = { ...(base as Record<string, unknown>) };
        for (const [key, overrideValue] of Object.entries(override)) {
            const baseValue = result[key];
            result[key] =
                Utils.isPlainObject(overrideValue) && Utils.isPlainObject(baseValue)
                    ? Utils.deepMerge(baseValue, overrideValue)
                    : overrideValue;
        }
        return result as T;
    }

    private static isPlainObject(value: unknown): value is Record<string, unknown> {
        return value !== null && typeof value === "object" && !Array.isArray(value);
    }

    public static collectAllowedModels(blocks: Record<string, BlockEntry>, entities: Record<string, EntityEntry>): Set<string> {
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

    public static collectTextureKeys(blocks: Record<string, BlockEntry>, entities: Record<string, EntityEntry>): string[] {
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

    public static async loadSilverPacks(silverPackPaths: string[]): Promise<SilverPack> {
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
    private static foldVariantKeys(entries: Record<string, VariantHolder>, kind: "block" | "entity"): void {
        for (const key of Object.keys(entries)) {
            const parsed = Utils.parseVariantKey(key);
            if (!parsed) continue;

            const override = entries[key];
            delete entries[key];

            const base = entries[parsed.baseId];
            if (!base) {
                console.warn(`  [${Utils.plural(kind)}] Variant "${key}" has no base ${kind} "${parsed.baseId}", skipping`);
                continue;
            }

            const baseWithoutVariants = { ...base };
            delete baseWithoutVariants.variants;
            const entry = Utils.mergeEntry(baseWithoutVariants, override);
            if (!entry) continue;
            (base.variants ??= []).push({ match: parsed.match, entry });
        }

        Utils.sortVariants(entries);
    }

    private static plural(kind: "block" | "entity"): string {
        return kind === "block" ? "blocks" : "entities";
    }

    /** Sorts each entry's variants most-specific first (most matched properties), so the runtime picks the tightest match */
    public static sortVariants(entries: Record<string, { variants?: { match: object }[] }>): void {
        for (const entry of Object.values(entries)) {
            entry.variants?.sort((a, b) => Object.keys(b.match).length - Object.keys(a.match).length);
        }
    }

    /** Splits an injections file into plain overrides (keyed by id) and variant overrides (keyed by `id[property=value]`) */
    public static splitOverrides<T>(raw: Record<string, T>): { plain: Record<string, T>; variants: VariantOverride<T>[] } {
        const plain: Record<string, T> = {};
        const variants: VariantOverride<T>[] = [];
        for (const [key, value] of Object.entries(raw)) {
            const parsed = Utils.parseVariantKey(key);
            if (parsed) variants.push({ ...parsed, override: value });
            else plain[key] = value;
        }
        return { plain, variants };
    }

    /**
     * Merges each plain override into the generated entry with the same id, or adds it when none exists.
     * `complete` finishes the merged entry, or returns undefined to drop it.
     */
    public static applyPlainOverrides<T extends object>(
        generated: Record<string, T>,
        plain: Record<string, (Partial<T> & { type?: unknown }) | false>,
        complete: (base: T | undefined, merged: T, key: string) => T | undefined
    ): Record<string, T> {
        const output: Record<string, T> = {};
        for (const key of new Set([...Object.keys(generated), ...Object.keys(plain)])) {
            const merged = Utils.mergeEntry(generated[key], plain[key]);
            if (merged === undefined) continue;
            const completed = complete(generated[key], merged, key);
            if (completed !== undefined) output[key] = completed;
        }
        return output;
    }

    /**
     * Adds each variant override to its base entry's `variants`, and returns how many were added.
     * `complete` finishes the merged variant entry before it is stored; a variant's own entry doesn't keep the base's variant list.
     */
    public static applyVariantOverrides<T extends { variants?: Variant<T>[] }>(
        output: Record<string, T>,
        variants: VariantOverride<(Partial<T> & { type?: unknown }) | false>[],
        kind: "block" | "entity",
        complete: (base: T, entry: T, label: string) => T = (_base, entry) => entry
    ): number {
        let added = 0;
        for (const { baseId, match, override } of variants) {
            const base = output[baseId];
            if (!base) {
                console.warn(`  [${Utils.plural(kind)}] Variant override for unknown ${kind} "${baseId}", skipping`);
                continue;
            }
            const merged = Utils.mergeEntry(base, override);
            if (!merged) continue;
            const entry = complete(base, merged, `${baseId}[variant]`);
            delete entry.variants;
            (base.variants ??= []).push({ match, entry });
            added++;
        }
        return added;
    }

    public static parsePropertyValue(raw: string): PropertyValue {
        if (raw === "true") return true;
        if (raw === "false") return false;
        const n = Number(raw);
        return raw.trim() !== "" && !Number.isNaN(n) ? n : raw;
    }

    public static parseVariantKey(key: string): { baseId: string; match: Record<string, PropertyValue> } | null {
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

    public static mergeEntry<T extends object>(
        base: T | undefined,
        override: (Partial<T> & { type?: unknown }) | false | undefined
    ): T | undefined {
        if (override === false) return undefined;
        if (override === undefined) return base;

        const typedBase = base as (T & { type?: unknown }) | undefined;
        const changesType = override.type !== undefined && typedBase?.type !== undefined && override.type !== typedBase.type;

        return { ...(changesType ? undefined : typedBase), ...override } as T;
    }

    /** The texture path a terrain_texture.json entry points at: its `textures`, or the first of a list */
    public static terrainTexturePath(entry: TerrainTextureEntry): string | undefined {
        const tex = Array.isArray(entry.textures) ? entry.textures[0] : entry.textures;
        if (typeof tex === "string") return tex;
        return typeof tex?.path === "string" ? tex.path : undefined;
    }

    /** Removes `//` and `/* *\/` comments, so a JSON file with comments can be parsed */
    public static stripJsonComments(content: string): string {
        return content
            .replace(/\/\/.*$/gm, "")
            .replace(/\/\*[\s\S]*?\*\//g, "")
            .trim();
    }

    public static readJsonc<T>(filePath: string): T {
        return JSON.parse(Utils.stripJsonComments(fs.readFileSync(filePath, "utf-8"))) as T;
    }
}
