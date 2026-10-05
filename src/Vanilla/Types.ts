import { type Vec3 } from "../SilverPack/Types.ts";

//#region Geometry

export type VanillaUV = [number, number];

export interface VanillaFaceUV {
    uv: VanillaUV;
    uv_size?: VanillaUV;
    uv_rotation?: number;
}

export interface VanillaCube {
    origin: Vec3;
    size: Vec3;
    rotation?: Vec3;
    pivot?: Vec3;
    mirror?: boolean;
    uv?: VanillaUV | Record<string, VanillaFaceUV>;
}

export interface VanillaBone {
    name?: string;
    parent?: string;
    pivot?: Vec3;
    rotation?: Vec3;
    mirror?: boolean;
    cubes?: VanillaCube[];
}

/** A `minecraft:geometry` entry in the current format */
export interface VanillaGeometry {
    description?: { identifier?: string; texture_width?: unknown; texture_height?: unknown };
    bones?: VanillaBone[];
}

/** A `geometry.*` entry in the legacy format */
export interface VanillaLegacyGeometry {
    bones?: VanillaBone[];
    texturewidth?: unknown;
    textureheight?: unknown;
}

/** A geometry as declared in a single file, before resolving its "id:parent" inheritance (if any). */
export interface RawGeo {
    parent?: string;
    textureWidth?: number;
    textureHeight?: number;
    bones: VanillaBone[];
}

export type RawGeoDefinitions = Record<string, RawGeo>;

export type ResolvedGeo = Required<Omit<RawGeo, "parent">>;

//#endregion

//#region Files

/** A file in a pack: its full path, and its path relative to the pack */
export interface PackFile {
    src: string;
    rel: string;
}

//#endregion

//#region Terrain

/** A texture path, or an object holding one under `path` (as in terrain_texture.json) */
export type VanillaTerrainPath = string | { path?: string };

/** An entry of `texture_data` in terrain_texture.json */
export interface VanillaTerrainEntry {
    textures?: VanillaTerrainPath | VanillaTerrainPath[];
}

export type VanillaTerrainData = Record<string, VanillaTerrainEntry>;

//#endregion

//#region Blocks

export interface VanillaMaterialInstance {
    texture?: string;
}

export type VanillaMaterialInstances = VanillaMaterialInstance[] | Record<string, VanillaMaterialInstance>;

/** A block file in a behavior pack */
export interface VanillaBehaviorBlockFile {
    format_version: string;
    "minecraft:block": {
        description: { identifier: string };
        components?: {
            "minecraft:geometry"?: string | { identifier?: string };
            "minecraft:material_instances"?: VanillaMaterialInstances;
        };
    };
}

/** A terrain texture name for every face, or one per face key such as `up` or `side` */
export type VanillaBlockTextures = string | Record<string, string>;

/** A block in a resource pack's blocks.json */
export interface VanillaResourceBlock {
    textures?: VanillaBlockTextures;
    carried_textures?: VanillaBlockTextures;
}

/** A resource pack's blocks.json: its blocks, keyed by name, alongside `format_version` */
export type VanillaResourceBlocksFile = Record<string, VanillaResourceBlock | string | null>;

//#endregion

//#region Entities

/** A client entity file in a resource pack */
export interface VanillaClientEntityFile {
    "minecraft:client_entity"?: {
        description?: {
            identifier?: string;
            geometry?: { default?: string };
            textures?: { default?: string };
        };
    };
}

//#endregion
