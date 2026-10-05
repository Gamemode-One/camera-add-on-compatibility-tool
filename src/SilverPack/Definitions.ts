import deepmerge from "deepmerge";
import fs from "fs";
import path from "path";
import Data from "../Data.ts";

import {
    type BlockDefinitions,
    type BlockEntry,
    type EntityDefinitions,
    type PropertyValue,
    type UnitBlockEntry,
    type Variant,
} from "./Types.ts";
import Utils from "../Utils.ts";

interface VariantHolder {
    type?: string;
    variants?: Variant<object>[];
}

/**
 * A `base[prop=value]` entry before it is folded into its base; `false` drops the variant,
 * e.g. so a later silverpack can remove one that an earlier silverpack declared
 */
type VariantOverride<T> = Partial<T> | false;

/** The block and entity definitions of a silverpack */
export default class Definitions {
    public readonly blocks: BlockDefinitions;
    public readonly entities: EntityDefinitions;

    public constructor(blocks: BlockDefinitions = {}, entities: EntityDefinitions = {}) {
        this.blocks = blocks;
        this.entities = entities;
        this.collapseUniformTextures();
    }

    /** Reads and merges the definitions of one or more silverpacks; later paths override earlier ones */
    public static load(paths: string[]): Definitions {
        const definitions = new Definitions();
        for (const dir of paths) definitions.mergeDirectory(dir);

        definitions.foldVariantKeys(definitions.blocks, "block");
        definitions.foldVariantKeys(definitions.entities, "entity");
        definitions.collapseUniformTextures();

        return definitions;
    }

    public get isEmpty(): boolean {
        return Object.keys(this.blocks).length === 0 && Object.keys(this.entities).length === 0;
    }

    /** How many blocks and entities there are, and their variants, e.g. `5 blocks (1 variants), 3 entities` */
    public describe(): string {
        const describe = (entries: Record<string, VariantHolder>, noun: string): string => {
            const variantCount = Object.values(entries).reduce((sum, entry) => sum + (entry.variants?.length ?? 0), 0);
            const variants = variantCount > 0 ? ` (${variantCount.toLocaleString()} variants)` : "";
            return `${Object.keys(entries).length.toLocaleString()} ${noun}${variants}`;
        };
        return `${describe(this.blocks, "blocks")}, ${describe(this.entities, "entities")}`;
    }

    /** Writes the definitions into a silverpack's definitions folder */
    public write(silverPackDir: string): void {
        const defsDir = path.join(silverPackDir, Data.SilverpackDefinitionsDir);
        fs.mkdirSync(defsDir, { recursive: true });

        fs.writeFileSync(path.join(defsDir, Data.SilverpackBlocksFile), JSON.stringify(this.blocks, null, 2));
        fs.writeFileSync(path.join(defsDir, Data.SilverpackEntitiesFile), JSON.stringify(this.entities, null, 2));
    }

    /** Every geometry the blocks and entities (and their variants) use, without namespace */
    public referencedGeometries(): Set<string> {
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

    /** Every texture path the blocks and entities (and their variants) use */
    public referencedTextures(): Set<string> {
        const textures = new Set<string>();

        const addEntry = (entry: BlockEntry) => {
            const texture = entry.texture;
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

    /** Entity definitions without `type`, which the compiled output leaves out */
    public entitiesWithoutType(): Record<string, object> {
        return Object.fromEntries(Object.entries(this.entities).map(([id, { type, ...entry }]) => [id, entry]));
    }

    /**
     * Collapses a unit block's per-face texture to a single path when all six faces share one,
     * e.g. `"texture": "textures/blocks/concrete_orange"`. Applies to variants too.
     */
    private collapseUniformTextures(): void {
        const collapse = (entry: BlockEntry) => {
            if (entry.type !== "unit" || typeof entry.texture !== "object") return;
            const texture = entry.texture;
            const first = texture[Data.Faces[0]];
            const uniform =
                first !== undefined &&
                Object.keys(texture).length === Data.Faces.length &&
                Data.Faces.every((face) => texture[face] === first);
            if (uniform) entry.texture = first;
        };

        for (const block of Object.values(this.blocks)) {
            collapse(block);
            for (const variant of block.variants ?? []) collapse(variant.entry);
        }
    }

    //#region Loading

    /** Merges a silverpack's definition files; unlike pack assets, a definitions file that can't be parsed is an error */
    private mergeDirectory(dir: string): void {
        const blockDefPath = path.join(dir, Data.SilverpackDefinitionsDir, Data.SilverpackBlocksFile);
        const entityDefPath = path.join(dir, Data.SilverpackDefinitionsDir, Data.SilverpackEntitiesFile);

        if (fs.existsSync(blockDefPath)) this.mergeBlockDefinitions(Utils.readJsonc(blockDefPath));

        if (fs.existsSync(entityDefPath)) this.mergeEntityDefinitions(Utils.readJsonc(entityDefPath));
    }

    private mergeBlockDefinitions(loadedBlocks: BlockDefinitions): void {
        for (const [key, loaded] of Object.entries(loadedBlocks)) {
            const value = this.renameLegacyTextures(loaded);
            const base = this.blocks[key];
            const perFaceOverride = value.type === "unit" && typeof value.texture === "object";
            this.blocks[key] = base ? this.deepMerge(perFaceOverride ? this.expandTexture(base) : base, value) : value;
        }
    }

    private mergeEntityDefinitions(loadedEntities: EntityDefinitions): void {
        for (const [key, value] of Object.entries(loadedEntities)) {
            this.entities[key] = this.entities[key] ? this.deepMerge(this.entities[key], value) : value;
        }
    }

    /**
     * Renames a loaded entry's legacy `textures` (and its variants') to `texture`, so packs using either key merge.
     * The entry's `type` isn't checked, as a variant override may leave it out.
     */
    private renameLegacyTextures<T extends BlockEntry>(entry: T): T {
        const unit = entry as Partial<UnitBlockEntry>;
        if (unit.textures !== undefined) {
            unit.texture ??= unit.textures;
            delete unit.textures;
        }
        for (const variant of entry.variants ?? []) this.renameLegacyTextures(variant.entry);
        return entry;
    }

    /** Expands a single-path unit texture to all six faces */
    private expandTexture<T extends BlockEntry>(entry: T): T {
        if (entry.type !== "unit" || typeof entry.texture !== "string") return entry;
        const texture = entry.texture;
        return { ...entry, texture: Object.fromEntries(Data.Faces.map((face) => [face, texture])) };
    }

    /** Merges `override` into `base`; arrays in the override replace those in the base rather than being joined */
    private deepMerge<T extends object>(base: T, override: T): T {
        return deepmerge(base, override, { arrayMerge: (_target, source) => source });
    }

    //#endregion

    //#region Variants

    /** Moves `base[prop=value]` entries into their base entry's `variants`, most-specific match first. */
    private foldVariantKeys(entries: Record<string, VariantHolder>, kind: "block" | "entity"): void {
        for (const key of Object.keys(entries)) {
            const parsed = this.parseVariantKey(key);
            if (!parsed) continue;

            const override: VariantOverride<VariantHolder> = entries[key];
            delete entries[key];

            const base = entries[parsed.baseId];
            if (!base) {
                console.warn(`  Warning: ${kind} variant "${key}" has no base ${kind} "${parsed.baseId}", skipping`);
                continue;
            }

            const baseWithoutVariants = { ...base };
            delete baseWithoutVariants.variants;

            const entry = this.mergeEntry(baseWithoutVariants, override);
            if (!entry) continue;

            base.variants ??= [];
            base.variants.push({ match: parsed.match, entry });
        }

        this.sortVariants(entries);
    }

    /** A variant's entry: the override over its base, or the override alone when it changes `type`; undefined when dropped */
    private mergeEntry<T extends VariantHolder>(base: T, override: VariantOverride<T>): T | undefined {
        if (override === false) return undefined;

        const changesType = override.type !== undefined && base.type !== undefined && override.type !== base.type;
        return { ...(changesType ? undefined : base), ...override } as T;
    }

    /** Sorts each entry's variants most-specific first (most matched properties), so the runtime picks the tightest match */
    private sortVariants(entries: Record<string, { variants?: { match: object }[] }>): void {
        for (const entry of Object.values(entries)) {
            entry.variants?.sort((a, b) => Object.keys(b.match).length - Object.keys(a.match).length);
        }
    }

    /** Parses a variant key such as `minecraft:wooden_door[upper_block_bit=1]` into its base id and matched properties */
    private parseVariantKey(key: string): { baseId: string; match: Record<string, PropertyValue> } | null {
        const m = key.match(/^([^[]+)\[([^\]]*)\]$/);
        if (!m) return null;

        const [, baseId, propsStr] = m;
        const properties: Record<string, PropertyValue> = {};
        for (const pair of propsStr.split(",")) {
            const [name, rawValue] = pair.split("=").map((s) => s.trim());
            if (!name || rawValue === undefined) continue;
            properties[name] = this.parsePropertyValue(rawValue);
        }
        return { baseId, match: properties };
    }

    private parsePropertyValue(raw: string): PropertyValue {
        if (raw === "true") return true;
        if (raw === "false") return false;
        const n = Number(raw);
        return raw.trim() !== "" && !Number.isNaN(n) ? n : raw;
    }

    //#endregion
}
