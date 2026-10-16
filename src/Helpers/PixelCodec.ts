import fs from "fs";
import { PNG } from "pngjs";
import TGA from "tga";
import type { Pixel, Pixels } from "../Types.ts";

/** Converts between image files and the pixel data that the blob files store */
export default class PixelCodec {
    private static readonly base64Chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

    /**
     * Encodes a pixel as four base64 characters of RGB, plus one of alpha when `includeAlpha` is set.
     * Channels are 0–1 floats; alpha defaults to opaque when absent.
     */
    public static encodePixel(pixel: Pixel, includeAlpha: boolean): string {
        const r = Math.round(pixel[0] * 255);
        const g = Math.round(pixel[1] * 255);
        const b = Math.round(pixel[2] * 255);
        const rgb =
            PixelCodec.base64Chars[r >> 2] +
            PixelCodec.base64Chars[((r & 3) << 4) | (g >> 4)] +
            PixelCodec.base64Chars[((g & 15) << 2) | (b >> 6)] +
            PixelCodec.base64Chars[b & 63];
        if (!includeAlpha) return rgb;
        return rgb + PixelCodec.base64Chars[Math.round((pixel[3] ?? 1) * 63)];
    }

    /**
     * Encodes pixels as a palette plus fixed-width indices (1 char for <=64 colors, 2 for <=4096),
     * falling back to raw per-pixel encoding when the palette would not make the output smaller.
     */
    public static encodePalette(encoded: string[]): { pixels: string; palette?: string; colorCount: number } {
        const raw = encoded.join("");
        const indexOf = new Map<string, number>();
        for (const e of encoded) if (!indexOf.has(e)) indexOf.set(e, indexOf.size);

        const colorCount = indexOf.size;
        if (colorCount > 4096) return { pixels: raw, colorCount };

        const indexWidth = colorCount <= 64 ? 1 : 2;
        const palette = [...indexOf.keys()].join("");
        const indices = encoded
            .map((e) => {
                const i = indexOf.get(e)!;
                return indexWidth === 1 ? PixelCodec.base64Chars[i] : PixelCodec.base64Chars[i >> 6] + PixelCodec.base64Chars[i & 63];
            })
            .join("");

        if (palette.length + indices.length >= raw.length) return { pixels: raw, colorCount };
        return { pixels: indices, palette, colorCount };
    }

    /** Reads a PNG file into rows of 0–1 float pixels; alpha is only kept where the pixel is not fully opaque */
    public static decodePng(filePath: string): { pixels: Pixels; width: number; height: number } {
        const png = PNG.sync.read(fs.readFileSync(filePath));
        const { width, height, data } = png;
        const rows: Pixels = [];

        for (let y = 0; y < height; y++) {
            const row: Pixel[] = [];
            for (let x = 0; x < width; x++) {
                const i = (y * width + x) * 4;
                const a = Math.round((data[i + 3] / 255) * 100000) / 100000;
                let pixel: Pixel;
                if (a < 1) {
                    pixel = [
                        Math.round((data[i] / 255) * 100000) / 100000,
                        Math.round((data[i + 1] / 255) * 100000) / 100000,
                        Math.round((data[i + 2] / 255) * 100000) / 100000,
                        a,
                    ];
                } else {
                    pixel = [
                        Math.round((data[i] / 255) * 100000) / 100000,
                        Math.round((data[i + 1] / 255) * 100000) / 100000,
                        Math.round((data[i + 2] / 255) * 100000) / 100000,
                    ];
                }
                row.push(pixel);
            }
            rows.push(row);
        }
        return { pixels: rows, width, height };
    }

    /** Reads a TGA file into rows of 0–1 float pixels, top row first; null when it can't be read */
    public static decodeTga(filePath: string): { pixels: Pixels; width: number; height: number } | null {
        let tga: TGA;
        try {
            tga = new TGA(fs.readFileSync(filePath), { dontFixAlpha: true });
        } catch {
            return null;
        }

        const { width, height, pixels } = tga;
        const rows: Pixels = [];
        for (let y = 0; y < height; y++) {
            const row: Pixel[] = [];
            for (let x = 0; x < width; x++) row.push(PixelCodec.tgaPixel(pixels, (y * width + x) * 4));
            rows.push(row);
        }
        return { pixels: rows, width, height };
    }

    private static tgaPixel(pixels: Uint8Array, i: number): Pixel {
        const norm = (v: number) => Math.round(v * 100000) / 100000;
        const r = norm(pixels[i] / 255);
        const g = norm(pixels[i + 1] / 255);
        const b = norm(pixels[i + 2] / 255);
        const a = pixels[i + 3] / 255;
        return a < 1 ? [r, g, b, norm(a)] : [r, g, b];
    }
}
