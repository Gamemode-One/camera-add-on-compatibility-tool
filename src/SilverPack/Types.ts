import type Data from "../Data.ts";

//#region Config

/** Shrinks textures of `minHeight` pixels or taller by `factor` */
export interface DownscaleRule {
    minHeight: number;
    factor: number;
}

/** The optional steps a silverpack's config file turns on */
export interface SilverPackConfig {
    optimizeUVs: boolean;
    reduceColors: boolean;
    downscale: DownscaleRule[];
}

//#endregion

//#region Blocks

export type PropertyValue = string | number | boolean;

/** A block variant can change the block's `type`, so its entry may be either kind of block */
export interface Variant<E = BlockEntry> {
    match: Record<string, PropertyValue>;
    entry: E;
}

/** Overrides the default state-to-rotation mapping: the value of state `key` selects a [x, y, z] rotation in degrees. */
export interface RotationOverride {
    key?: string;
    values?: Record<string | number, Vec3>;
}

/** A texture path per face */
export type FaceTextures = Partial<Record<Direction, string>>;

/** One texture for every face, or a per-face map */
export type UnitTexture = string | FaceTextures;

export interface UnitBlockEntry {
    type: "unit";
    /** A single path when every face matches; see Definitions.collapseUniformTextures */
    texture?: UnitTexture;
    /** @deprecated Legacy key, accepted when loading and renamed to `texture` */
    textures?: UnitTexture;
    preserveAlpha?: boolean;
    rotation?: RotationOverride;
    variants?: Variant[];
}

export interface ModelBlockEntry {
    type: "model";
    texture: string;
    geometry: string;
    preserveAlpha?: boolean;
    isUncentered?: boolean;
    rotation?: RotationOverride;
    variants?: Variant[];
}

export type BlockEntry = UnitBlockEntry | ModelBlockEntry;
export type BlockDefinitions = Record<string, BlockEntry>;

//#endregion

//#region Entities

/** Entities are always models, and so are their variants */
export interface EntityEntry extends Omit<ModelBlockEntry, "variants"> {
    variants?: Variant<EntityEntry>[];
}
export type EntityDefinitions = Record<string, EntityEntry>;

//#endregion

//#region Geometry

export type Vec3 = [number, number, number];
/** `rotation` is clockwise degrees (90, 180 or 270); omitted when 0. */
export type FaceUV = [u: number, v: number, w: number, h: number, rotation?: number];

/** A cube face, named by the direction it faces */
export type Direction = (typeof Data.Faces)[number];

export interface CubeEntry {
    volume: [Vec3, Vec3];
    faces: Partial<Record<Direction, FaceUV>>;
    pivot?: Vec3;
    rotation?: Vec3;
}

export interface GeoEntry {
    textureWidth: number;
    textureHeight: number;
    cubes: CubeEntry[];
}

export type GeoDefinitions = Record<string, GeoEntry>;

//#endregion

//#region Textures

export interface ImageEntry {
    size: number;
    pixels: string;
    hasAlpha: boolean;
}

export type ImageDefinitions = Record<string, ImageEntry>;

/** A 1-bit opacity mask at the source image's native size */
export interface MaskEntry {
    width: number;
    height: number;
    /** Opaque pixels, row by row (top row first), packed 6 per base64 character */
    bits: string;
}

export type MaskDefinitions = Record<string, MaskEntry>;

export type TextureFormat = "rgb" | "rgba" | "tga";

export interface TextureEntry {
    width: number;
    height: number;
    /** Raw per-pixel colors, or fixed-width palette indices when `palette` is set. */
    pixels: string;
    /** Concatenated encoded colors that `pixels` indexes into. */
    palette?: string;
    format: TextureFormat;
    uvScale: number;
}

export type TextureDefinitions = Record<string, TextureEntry>;

//#endregion

//#region Compiled output

/** Everything the compile commands write for a silverpack, keyed by kind, in registration order */
export interface CompiledPack {
    geometries: GeoDefinitions;
    textures: TextureDefinitions;
    images: ImageDefinitions;
    masks: MaskDefinitions;
    blocks: BlockDefinitions;
    entities: Record<string, object>;
}

//#endregion
