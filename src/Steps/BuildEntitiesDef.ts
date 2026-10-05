import fs from "fs";
import path from "path";
import { BLOB_BUILDER_DIR } from "../Data.ts";
import Utils from "../Utils.ts";
import { type EntityEntry, type Variant, type PropertyValue } from "../Types.ts";

function normalizeGeometry(id: string): string {
    return id.replace(/^(minecraft:|geometry\.)/, "");
}

export function buildEntities(rpDir: string): Record<string, EntityEntry> {
    const entityDir = path.join(rpDir, "entity");
    if (!fs.existsSync(entityDir)) throw new Error(`Not found: ${entityDir}`);

    const entityFiles = fs.readdirSync(entityDir).filter((f) => f.endsWith(".entity.json"));
    const generated: Record<string, EntityEntry> = {};
    let processed = 0,
        skipped = 0;

    for (const file of entityFiles) {
        const desc = JSON.parse(fs.readFileSync(path.join(entityDir, file), "utf-8"))?.["minecraft:client_entity"]
            ?.description;

        const identifier: string | undefined = desc?.identifier;
        const defaultGeo: string | undefined = desc?.geometry?.default;
        const defaultTex: string | undefined = desc?.textures?.default;

        if (!identifier || !defaultGeo || !defaultTex) {
            skipped++;
            continue;
        }

        generated[identifier] = {
            type: "model",
            geometry: normalizeGeometry(defaultGeo),
            texture: defaultTex.replace(/\.(png|tga)$/i, ""),
        };
        processed++;
    }

    const overridesPath = path.join(BLOB_BUILDER_DIR, "injections/entity.json");
    const rawOverrides: Record<string, any> = fs.existsSync(overridesPath)
        ? JSON.parse(fs.readFileSync(overridesPath, "utf-8"))
        : {};

    const plainOverrides: Record<string, Partial<EntityEntry> | false> = {};
    const variantOverrides: { baseId: string; match: Record<string, PropertyValue>; override: Partial<EntityEntry> }[] =
        [];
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
            console.warn(`  [entities] Variant override for unknown entity "${baseId}", skipping`);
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

    const variantNote = variantsAdded ? `, ${variantsAdded} variant${variantsAdded !== 1 ? "s" : ""}` : "";
    console.log(
        `  [entities] ${processed} resolved, ${skipped} skipped, ${Object.keys(output).length} total after overrides${variantNote}`,
    );
    return output;
}
