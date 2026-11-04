import Data from "../Data.ts";
import GeometryFile from "../Geometry/GeometryFile.ts";
import GeometryUtils from "../Geometry/GeometryUtils.ts";
import Utils from "../Utils.ts";
import { type RawGeoDefinitions, type VanillaBone, type VanillaCube } from "../Vanilla/Types.ts";
import Definitions from "./Definitions.ts";
import { type DecodedImage } from "./PixelCodec.ts";
import type SilverPack from "./SilverPack.ts";
import TextureCompiler, { type InputFormat } from "./TextureCompiler.ts";
import { type CubeEntry, type Direction, type FaceUV } from "./Types.ts";

/** A rectangle in texture pixels with a positive size, possibly fractional */
interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}

/** A cube's faces in source-texture pixels, and whether its mirror has been baked into them */
interface CubeTarget {
    faces: CubeEntry["faces"];
    mirrored: boolean;
}

/** Where a slot (a whole-pixel rect of the source texture) sits in the atlas */
interface Placement {
    x: number;
    y: number;
    slot: Rect;
}

interface Layout {
    /** Keyed by the slot's `key` */
    placements: Map<string, Placement>;
    width: number;
    height: number;
    area: number;
}

/** Which geometries and textures the definitions reference together */
interface Usage {
    /** Geometry id → the textures its model entries use */
    geometryTextures: Map<string, Set<string>>;
    /** Texture key → the geometry ids that use it */
    textureGeometries: Map<string, Set<string>>;
    /** Textures used by an entry that has no geometry (e.g. a unit block), which repacking would break */
    otherTextures: Set<string>;
}

/** A geometry's textures, read from disk, and the factor that scales its declared UVs to their pixels */
interface LoadedTextures {
    textures: Map<string, OptimizedTexture>;
    scale: number;
}

/** A texture UvOptimizer repacked, encoded in place of the file on disk; `format` is the file's format */
export interface OptimizedTexture {
    image: DecodedImage;
    format: InputFormat;
}

/** The geometries and textures UvOptimizer replaced, keyed as in the silverpack */
export interface OptimizedAssets {
    geometries: RawGeoDefinitions;
    textures: Record<string, OptimizedTexture>;
}

/** Repacks each geometry's UVs into a smaller atlas, and the textures its definitions use to match */
export default class UvOptimizer {
    /**
     * Optimizes the geometries the definitions reference whose textures are their own. A geometry that can't be
     * optimized is logged as an error and left out, so it compiles as before.
     */
    public static optimizeSilverPack(silverPack: SilverPack, raw: RawGeoDefinitions): OptimizedAssets {
        const usage = this.collectUsage(silverPack.definitions);
        const inherited = new Set(Object.values(raw).flatMap((geo) => geo.parent ?? []));
        const resolved = GeometryFile.resolveAll(
            raw,
            [...usage.geometryTextures.keys()].filter((id) => Object.hasOwn(raw, id))
        );

        const geometries: RawGeoDefinitions = {};
        const textures: Record<string, OptimizedTexture> = {};
        const errors: string[] = [];
        for (const [geoId, textureKeys] of usage.geometryTextures) {
            const geo = resolved[geoId];
            if (!geo) continue;

            const loaded =
                this.blockReason(geoId, textureKeys, usage, inherited) ??
                this.loadTextures(silverPack, textureKeys, geo.textureWidth, geo.textureHeight);
            if (typeof loaded === "string") {
                errors.push(`can't optimize geometry "${geoId}": ${loaded}`);
                continue;
            }
            if (!loaded) continue;

            try {
                // Rewriting the bones changes them, so work on a copy: resolved bones can be shared with other geometries
                const bones = structuredClone(geo.bones);
                const cubes = this.collectCubes(bones, loaded.scale);
                // A geometry with no faces has nothing to pack, so it compiles as before without an error
                if (cubes.size === 0) continue;

                // One layout, from the faces alone, packs every texture the geometry uses
                const layout = this.planAtlas(cubes);
                this.rewriteCubes(cubes, layout);
                geometries[geoId] = { textureWidth: layout.width, textureHeight: layout.height, bones };
                for (const [textureKey, texture] of loaded.textures) {
                    textures[textureKey] = { image: this.packTexture(texture.image, layout), format: texture.format };
                }
            } catch (err) {
                errors.push(`can't optimize geometry "${geoId}": ${Utils.errorMessage(err)}`);
            }
        }

        const optimizedCount = Object.keys(geometries).length;
        console.log(
            `Optimizing UVs: ${optimizedCount.toLocaleString()} of ${usage.geometryTextures.size.toLocaleString()} referenced geometries`
        );
        for (const error of errors) console.error(`  Error: ${error}`);
        return { geometries, textures };
    }

    //#region Usage

    /** Which geometries and textures each block and entity (and each variant) references together */
    private static collectUsage(definitions: Definitions): Usage {
        const usage: Usage = { geometryTextures: new Map(), textureGeometries: new Map(), otherTextures: new Set() };
        for (const entry of definitions.allEntries()) {
            const geoId = Definitions.geometryOf(entry);
            for (const textureKey of Definitions.texturesOf(entry)) {
                if (geoId === undefined) {
                    usage.otherTextures.add(textureKey);
                    continue;
                }
                this.addToSet(usage.geometryTextures, geoId, textureKey);
                this.addToSet(usage.textureGeometries, textureKey, geoId);
            }
        }
        return usage;
    }

    private static addToSet(map: Map<string, Set<string>>, key: string, value: string): void {
        const set = map.get(key) ?? new Set<string>();
        set.add(value);
        map.set(key, set);
    }

    /** Why a geometry can't be optimized with its textures, or undefined when it can */
    private static blockReason(geoId: string, textureKeys: Set<string>, usage: Usage, inherited: Set<string>): string | undefined {
        // A texture can't be packed into two layouts, so each texture may only belong to this geometry
        for (const textureKey of textureKeys) {
            const sharedBy = [...(usage.textureGeometries.get(textureKey) ?? [])].filter((id) => id !== geoId);
            if (sharedBy.length > 0) {
                return `texture "${textureKey}" is also used by geometry ${sharedBy.map((id) => `"${id}"`).join(", ")}`;
            }
            if (usage.otherTextures.has(textureKey)) return `texture "${textureKey}" is also used by an entry without a geometry`;
        }
        if (inherited.has(geoId)) return "another geometry inherits its bones";
        return undefined;
    }

    /**
     * Reads a geometry's textures. Bedrock samples `uv / declared size`, so scaling the UVs by `texture size / declared size`
     * keeps every texel the same. Returns why when the textures differ in size or aren't a uniform scale of the declared
     * size, or null when one is missing or unreadable (TextureCompiler warns about those).
     */
    private static loadTextures(
        silverPack: SilverPack,
        textureKeys: Set<string>,
        declaredWidth: number,
        declaredHeight: number
    ): LoadedTextures | string | null {
        const textures = new Map<string, OptimizedTexture>();
        for (const textureKey of textureKeys) {
            const found = TextureCompiler.findTexture(silverPack.paths, textureKey);
            const image = found && TextureCompiler.readTexture(found);
            if (!found || !image) return null;
            textures.set(textureKey, { image, format: found.format });
        }

        const [first] = textures.values();
        if (!first) return null;
        const { width, height } = first.image;
        if ([...textures.values()].some(({ image }) => image.width !== width || image.height !== height)) {
            const sizes = [...textures].map(([key, { image }]) => `"${key}" is ${image.width}x${image.height}`);
            return `its textures differ in size (${sizes.join(", ")})`;
        }

        const scale = width / declaredWidth;
        if (height / declaredHeight !== scale) {
            return `its textures are ${width}x${height} but it declares ${declaredWidth}x${declaredHeight}, which is not a uniform scale`;
        }
        return { textures, scale };
    }

    //#endregion

    //#region Faces

    /** Every cube's faces in source-texture pixels, mirrored the same way `Cube` mirrors them; `scale` maps declared UVs to pixels */
    private static collectCubes(bones: VanillaBone[], scale: number): Map<VanillaCube, CubeTarget> {
        const cubes = new Map<VanillaCube, CubeTarget>();
        for (const bone of bones) {
            for (const cube of bone.cubes ?? []) {
                const mirrored = !!(cube.mirror ?? bone.mirror);
                const faces: CubeEntry["faces"] = {};
                const cubeFaces = Object.entries(GeometryUtils.cubeFaces(cube, mirrored)) as [Direction, FaceUV][];
                for (const [direction, [u, v, w, h, rotation]] of cubeFaces) {
                    const [su, sv, sw, sh] = [u, v, w, h].map((n) => this.clean(n * scale));
                    faces[direction] = rotation ? [su, sv, sw, sh, rotation] : [su, sv, sw, sh];
                }
                if (Object.keys(faces).length > 0) cubes.set(cube, { faces, mirrored });
            }
        }
        return cubes;
    }

    /** Snaps float noise such as `1.0000000000000004` to the whole number it came from; other values are kept as they are */
    private static clean(value: number): number {
        const rounded = Math.round(value);
        return Math.abs(value - rounded) < 1e-6 ? rounded : value;
    }

    /** The positive rect a face covers: a negative size is the same region read from its other edge */
    private static normalize([x, y, w, h]: FaceUV): Rect {
        return { x: w < 0 ? x + w : x, y: h < 0 ? y + h : y, w: Math.abs(w), h: Math.abs(h) };
    }

    /**
     * The whole-pixel rect that covers a positive rect: every texel it touches, which is what gets copied. A face whose
     * edges fall inside a texel still reads that texel, so the copy keeps the same colors.
     */
    private static cover({ x, y, w, h }: Rect): Rect {
        const left = Math.floor(x);
        const top = Math.floor(y);
        return { x: left, y: top, w: Math.ceil(x + w) - left, h: Math.ceil(y + h) - top };
    }

    private static key({ x, y, w, h }: Rect): string {
        return `${x},${y},${w},${h}`;
    }

    /** Rewrites each cube's UV as per-face UVs at its new atlas position */
    private static rewriteCubes(cubes: Map<VanillaCube, CubeTarget>, layout: Layout): void {
        for (const [cube, target] of cubes) {
            const faces: CubeEntry["faces"] = {};
            for (const [direction, face] of Object.entries(target.faces) as [Direction, FaceUV][]) {
                const placement = layout.placements.get(this.key(this.cover(this.normalize(face))));
                if (placement) faces[direction] = this.moveFace(face, placement);
            }
            cube.uv = GeometryUtils.facesToPerFaceUV(faces);
            // The mirror is now part of the UVs, so it must not be applied again on load
            if (target.mirrored) cube.mirror = false;
        }
    }

    /**
     * A face moved with its slot to `placement`. It keeps its size and its offset within the slot, so it samples the
     * same texels; a negative size mirrors it, so the mirror is kept.
     */
    private static moveFace(face: FaceUV, placement: Placement): FaceUV {
        const [, , w, h, rotation] = face;
        const start = this.normalize(face);
        const u = this.clean(placement.x + (start.x - placement.slot.x) + (w < 0 ? start.w : 0));
        const v = this.clean(placement.y + (start.y - placement.slot.y) + (h < 0 ? start.h : 0));
        return rotation ? [u, v, w, h, rotation] : [u, v, w, h];
    }

    //#endregion

    //#region Packing

    /** Plans an atlas holding every face's slot; throws when there are none, or one is too wide */
    private static planAtlas(cubes: Map<VanillaCube, CubeTarget>): Layout {
        // A face with no area (e.g. on a cube with zero height) has no pixels to copy, so it is left out of the atlas
        const slots = [...cubes.values()]
            .flatMap((cube) => Object.values(cube.faces))
            .map((face) => this.normalize(face))
            .filter((rect) => rect.w > 0 && rect.h > 0)
            .map((rect) => this.cover(rect));
        if (slots.length === 0) throw new Error("no UV faces found");

        // Identical slots can share one place in the atlas
        const unique = [...new Map(slots.map((slot) => [this.key(slot), slot])).values()];
        const layout = this.findBestLayout(unique);
        if (!layout) throw new Error(`a face is wider than the ${Data.AtlasMaxSize}px atlas limit`);
        return layout;
    }

    /** Tries each strip width from the widest slot up and keeps the layout with the smallest area; null if a slot exceeds the atlas limit */
    private static findBestLayout(slots: Rect[]): Layout | null {
        // Sort tallest first, then widest, so shelves waste less space
        const sorted = [...slots].sort((a, b) => b.h - a.h || b.w - a.w);
        const totalArea = sorted.reduce((sum, r) => sum + r.w * r.h, 0);
        const minWidth = Math.max(...sorted.map((r) => r.w));
        const maxWidth = Math.min(Data.AtlasMaxSize, Math.ceil(Math.sqrt(totalArea) * 2) + minWidth);

        let best: Layout | null = null;
        for (let stripWidth = minWidth; stripWidth <= maxWidth; stripWidth++) {
            const layout = this.packShelf(sorted, stripWidth);
            if (!best || layout.area < best.area) best = layout;
        }
        return best;
    }

    /** Shelf packing: places slots left to right, starting a new row when full. No slot may be wider than the strip */
    private static packShelf(slots: Rect[], stripWidth: number): Layout {
        let x = 0;
        let y = 0;
        let rowHeight = 0;
        let usedWidth = 0;
        const placements = new Map<string, Placement>();

        for (const slot of slots) {
            if (x + slot.w > stripWidth) {
                y += rowHeight;
                x = 0;
                rowHeight = 0;
            }
            placements.set(this.key(slot), { x, y, slot });
            x += slot.w;
            rowHeight = Math.max(rowHeight, slot.h);
            usedWidth = Math.max(usedWidth, x);
        }

        const height = y + rowHeight;
        return { placements, width: usedWidth, height, area: usedWidth * height };
    }

    /**
     * Copies each slot of `texture` into the atlas `layout` describes, pixel for pixel. Source coordinates wrap around the
     * texture, so a face that crosses an edge gets the tiled pixels it shows in Blockbench. Rotation and mirroring stay
     * on the face.
     */
    private static packTexture(texture: DecodedImage, layout: Layout): DecodedImage {
        const channels = Data.ChannelCount;
        const rgba = new Uint8Array(layout.width * layout.height * channels);
        for (const { x, y, slot } of layout.placements.values()) {
            for (let row = 0; row < slot.h; row++) {
                const sourceRow = this.wrap(slot.y + row, texture.height);
                for (let col = 0; col < slot.w; col++) {
                    const from = (sourceRow * texture.width + this.wrap(slot.x + col, texture.width)) * channels;
                    rgba.set(texture.rgba.subarray(from, from + channels), ((y + row) * layout.width + x + col) * channels);
                }
            }
        }
        return { rgba, width: layout.width, height: layout.height };
    }

    /** `value` folded into `[0, size)`, so coordinates past either edge wrap around */
    private static wrap(value: number, size: number): number {
        return ((value % size) + size) % size;
    }

    //#endregion
}
