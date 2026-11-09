import fs from "fs";
import { PNG } from "pngjs";
import TGA from "tga";
import Data from "../Data.ts";
import ColorUtils, { type Pixel } from "./ColorUtils.ts";
import type { ImageEntry, TextureEntry } from "./Types.ts";

/** An image as RGBA bytes, top row first */
export interface DecodedImage {
    rgba: Uint8Array;
    width: number;
    height: number;
}

export default class PixelCodec {
    /** Encodes RGB as four base64 characters, plus a fifth for alpha (reduced to 0–63) when `includeAlpha` */
    public static encodePixel([r, g, b, a]: Pixel, includeAlpha: boolean): string {
        const rgb =
            Data.Base64Chars[r >> 2] +
            Data.Base64Chars[((r & 3) << 4) | (g >> 4)] +
            Data.Base64Chars[((g & 15) << 2) | (b >> 6)] +
            Data.Base64Chars[b & 63];
        if (!includeAlpha) return rgb;
        return rgb + Data.Base64Chars[ColorUtils.alphaLevel(a)];
    }

    /** Every pixel of an image, encoded in order */
    public static encodePixels(rgba: Uint8Array, includeAlpha: boolean): string[] {
        const encoded: string[] = [];
        for (let i = 0; i < rgba.length / Data.ChannelCount; i++) encoded.push(this.encodePixel(ColorUtils.pixelAt(rgba, i), includeAlpha));
        return encoded;
    }

    /** Whether any pixel is less than fully opaque */
    public static hasTransparency(rgba: Uint8Array): boolean {
        for (let i = Data.ChannelCount - 1; i < rgba.length; i += Data.ChannelCount) if (rgba[i] < Data.ChannelMax) return true;
        return false;
    }

    /**
     * Encodes pixels as a palette plus fixed-width indices (1 char for <=64 colors, 2 for <=4096),
     * falling back to raw per-pixel encoding when the palette would not make the output smaller.
     */
    public static encodePalette(encoded: string[]): { pixels: string; palette?: string } {
        const raw = encoded.join("");
        const indexOf = new Map<string, number>();
        for (const e of encoded) if (!indexOf.has(e)) indexOf.set(e, indexOf.size);

        const colorCount = indexOf.size;
        if (colorCount > Data.PaletteMaxColors) return { pixels: raw };

        const indexWidth = colorCount <= Data.PaletteSingleCharColors ? 1 : 2;
        const palette = [...indexOf.keys()].join("");
        const indices = encoded
            .map((e) => {
                const i = indexOf.get(e)!;
                return indexWidth === 1 ? Data.Base64Chars[i] : Data.Base64Chars[i >> 6] + Data.Base64Chars[i & 63];
            })
            .join("");

        if (palette.length + indices.length >= raw.length) return { pixels: raw };
        return { pixels: indices, palette };
    }

    /** The inverse of `encodePixel`: decodes four (RGB) or five (RGBA) base64 characters at `offset` */
    public static decodePixel(chars: string, offset: number, includeAlpha: boolean): Pixel {
        const c = (i: number): number => {
            const value = Data.Base64Chars.indexOf(chars[offset + i]);
            if (value < 0) throw new Error(`Invalid base64 character "${chars[offset + i]}" at ${offset + i}`);
            return value;
        };
        const [c0, c1, c2, c3] = [c(0), c(1), c(2), c(3)];
        const r = (c0 << 2) | (c1 >> 4);
        const g = ((c1 & 15) << 4) | (c2 >> 2);
        const b = ((c2 & 3) << 6) | c3;
        const a = includeAlpha ? ColorUtils.alphaFromLevel(c(4)) : Data.ChannelMax;
        return [r, g, b, a];
    }

    /** The inverse of `encodePalette` + `encodePixels`: decodes a compiled texture to RGBA bytes */
    public static decodeTexture(entry: TextureEntry): DecodedImage {
        const { width, height, pixels, palette, format } = entry;
        const includeAlpha = format !== "rgb";
        const colorWidth = includeAlpha ? 5 : 4;
        const pixelCount = width * height;
        const rgba = new Uint8Array(pixelCount * Data.ChannelCount);

        let colors: Pixel[] | undefined;
        let indexWidth = colorWidth;
        if (palette !== undefined) {
            if (palette.length % colorWidth !== 0) throw new Error(`Palette length ${palette.length} is not a multiple of ${colorWidth}`);
            colors = [];
            for (let i = 0; i < palette.length; i += colorWidth) colors.push(this.decodePixel(palette, i, includeAlpha));
            indexWidth = colors.length <= Data.PaletteSingleCharColors ? 1 : 2;
        }

        if (pixels.length !== pixelCount * indexWidth) {
            throw new Error(`Expected ${pixelCount * indexWidth} pixel characters for ${width}x${height}, got ${pixels.length}`);
        }

        for (let p = 0; p < pixelCount; p++) {
            const offset = p * indexWidth;
            let pixel: Pixel;
            if (colors) {
                const hi = Data.Base64Chars.indexOf(pixels[offset]);
                const index = indexWidth === 1 ? hi : (hi << 6) | Data.Base64Chars.indexOf(pixels[offset + 1]);
                if (index < 0 || index >= colors.length) throw new Error(`Palette index out of range at pixel ${p}`);
                pixel = colors[index];
            } else {
                pixel = this.decodePixel(pixels, offset, includeAlpha);
            }
            rgba.set(pixel, p * Data.ChannelCount);
        }
        return { rgba, width, height };
    }

    /** The inverse of `ImageCompiler`: decodes a compiled image, whose pixels are stored column by column */
    public static decodeImage({ size, pixels, hasAlpha }: ImageEntry): DecodedImage {
        const stride = hasAlpha ? 5 : 4;
        if (pixels.length !== size * size * stride)
            throw new Error(`Expected ${size * size * stride} pixel characters, got ${pixels.length}`);
        const rgba = new Uint8Array(size * size * Data.ChannelCount);
        for (let x = 0; x < size; x++) {
            for (let y = 0; y < size; y++)
                rgba.set(this.decodePixel(pixels, (x * size + y) * stride, hasAlpha), (y * size + x) * Data.ChannelCount);
        }
        return { rgba, width: size, height: size };
    }

    /** Encodes RGBA bytes as a PNG file's contents */
    public static encodePng({ rgba, width, height }: DecodedImage): Buffer {
        const png = new PNG({ width, height });
        png.data = Buffer.from(rgba);
        return PNG.sync.write(png);
    }

    /** Encodes RGBA bytes as a 32-bit TGA file's contents, top row first, keeping the RGB of fully transparent pixels */
    public static encodeTga({ rgba, width, height }: DecodedImage): Buffer {
        return TGA.createTgaBuffer(width, height, rgba, true);
    }

    /**
     * `image` resized, by nearest neighbour, to the size a unit-block texture had before it was shrunk by `uvScale`, so that
     * sampling it with ordinary 16-pixel UVs reads the same pixels as sampling the original with `uvScale`.
     */
    public static bakeUvScale(image: DecodedImage, uvScale: number): DecodedImage {
        if (!(uvScale > 0) || uvScale === 1) return image;

        const width = Math.max(1, Math.round(image.width / uvScale));
        const height = Math.max(1, Math.round(image.height / uvScale));
        const rgba = new Uint8Array(width * height * Data.ChannelCount);
        for (let y = 0; y < height; y++) {
            const row = Math.min(image.height - 1, Math.floor(((y + 0.5) * image.height) / height));
            for (let x = 0; x < width; x++) {
                const col = Math.min(image.width - 1, Math.floor(((x + 0.5) * image.width) / width));
                rgba.set(ColorUtils.pixelAt(image.rgba, row * image.width + col), (y * width + x) * Data.ChannelCount);
            }
        }
        return { rgba, width, height };
    }

    /** Reads a PNG file; throws when it can't be read */
    public static decodePng(filePath: string): DecodedImage {
        const { width, height, data } = PNG.sync.read(fs.readFileSync(filePath));
        return { rgba: data, width, height };
    }

    /** Reads a TGA file, top row first; throws when it can't be read */
    public static decodeTga(filePath: string): DecodedImage {
        const { width, height, pixels } = new TGA(fs.readFileSync(filePath), { dontFixAlpha: true });
        return { rgba: pixels, width, height };
    }
}
