import { type Direction } from "./SilverPack/Types.ts";

export default class Data {
    //#region Silverpack layout

    public static readonly SilverpackConfigFile = "config.json";
    public static readonly SilverpackDefinitionsDir = "definitions";
    public static readonly SilverpackBlocksFile = "blocks.json";
    public static readonly SilverpackEntitiesFile = "entities.json";
    public static readonly SilverpackModelsDir = "models";
    public static readonly SilverpackTexturesDir = "textures";
    public static readonly SilverpackImagesDir = "images";
    public static readonly SilverpackMasks: Record<string, string> = { clouds: "textures/environment/clouds.png" };

    //#endregion

    //#region Vanilla pack layout

    public static readonly VanillaBlocksFile = "blocks.json";
    public static readonly VanillaBlocksDir = "blocks";
    public static readonly VanillaEntityDir = "entity";
    public static readonly VanillaTerrainTextureFile = "textures/terrain_texture.json";
    public static readonly VanillaBlockTexturesDir = "textures/blocks/";
    public static readonly VanillaGeometryKey = "minecraft:geometry";
    public static readonly VanillaFullBlockGeometry = "minecraft:geometry.full_block";
    public static readonly VanillaNamespace = "minecraft:";
    public static readonly VanillaNamespacePattern = new RegExp(`^${Data.VanillaNamespace}`);

    //#endregion

    //#region Compiled output

    /** The mcfunction command that registers one compiled entry with the runtime */
    public static readonly RegisterCommand = "gm1_ape:silverpack.register";
    public static readonly DefaultMcfunctionFile = "output.mcfunction";
    public static readonly McfunctionExtension = ".mcfunction";
    /** The `format_version` of geometry files DebugGeometry writes */
    public static readonly DebugGeometryFormatVersion = "1.12.0";
    /** How many decimal places compiled cube UVs and rotations keep */
    public static readonly GeometryDecimalPlaces = 3;
    /** How many decimal places compiled cube volumes and pivots keep; they are in blocks, so 4 can hold each pixel (1/16 = 0.0625) exactly */
    public static readonly GeometryPositionDecimalPlaces = 4;

    //#endregion

    //#region File types

    public static readonly JsonExtension = ".json";
    public static readonly PngExtension = ".png";
    public static readonly TgaExtension = ".tga";
    /** Strips or matches a texture file's extension */
    public static readonly TextureExtensionPattern = /\.(png|tga)$/i;
    /** Extensions tried, in order, for a texture reference that has none */
    public static readonly ReferencedTextureExtensions = ["png", "tga", "json"];

    //#endregion

    //#region Sizes

    public static readonly PixelsPerBlock = 16;
    public static readonly DefaultTextureSize = 64;
    public static readonly ImageGridSize = 32;
    /** Widest atlas UvOptimizer packs a geometry's faces into */
    public static readonly AtlasMaxSize = 2048;

    //#endregion

    //#region Pixel encoding

    public static readonly Base64Chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    public static readonly ChannelMax = 255;
    public static readonly ChannelCount = 4;
    /** Highest alpha level; alpha is stored as one base64 character */
    public static readonly AlphaMax = 63;
    /** Most colours a palette can index with a single character */
    public static readonly PaletteSingleCharColors = 64;
    /** Most colours a palette can index at all (two characters) */
    public static readonly PaletteMaxColors = 4096;
    /** Most colors ColorReducer compares one by one; images with more are grouped into coarser colors first */
    public static readonly ColorReducerMaxClusters = 2048;
    /** Alpha at or above which a mask pixel counts as opaque */
    public static readonly MaskAlphaThreshold = 128;
    public static readonly MaskBitsPerChar = 6;

    //#endregion

    //#region Faces

    public static readonly Faces = ["Up", "Down", "North", "South", "East", "West"] as const;

    /** The direction each lowercase face name in a vanilla pack file stands for, in `Faces` order */
    public static readonly VanillaFaces: Record<Lowercase<Direction>, Direction> = {
        up: "Up",
        down: "Down",
        north: "North",
        south: "South",
        east: "East",
        west: "West",
    };

    /** Each vanilla face name as a group of one face, e.g. `up` covers `["Up"]` */
    public static readonly VanillaFaceGroups: Record<string, readonly Direction[]> = Object.fromEntries(
        Object.entries(Data.VanillaFaces).map(([name, face]) => [name, [face]])
    );

    //#endregion
}
