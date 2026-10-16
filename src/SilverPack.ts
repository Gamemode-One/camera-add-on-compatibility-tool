import fs from "fs";
import path from "path";
import ConvertImages from "./Steps/ConvertImages.ts";
import ConvertModels from "./Steps/ConvertModels.ts";
import ConvertTextures from "./Steps/ConvertTextures.ts";
import {
    type BlockDefinitions,
    type BlockEntry,
    type EntityDefinitions,
    type GeoEntry,
    type ImageEntry,
    type TextureEntry,
    type Variant,
} from "./Types.ts";
import Utils from "./Utils.ts";

interface VariantHolder {
    variants?: Variant<object>[];
}

export default class SilverPack {
    public readonly paths: string[];
    public readonly blocks: BlockDefinitions;
    public readonly entities: EntityDefinitions;

    public get isEmpty(): boolean {
        return Object.keys(this.blocks).length === 0 && Object.keys(this.entities).length === 0;
    }

    public get modelsDirs(): string[] {
        return this.paths.map((p) => path.join(p, "models")).filter((p) => fs.existsSync(p));
    }

    private constructor(paths: string[], blocks: BlockDefinitions, entities: EntityDefinitions) {
        this.paths = paths;
        this.blocks = blocks;
        this.entities = entities;
    }

    public static async load(paths: string[]): Promise<SilverPack> {
        const blocks: BlockDefinitions = {};
        const entities: EntityDefinitions = {};

        for (const dir of paths) SilverPack.mergeDefinitions(dir, blocks, entities);

        SilverPack.foldVariantKeys(blocks, "block");
        SilverPack.foldVariantKeys(entities, "entity");

        // Compiled output always uses `texture`, collapsed to a single path where every face matches
        Utils.normalizeUnitTextures(blocks);

        return new SilverPack(paths, blocks, entities);
    }

    public getReferencedGeometries(): Set<string> {
        const geometries = new Set<string>();

        for (const block of Object.values(this.blocks)) {
            if (block.type === "model" && block.geometry) geometries.add(Utils.stripNamespace(block.geometry));
            for (const variant of block.variants ?? []) {
                if (variant.entry.type === "model" && variant.entry.geometry) geometries.add(Utils.stripNamespace(variant.entry.geometry));
            }
        }

        for (const entity of Object.values(this.entities)) {
            if (entity.geometry) geometries.add(Utils.stripNamespace(entity.geometry));
            for (const variant of entity.variants ?? []) {
                if (variant.entry.geometry) geometries.add(Utils.stripNamespace(variant.entry.geometry));
            }
        }

        return geometries;
    }

    public getReferencedTextures(): Set<string> {
        const textures = new Set<string>();

        const addEntry = (entry: BlockEntry) => {
            if (entry.type === "model") return textures.add(entry.texture);
            const texture = Utils.unitTexture(entry);
            if (typeof texture === "string") textures.add(texture);
            else for (const face of Object.values(texture ?? {})) textures.add(face);
        };

        for (const block of Object.values(this.blocks)) {
            addEntry(block);
            for (const variant of block.variants ?? []) addEntry(variant.entry);
        }

        for (const entity of Object.values(this.entities)) {
            textures.add(entity.texture);
            for (const variant of entity.variants ?? []) textures.add(variant.entry.texture);
        }

        return textures;
    }

    public async convertImages(): Promise<Record<string, ImageEntry>> {
        return ConvertImages.convert(this);
    }

    public convertModels(): Record<string, GeoEntry> {
        return ConvertModels.convert(this);
    }

    public convertTextures(): Record<string, TextureEntry> {
        return ConvertTextures.convert(this);
    }

    private static mergeDefinitions(dir: string, blocks: BlockDefinitions, entities: EntityDefinitions): void {
        const blockDefPath = path.join(dir, "definitions", "blocks.json");
        const entityDefPath = path.join(dir, "definitions", "entities.json");

        if (fs.existsSync(blockDefPath)) SilverPack.mergeBlockDefinitions(blocks, JSON.parse(fs.readFileSync(blockDefPath, "utf-8")));

        if (fs.existsSync(entityDefPath)) SilverPack.mergeEntityDefinitions(entities, JSON.parse(fs.readFileSync(entityDefPath, "utf-8")));
    }

    private static mergeBlockDefinitions(blocks: BlockDefinitions, loadedBlocks: BlockDefinitions): void {
        for (const [key, loaded] of Object.entries(loadedBlocks)) {
            const value = SilverPack.renameLegacyTextures(loaded);
            const base = blocks[key];
            const perFaceOverride = value.type === "unit" && typeof value.texture === "object";
            blocks[key] = base ? Utils.deepMerge(perFaceOverride ? SilverPack.expandTexture(base) : base, value) : value;
        }
    }

    private static mergeEntityDefinitions(entities: EntityDefinitions, loadedEntities: EntityDefinitions): void {
        for (const [key, value] of Object.entries(loadedEntities)) {
            entities[key] = entities[key] ? Utils.deepMerge(entities[key], value) : value;
        }
    }

    /** Renames a loaded entry's legacy `textures` (and its variants') to `texture`, so packs using either key merge */
    private static renameLegacyTextures<T extends BlockEntry>(entry: T): T {
        if (entry.type === "unit" && entry.textures !== undefined) {
            entry.texture ??= entry.textures;
            delete entry.textures;
        }
        for (const variant of entry.variants ?? []) SilverPack.renameLegacyTextures(variant.entry);
        return entry;
    }

    /** Expands a single-path unit texture to all six faces */
    private static expandTexture<T extends BlockEntry>(entry: T): T {
        if (entry.type !== "unit" || typeof entry.texture !== "string") return entry;
        const texture = entry.texture;
        return { ...entry, texture: Object.fromEntries(Utils.faces.map((face) => [face, texture])) };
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

            base.variants ??= [];
            base.variants.push({ match: parsed.match, entry });
        }

        Utils.sortVariants(entries);
    }
}
