import fs from "fs";
import { PNG } from "pngjs";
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

    private static readTgaPixel(buf: Buffer, offset: number, bpp: number): Pixel {
        // TGA stores BGR(A)
        const b = buf[offset] / 255,
            g = buf[offset + 1] / 255,
            r = buf[offset + 2] / 255;
        const a = bpp >= 4 ? buf[offset + 3] / 255 : 1;
        const norm = (v: number) => Math.round(v * 100000) / 100000;
        if (a < 1) return [norm(r), norm(g), norm(b), norm(a)];
        return [norm(r), norm(g), norm(b)];
    }

    /** Reads an uncompressed or RLE TGA file into rows of 0–1 float pixels, top row first; null when the file isn't a supported TGA */
    public static decodeTga(filePath: string): { pixels: Pixels; width: number; height: number } | null {
        const buf = fs.readFileSync(filePath);
        if (buf.length < 18) return null;

        const idLen = buf[0];
        const cmType = buf[1];
        const imgType = buf[2];
        const width = buf.readUInt16LE(12);
        const height = buf.readUInt16LE(14);
        const bpp = buf[16] >> 3;
        const imgDesc = buf[17];

        if ((imgType !== 2 && imgType !== 10) || bpp < 3 || bpp > 4) return null;

        let offset = 18 + idLen;
        if (cmType === 1) offset += buf.readUInt16LE(5) * Math.ceil(buf[7] / 8);

        const total = width * height;
        const flatPixels: Pixel[] = new Array(total);

        if (imgType === 2) {
            for (let i = 0; i < total; i++) {
                flatPixels[i] = PixelCodec.readTgaPixel(buf, offset + i * bpp, bpp);
            }
        } else {
            // RLE (type 10)
            let i = 0;
            while (i < total) {
                const h = buf[offset++];
                const count = (h & 0x7f) + 1;
                if (h & 0x80) {
                    const px = PixelCodec.readTgaPixel(buf, offset, bpp);
                    offset += bpp;
                    for (let j = 0; j < count && i < total; j++, i++) flatPixels[i] = px;
                } else {
                    for (let j = 0; j < count && i < total; j++, i++, offset += bpp) {
                        flatPixels[i] = PixelCodec.readTgaPixel(buf, offset, bpp);
                    }
                }
            }
        }

        const topToBottom = (imgDesc & 0x20) !== 0;
        const rows: Pixels = [];
        for (let y = 0; y < height; y++) {
            const srcY = topToBottom ? y : height - 1 - y;
            rows.push(flatPixels.slice(srcY * width, (srcY + 1) * width));
        }

        return { pixels: rows, width, height };
    }
}
