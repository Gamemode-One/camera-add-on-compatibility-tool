import Data from "../Data.ts";

import {
    type RawGeoDefinitions,
    type ResolvedGeo,
    type VanillaBone,
    type VanillaGeometry,
    type VanillaLegacyGeometry,
} from "../Vanilla/Types.ts";
import Utils from "../Utils.ts";

/** Reads the geometries declared in vanilla geometry files, in either the current or the legacy format, and resolves their inheritance */
export default class GeometryFile {
    /** The geometries a file declares, keyed by id without namespace; empty when the file cannot be read */
    public static parse(filePath: string): RawGeoDefinitions {
        const data = Utils.tryReadJsonc<Record<string, unknown> | null>(filePath, "geometry");
        if (typeof data !== "object" || data === null) return {};

        const geometries = data[Data.VanillaGeometryKey];
        return Array.isArray(geometries) ? this.parseCurrent(geometries) : this.parseLegacy(data);
    }

    /** The ids of the geometries a file declares, without namespace */
    public static getIdentifiers(filePath: string): Set<string> {
        return new Set(Object.keys(this.parse(filePath)));
    }

    /** Resolves the "id:parent" inheritance of the given geometries (by default, all of them) */
    public static resolveAll(raw: RawGeoDefinitions, ids: string[] = Object.keys(raw)): Record<string, ResolvedGeo> {
        const cache = new Map<string, ResolvedGeo>();
        const resolving = new Set<string>();

        const resolve = (id: string): ResolvedGeo | undefined => {
            const cached = cache.get(id);
            if (cached) return cached;

            const entry = raw[id];
            if (!entry) return undefined;

            if (resolving.has(id)) {
                console.warn(`  Warning: circular geometry inheritance at "${id}", ignoring parent`);
                return {
                    bones: entry.bones,
                    textureWidth: entry.textureWidth ?? Data.DefaultTextureSize,
                    textureHeight: entry.textureHeight ?? Data.DefaultTextureSize,
                };
            }
            resolving.add(id);

            let parent: ResolvedGeo | undefined;
            if (entry.parent) {
                parent = resolve(entry.parent);
                if (!parent) console.warn(`  Warning: geometry "${id}" inherits from missing geometry "${entry.parent}"`);
            }
            resolving.delete(id);

            const resolved: ResolvedGeo = {
                bones: parent ? this.mergeBones(parent.bones, entry.bones) : entry.bones,
                textureWidth: entry.textureWidth ?? parent?.textureWidth ?? Data.DefaultTextureSize,
                textureHeight: entry.textureHeight ?? parent?.textureHeight ?? Data.DefaultTextureSize,
            };
            cache.set(id, resolved);
            return resolved;
        };

        const output: Record<string, ResolvedGeo> = {};
        for (const id of ids) {
            const resolved = resolve(id);
            if (resolved) output[id] = resolved;
        }
        return output;
    }

    /**
     * A child geometry's bones over its parent's: a child bone replaces the parent bone of the same name in place,
     * and other bones (including unnamed ones, which can't be matched) are kept in order.
     */
    private static mergeBones(parentBones: VanillaBone[], childBones: VanillaBone[]): VanillaBone[] {
        const merged: VanillaBone[] = [];
        const indexByName = new Map<string, number>();
        for (const bone of [...parentBones, ...childBones]) {
            if (!bone) continue;
            const index = bone.name ? indexByName.get(bone.name) : undefined;
            if (index !== undefined) {
                merged[index] = bone;
                continue;
            }
            if (bone.name) indexByName.set(bone.name, merged.length);
            merged.push(bone);
        }
        return merged;
    }

    /** Current format: a `minecraft:geometry` array of geometries, each naming itself in its description */
    private static parseCurrent(geometries: VanillaGeometry[]): RawGeoDefinitions {
        const raw: RawGeoDefinitions = {};
        for (const geo of geometries) {
            const id = geo?.description?.identifier;
            if (!id || !Array.isArray(geo.bones)) continue;
            raw[Utils.stripNamespace(id)] = {
                textureWidth: this.asNumber(geo.description?.texture_width),
                textureHeight: this.asNumber(geo.description?.texture_height),
                bones: geo.bones,
            };
        }
        return raw;
    }

    // Old-format files can declare multiple top-level geometries, each its own key.
    // A key can also be "childId:parentId" — the child inherits the parent's bones,
    // overriding/extending them by bone name, and may itself define no bones at all.
    private static parseLegacy(data: Record<string, unknown>): RawGeoDefinitions {
        const raw: RawGeoDefinitions = {};
        for (const [key, value] of Object.entries(data) as [string, VanillaLegacyGeometry][]) {
            if (!key.startsWith("geometry.") || typeof value !== "object" || value === null) continue;
            const [id, parent] = key.split(":");
            const bones = Array.isArray(value.bones) ? value.bones : [];
            if (bones.length === 0 && !parent) continue;
            raw[Utils.stripNamespace(id)] = {
                parent: parent ? Utils.stripNamespace(parent) : undefined,
                textureWidth: this.asNumber(value.texturewidth),
                textureHeight: this.asNumber(value.textureheight),
                bones,
            };
        }
        return raw;
    }

    private static asNumber(value: unknown): number | undefined {
        return typeof value === "number" ? value : undefined;
    }
}
