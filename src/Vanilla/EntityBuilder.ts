import Data from "../Data.ts";
import { type EntityDefinitions } from "../SilverPack/Types.ts";
import Utils from "../Utils.ts";
import { type VanillaClientEntityFile } from "./Types.ts";
import type VanillaPack from "./VanillaPack.ts";

/** Builds entity definitions from a resource pack's client entity files */
export default class EntityBuilder {
    private readonly pack: VanillaPack;

    public constructor(pack: VanillaPack) {
        this.pack = pack;
    }

    public build(): EntityDefinitions {
        const files = this.pack.readResourcePackEntities();
        const generated: EntityDefinitions = {};
        let added = 0;
        for (const file of files) if (this.addEntity(file, generated)) added++;

        const built = Object.keys(generated).length;
        console.log(`Entities: ${built.toLocaleString()} built from ${files.length.toLocaleString()} client entity files`);
        const skipped = files.length - added;
        if (skipped > 0) console.log(`  ${skipped.toLocaleString()} skipped (no identifier, default geometry or default texture)`);
        const duplicates = added - built;
        if (duplicates > 0) console.log(`  ${duplicates.toLocaleString()} duplicate identifiers (the last file wins)`);
        return generated;
    }

    /** Adds the entity a file defines; false when it has no identifier, default geometry or default texture */
    private addEntity(file: VanillaClientEntityFile, generated: EntityDefinitions): boolean {
        const description = file["minecraft:client_entity"]?.description;
        const identifier = description?.identifier;
        const defaultGeo = description?.geometry?.default;
        const defaultTex = description?.textures?.default;

        if (!identifier || !defaultGeo || !defaultTex) return false;

        generated[identifier] = {
            type: "model",
            geometry: Utils.stripNamespace(defaultGeo),
            texture: defaultTex.replace(Data.TextureExtensionPattern, ""),
        };
        return true;
    }
}
