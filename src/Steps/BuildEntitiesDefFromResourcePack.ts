import stripJsonComments from "strip-json-comments";
import fs from "fs";
import path from "path";
import Data from "../Data.ts";
import SkipLog from "../Helpers/SkipLog.ts";
import { type EntityEntry } from "../Types.ts";
import Utils from "../Utils.ts";

export default class BuildEntitiesDefFromResourcePack {
    private static normalizeGeometry(id: string): string {
        return id.replace(/^minecraft:/, "");
    }

    /** Why an entity was skipped, given which of its default geometry and texture are missing */
    private static missingFieldsReason(defaultGeo: string | undefined, defaultTex: string | undefined): string {
        const reasons: string[] = [];
        if (!defaultGeo) reasons.push("missing default geometry");
        if (!defaultTex) reasons.push("missing default texture");
        return reasons.join(", ");
    }

    /** Builds an entity definition for each client entity in the resource pack, then applies the entity overrides */
    public static buildEntitiesFromResourcePack(rpDir: string, skipLog: SkipLog): Record<string, EntityEntry> {
        const entityDir = path.join(rpDir, "entity");
        if (!fs.existsSync(entityDir)) throw new Error(`Not found: ${entityDir}`);

        const generated: Record<string, EntityEntry> = {};
        let skipped = 0;

        for (const filePath of Utils.walkFiles(entityDir, (name) => name.endsWith(".json"))) {
            try {
                const content = fs.readFileSync(filePath, "utf-8");
                const cleanedContent = stripJsonComments(content);
                const desc = JSON.parse(cleanedContent)?.["minecraft:client_entity"]?.description;

                const identifier: string | undefined = desc?.identifier;
                const defaultGeo: string | undefined = desc?.geometry?.default;
                const defaultTex: string | undefined = desc?.textures?.default;

                if (!identifier || !defaultGeo || !defaultTex) {
                    if (identifier) skipLog.add(identifier, BuildEntitiesDefFromResourcePack.missingFieldsReason(defaultGeo, defaultTex));
                    skipped++;
                    continue;
                }

                generated[identifier] = {
                    type: "model",
                    geometry: BuildEntitiesDefFromResourcePack.normalizeGeometry(defaultGeo),
                    texture: defaultTex.replace(/\.(png|tga)$/i, ""),
                };
            } catch (err) {
                console.warn(`Warning: Failed to parse entity file ${filePath}: ${Utils.errorMessage(err)}`);
            }
        }

        const overridesPath = path.join(Data.blobBuilderDir, "injections/entity.json");
        const rawOverrides: Record<string, Partial<EntityEntry> | false> = fs.existsSync(overridesPath)
            ? JSON.parse(fs.readFileSync(overridesPath, "utf-8"))
            : {};

        const { plain, variants } = Utils.splitOverrides(rawOverrides);
        const output = Utils.applyPlainOverrides(generated, plain, (_base, merged) => merged);
        const variantsAdded = Utils.applyVariantOverrides(output, variants, "entity");
        Utils.sortVariants(output);

        const variantNote = variantsAdded ? ` (+ ${variantsAdded} variant${variantsAdded !== 1 ? "s" : ""})` : "";
        const skippedNote = skipped > 0 ? ` (${skipped} skipped)` : "";
        console.log(`  Resource pack entities: ${Object.keys(output).length}${variantNote}${skippedNote}`);
        return output;
    }
}
