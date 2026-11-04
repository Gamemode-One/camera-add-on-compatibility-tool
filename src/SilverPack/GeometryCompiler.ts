import Data from "../Data.ts";
import Utils from "../Utils.ts";
import GeometryFile from "../Geometry/GeometryFile.ts";
import { type RawGeoDefinitions, type VanillaBone } from "../Vanilla/Types.ts";
import type SilverPack from "./SilverPack.ts";
import { type CubeEntry, type GeoDefinitions } from "./Types.ts";
import Bone from "../Geometry/Bone.ts";

export default class GeometryCompiler {
    /** Every geometry declared in the silverpack's model files, before inheritance is resolved */
    public static parse(silverPack: SilverPack): RawGeoDefinitions {
        const geoFiles = silverPack.modelsDirs.flatMap((d) => Utils.walkFiles(d, (name) => name.endsWith(Data.JsonExtension)));
        return this.parseFiles(geoFiles);
    }

    /** Bakes the geometries the silverpack's definitions reference, warning about any that no model file declares */
    public static convert(silverPack: SilverPack, raw: RawGeoDefinitions): GeoDefinitions {
        const referenced = silverPack.definitions.referencedGeometries();

        const missing = [...referenced].filter((id) => !Object.hasOwn(raw, id));
        const foundCount = referenced.size - missing.length;
        console.log(`Compiling geometries: ${foundCount.toLocaleString()} of ${referenced.size.toLocaleString()} referenced`);
        for (const id of missing) console.warn(`  Warning: geometry "${id}" is referenced but not found`);

        return this.bake(
            raw,
            Object.keys(raw).filter((id) => referenced.has(id))
        );
    }

    /** Bakes every geometry declared in `geoFiles` */
    public static generateModelsFromFiles(geoFiles: string[]): GeoDefinitions {
        const raw = this.parseFiles(geoFiles);
        return this.bake(raw, Object.keys(raw));
    }

    /** The geometries declared in `geoFiles`; later files override earlier ones */
    private static parseFiles(geoFiles: string[]): RawGeoDefinitions {
        return Object.assign({}, ...geoFiles.map((file) => GeometryFile.parse(file)));
    }

    /** Resolves the inheritance of the geometries in `ids` and bakes each into flat cubes */
    private static bake(raw: RawGeoDefinitions, ids: string[]): GeoDefinitions {
        const output: GeoDefinitions = {};
        for (const [id, geo] of Object.entries(GeometryFile.resolveAll(raw, ids))) {
            output[id] = { textureWidth: geo.textureWidth, textureHeight: geo.textureHeight, cubes: this.extractCubes(geo.bones) };
        }
        return output;
    }

    /** Bakes a geometry's bone hierarchy into flat silverpack cubes */
    private static extractCubes(bones: VanillaBone[]): CubeEntry[] {
        return Bone.buildHierarchy(bones).flatMap((bone) => bone.cubes.map((cube) => cube.toEntry()));
    }
}
