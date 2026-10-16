export type PropertyValue = string | number | boolean;

/** What a command accepts from the command line */
export interface CommandSpec {
    /** Printed when too few positional arguments are given */
    usage: string[];
    minPositional: number;
    /** Flags to recognise, e.g. `--all-assets`; they are kept out of the positional arguments */
    flags?: string[];
}

/** An item a builder left out of the output, and why */
export interface SkipEntry {
    id: string;
    reason: string;
}

/** A variant override from an injections file, e.g. `minecraft:wooden_door[upper_block_bit=1]` */
export interface VariantOverride<T> {
    baseId: string;
    match: Record<string, PropertyValue>;
    override: T;
}

export interface Variant<E = BlockEntry> {
    match: Record<string, PropertyValue>;
    entry: E;
}

/** Overrides the default state-to-rotation mapping: the value of state `key` selects a [x, y, z] rotation in degrees. */
export interface RotationOverride {
    key?: string;
    values?: Record<string | number, [number, number, number]>;
}

/** One texture for every face, or a per-face map keyed by Direction (Up, Down, North, South, East, West) */
export type UnitTexture = string | Record<string, string>;

export interface BlockTypeEntry {
    type: "unit";
    /** Written to definitions and compiled blobs; see Utils.normalizeUnitTextures */
    texture?: UnitTexture;
    /** @deprecated Legacy key, still accepted when compiling and normalized to `texture`. Builders also use it internally. */
    textures?: UnitTexture;
    preserveAlpha?: boolean;
    rotation?: RotationOverride;
    variants?: Variant[];
}

export interface ModelTypeEntry {
    type: "model";
    texture: string;
    geometry: string;
    preserveAlpha?: boolean;
    isUncentered?: boolean;
    rotation?: RotationOverride;
    variants?: Variant<ModelTypeEntry>[];
}

export type BlockEntry = BlockTypeEntry | ModelTypeEntry;
export type EntityEntry = ModelTypeEntry;

export type BlockDefinitions = Record<string, BlockEntry>;
export type EntityDefinitions = Record<string, EntityEntry>;

export interface SilverPack {
    blocks: BlockDefinitions;
    entities: EntityDefinitions;
}

export interface ImageEntry {
    size: number;
    pixels: string;
    hasAlpha: boolean;
}

/** One `gm1_ape:silverpack.register <kind>` group in a generated mcfunction */
export type RegisterSection = [kind: string, entries: Record<string, unknown>];

export type Vec3 = [number, number, number];
/** `rotation` is clockwise degrees (90, 180 or 270); omitted when 0. */
export type FaceUV = [u: number, v: number, w: number, h: number, rotation?: number];

/** A cube face, named by the direction it faces */
export type Direction = "North" | "South" | "East" | "West" | "Up" | "Down";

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

/** A texture path, or an object holding one under `path` (as in terrain_texture.json) */
export type TerrainTexturePath = string | { path?: string };

/** An entry of `texture_data` in terrain_texture.json */
export interface TerrainTextureEntry {
    textures?: TerrainTexturePath | TerrainTexturePath[];
}

export type TerrainData = Record<string, TerrainTextureEntry>;

export type Pixel = [number, number, number, number?];
export type Pixels = Pixel[][];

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
