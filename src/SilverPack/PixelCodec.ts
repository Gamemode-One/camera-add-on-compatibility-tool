import fs from "fs";
import { PNG } from "pngjs";
import TGA from "tga";
import Data from "../Data.ts";

/** One pixel's RGBA channels, each a byte (0–255) */
export type Pixel = [r: number, g: number, b: number, a: number];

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
        return rgb + Data.Base64Chars[Math.round((a / Data.ChannelMax) * Data.AlphaMax)];
    }

    /** Every pixel of an image, encoded in order */
    public static encodePixels(rgba: Uint8Array, includeAlpha: boolean): string[] {
        const encoded: string[] = [];
        for (let i = 0; i < rgba.length / Data.ChannelCount; i++) encoded.push(this.encodePixel(this.pixelAt(rgba, i), includeAlpha));
        return encoded;
    }

    /** The pixel at `index` (counting pixels, not bytes) */
    public static pixelAt(rgba: Uint8Array, index: number): Pixel {
        const i = index * Data.ChannelCount;
        return [rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3]];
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
