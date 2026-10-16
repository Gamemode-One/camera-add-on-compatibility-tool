import fs from "fs";
import path from "path";
import Data from "../Data.ts";
import Utils from "../Utils.ts";
import { type EntityEntry, type Variant, type PropertyValue } from "../Types.ts";

interface SkippedItem {
    id: string;
    reason: string;
}

export default class BuildEntitiesDefFromResourcePack {
    private static skippedEntities: SkippedItem[] = [];

    private static normalizeGeometry(id: string): string {
        return id.replace(/^minecraft:/, "");
    }

    private static stripJsonComments(content: string): string {
        return content
            .replace(/\/\/.*$/gm, "")
            .replace(/\/\*[\s\S]*?\*\//g, "")
            .trim();
    }

    private static walkJsonFiles(dir: string, callback: (filePath: string) => void): void {
        for (const file of fs.readdirSync(dir)) {
            const filePath = path.join(dir, file);
            const stat = fs.statSync(filePath);

            if (stat.isDirectory()) {
                BuildEntitiesDefFromResourcePack.walkJsonFiles(filePath, callback);
            } else if (file.endsWith(".json")) {
                callback(filePath);
            }
        }
    }

    public static buildEntitiesFromResourcePack(rpDir: string): Record<string, EntityEntry> {
        BuildEntitiesDefFromResourcePack.skippedEntities = [];
        const entityDir = path.join(rpDir, "entity");
        if (!fs.existsSync(entityDir)) throw new Error(`Not found: ${entityDir}`);

        const generated: Record<string, EntityEntry> = {};
        let skipped = 0;

        BuildEntitiesDefFromResourcePack.walkJsonFiles(entityDir, (filePath) => {
            try {
                const content = fs.readFileSync(filePath, "utf-8");
                const cleanedContent = BuildEntitiesDefFromResourcePack.stripJsonComments(content);
                const desc = JSON.parse(cleanedContent)?.["minecraft:client_entity"]?.description;

                const identifier: string | undefined = desc?.identifier;
                const defaultGeo: string | undefined = desc?.geometry?.default;
                const defaultTex: string | undefined = desc?.textures?.default;

                if (!identifier || !defaultGeo || !defaultTex) {
                    if (identifier) {
                        const reasons: string[] = [];
                        if (!defaultGeo) reasons.push("missing default geometry");
                        if (!defaultTex) reasons.push("missing default texture");
                        BuildEntitiesDefFromResourcePack.skippedEntities.push({ id: identifier, reason: reasons.join(", ") });
                    }
                    skipped++;
                    return;
                }

                generated[identifier] = {
                    type: "model",
                    geometry: BuildEntitiesDefFromResourcePack.normalizeGeometry(defaultGeo),
                    texture: defaultTex.replace(/\.(png|tga)$/i, ""),
                };
            } catch (err) {
                console.warn(`Warning: Failed to parse entity file ${filePath}: ${err instanceof Error ? err.message : String(err)}`);
            }
        });

        const overridesPath = path.join(Data.blobBuilderDir, "injections/entity.json");
        const rawOverrides: Record<string, Partial<EntityEntry> | false> = fs.existsSync(overridesPath)
            ? JSON.parse(fs.readFileSync(overridesPath, "utf-8"))
            : {};

        const plainOverrides: Record<string, Partial<EntityEntry> | false> = {};
        const variantOverrides: { baseId: string; match: Record<string, PropertyValue>; override: Partial<EntityEntry> | false }[] = [];
        for (const [key, value] of Object.entries(rawOverrides)) {
            const parsed = Utils.parseVariantKey(key);
            if (parsed) variantOverrides.push({ ...parsed, override: value });
            else plainOverrides[key] = value;
        }

        const output: Record<string, EntityEntry> = {};
        for (const key of new Set([...Object.keys(generated), ...Object.keys(plainOverrides)])) {
            const merged = Utils.mergeEntry(generated[key], plainOverrides[key]);
            if (merged !== undefined) output[key] = merged;
        }

        let variantsAdded = 0;
        for (const { baseId, match, override } of variantOverrides) {
            if (!output[baseId]) {
                console.warn(`Warning: Variant override for unknown entity "${baseId}", skipping`);
                continue;
            }
            const entry = Utils.mergeEntry(output[baseId], override) as EntityEntry | undefined;
            if (!entry) continue;
            delete entry.variants;
            const variant: Variant<EntityEntry> = { match, entry };
            (output[baseId].variants ??= []).push(variant);
            variantsAdded++;
        }
        for (const entry of Object.values(output)) {
            entry.variants?.sort((a, b) => Object.keys(b.match).length - Object.keys(a.match).length);
        }

        const variantNote = variantsAdded ? ` (+ ${variantsAdded} variant${variantsAdded !== 1 ? "s" : ""})` : "";
        const skippedNote = skipped > 0 ? ` (${skipped} skipped)` : "";
        console.log(`  Resource pack entities: ${Object.keys(output).length}${variantNote}${skippedNote}`);
        return output;
    }

    public static getSkippedEntities(): SkippedItem[] {
        return BuildEntitiesDefFromResourcePack.skippedEntities;
    }
}
