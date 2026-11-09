import Data from "../Data.ts";
import Definitions from "./Definitions.ts";
import ColorUtils, { type Pixel } from "./ColorUtils.ts";
import type { DecodedImage } from "./PixelCodec.ts";
import type { DownscaleRule } from "./Types.ts";

/** Shrinks textures by the factor the silverpack's config gives for their height, and tracks how each was scaled */
export default class TextureDownscaler {
    private readonly rules: DownscaleRule[];
    private readonly modelTextures = new Set<string>();
    private readonly unitTextures = new Set<string>();
    private readonly factors = new Map<string, number>();
    /** The compiled `uvScale` of each shrunk unit-block texture: its new size over its old */
    private readonly uvScales = new Map<string, number>();
    private readonly warned = new Set<string>();

    public constructor(rules: DownscaleRule[], definitions: Definitions) {
        this.rules = rules;

        for (const entry of definitions.allEntries()) {
            const uses = Definitions.geometryOf(entry) ? this.modelTextures : this.unitTextures;
            for (const textureKey of Definitions.texturesOf(entry)) uses.add(textureKey);
        }
    }

    /** How many textures have been shrunk so far */
    public get downscaledCount(): number {
        return this.factors.size;
    }

    /** `image` shrunk by the factor for its height; the same object when it isn't shrunk */
    public apply(textureKey: string, image: DecodedImage, alphaIsTransparency: boolean): DecodedImage {
        const factor = this.factorFor(textureKey, image.height);
        if (factor === 1) return image;

        const { width, height } = TextureDownscaler.outputSize(image, factor);
        if (this.unitTextures.has(textureKey)) {
            // A unit block scales its UVs by one number, so both sides must shrink by the same ratio once rounded
            if (width * image.height !== height * image.width) {
                console.warn(`  Warning: not downscaling texture "${textureKey}": its width and height can't shrink by the same ratio`);
                this.factors.delete(textureKey);
                return image;
            }
            this.uvScales.set(textureKey, width / image.width);
        }
        return TextureDownscaler.downscale(image, factor, alphaIsTransparency);
    }

    /** The factor to shrink a texture of `height` by, counting it as shrunk; 1 when it isn't to be shrunk */
    public factorFor(textureKey: string, height: number): number {
        const factor = this.ruleFactor(height);
        if (factor === 1) return 1;

        if (this.modelTextures.has(textureKey) && this.unitTextures.has(textureKey)) {
            if (!this.warned.has(textureKey))
                console.warn(`  Warning: not downscaling texture "${textureKey}": it is used by both models and unit blocks`);
            this.warned.add(textureKey);
            return 1;
        }

        this.factors.set(textureKey, factor);
        return factor;
    }

    /**
     * The compiled `uvScale` of a texture. Unit blocks always sample with 16-pixel UVs, so a shrunk one has to scale them
     * down to match. Models don't: the renderer scales their UVs by the texture's size relative to the geometry's.
     */
    public uvScale(textureKey: string): number {
        return this.uvScales.get(textureKey) ?? 1;
    }

    /** The factor of the rule with the highest `minHeight` that `height` reaches, or 1 when there is none */
    private ruleFactor(height: number): number {
        let best: DownscaleRule = { minHeight: 0, factor: 1 };
        for (const rule of this.rules) if (rule.minHeight <= height && rule.minHeight >= best.minHeight) best = rule;
        return best.factor;
    }

    /** The size `image` becomes when shrunk by `factor`: each side rounded, and never below one pixel */
    private static outputSize({ width, height }: DecodedImage, factor: number): { width: number; height: number } {
        return { width: Math.max(1, Math.round(width / factor)), height: Math.max(1, Math.round(height / factor)) };
    }

    /** `image` shrunk by `factor`; see `resampleRegion` */
    public static downscale(image: DecodedImage, factor: number, alphaIsTransparency: boolean): DecodedImage {
        const { width: outWidth, height: outHeight } = this.outputSize(image, factor);
        const region = { x: 0, y: 0, w: image.width, h: image.height };
        return { rgba: this.resampleRegion(image, region, outWidth, outHeight, alphaIsTransparency), width: outWidth, height: outHeight };
    }

    /**
     * The RGBA pixels of a whole-pixel region of `image`, resized to `outWidth` by `outHeight`. Each pixel is picked from the
     * block of the region it covers (see `pickPixel`); a region that keeps its size is copied exactly. Coordinates past an
     * edge of the image wrap around, as they do in the renderer.
     */
    public static resampleRegion(
        image: DecodedImage,
        region: { x: number; y: number; w: number; h: number },
        outWidth: number,
        outHeight: number,
        alphaIsTransparency: boolean
    ): Uint8Array {
        const channels = Data.ChannelCount;
        const out = new Uint8Array(outWidth * outHeight * channels);
        const scaleX = region.w / outWidth;
        const scaleY = region.h / outHeight;

        for (let y = 0; y < outHeight; y++) {
            const top = region.y + y * scaleY;
            for (let x = 0; x < outWidth; x++) {
                const left = region.x + x * scaleX;
                const pixel =
                    scaleX === 1 && scaleY === 1
                        ? ColorUtils.wrappedPixelAt(image, left, top)
                        : this.pickPixel(image, [left, top, left + scaleX, top + scaleY], alphaIsTransparency);
                out.set(pixel, (y * outWidth + x) * channels);
            }
        }
        return out;
    }

    /**
     * The one source pixel that stands for a block of `image`, given as its left, top, right and bottom edges: the pixel at
     * its center (nearest neighbour). With `alphaIsTransparency`, a block less than half covered by visible pixels turns
     * fully transparent, and a covered block whose center is invisible takes the visible pixel closest to it, so thin
     * and cut-out details neither vanish nor grow. Otherwise alpha doesn't affect the choice, as in a TGA where it is a tint mask.
     */
    private static pickPixel(image: DecodedImage, [left, top, right, bottom]: number[], alphaIsTransparency: boolean): Pixel {
        const centerX = (left + right) / 2;
        const centerY = (top + bottom) / 2;
        const center = ColorUtils.wrappedPixelAt(image, Math.floor(centerX), Math.floor(centerY));
        if (!alphaIsTransparency) return center;

        let visibleArea = 0;
        let nearest = center;
        let nearestDistance = Infinity;
        for (let sy = Math.floor(top); sy < Math.ceil(bottom); sy++) {
            for (let sx = Math.floor(left); sx < Math.ceil(right); sx++) {
                const pixel = ColorUtils.wrappedPixelAt(image, sx, sy);
                const area = (Math.min(sx + 1, right) - Math.max(sx, left)) * (Math.min(sy + 1, bottom) - Math.max(sy, top));
                // Float noise in an edge can touch the next pixel without really covering it
                if (pixel[3] === 0 || area < 1e-9) continue;

                visibleArea += area;
                const distance = (sx + 0.5 - centerX) ** 2 + (sy + 0.5 - centerY) ** 2;
                if (distance < nearestDistance) {
                    nearest = pixel;
                    nearestDistance = distance;
                }
            }
        }

        if (visibleArea < ((right - left) * (bottom - top)) / 2) return [0, 0, 0, 0];
        return center[3] > 0 ? center : nearest;
    }
}
