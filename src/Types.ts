export type PropertyValue = string | number | boolean;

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

export type Vec3 = [number, number, number];
/** `rotation` is clockwise degrees (90, 180 or 270); omitted when 0. */
export type FaceUV = [u: number, v: number, w: number, h: number, rotation?: number];

export interface CubeEntry {
    volume: [Vec3, Vec3];
    faces: Partial<Record<"North" | "South" | "East" | "West" | "Up" | "Down", FaceUV>>;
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
