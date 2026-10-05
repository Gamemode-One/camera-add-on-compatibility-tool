import fs from "fs";
import path from "path";
import { type BlockEntry, type EntityEntry, type PropertyValue } from "./Types.ts";
import { BP_BLOB_DIR, VANILLA_RP_DIR } from "./Data.ts";

export default class Utils {
    static now(): string {
        return new Date().toLocaleTimeString();
    }

    static collectAllowedModels(
        blocks: Record<string, BlockEntry>,
        entities: Record<string, EntityEntry>,
    ): Set<string> {
        const geometries = new Set<string>();

        for (const block of Object.values(blocks)) {
            if (block.type === "model") geometries.add(block.geometry);
            for (const variant of block.variants ?? []) {
                if (variant.entry.type === "model") geometries.add(variant.entry.geometry);
            }
        }

        for (const entity of Object.values(entities)) {
            geometries.add(entity.geometry);
            for (const variant of entity.variants ?? []) {
                geometries.add(variant.entry.geometry);
            }
        }

        return geometries;
    }

    static async loadSilverPacks(
        silverPackPaths: string[],
    ): Promise<{ blocks: Record<string, BlockEntry>; entities: Record<string, EntityEntry> }> {
        const blocks: Record<string, BlockEntry> = {};
        const entities: Record<string, EntityEntry> = {};

        for (let i = 0; i < silverPackPaths.length; i++) {
            const silverPackDir = silverPackPaths[i];
            console.log(`  [${i + 1}/${silverPackPaths.length}] ${silverPackDir}`);

            const blockDefPath = path.join(silverPackDir, "block.json");
            const entityDefPath = path.join(silverPackDir, "entity.json");

            if (fs.existsSync(blockDefPath)) {
                const loadedBlocks: Record<string, BlockEntry> = JSON.parse(fs.readFileSync(blockDefPath, "utf-8"));
                Object.assign(blocks, loadedBlocks);
            }

            if (fs.existsSync(entityDefPath)) {
                const loadedEntities: Record<string, EntityEntry> = JSON.parse(fs.readFileSync(entityDefPath, "utf-8"));
                Object.assign(entities, loadedEntities);
            }
        }

        return { blocks, entities };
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
