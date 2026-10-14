import fs from "fs";
import path from "path";
import { PNG } from "pngjs";
import type { Pixel, Pixels, TextureEntry, TextureFormat } from "../Types.ts";

const base64Chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function encodePixel(pixel: Pixel, includeAlpha: boolean): string {
    const r = Math.round(pixel[0] * 255);
    const g = Math.round(pixel[1] * 255);
    const b = Math.round(pixel[2] * 255);
    const rgb =
        base64Chars[r >> 2] +
        base64Chars[((r & 3) << 4) | (g >> 4)] +
        base64Chars[((g & 15) << 2) | (b >> 6)] +
        base64Chars[b & 63];
    if (!includeAlpha) return rgb;
    return rgb + base64Chars[Math.round((pixel[3] ?? 1) * 63)];
}

/**
 * Encodes pixels as a palette plus fixed-width indices (1 char for <=64 colors, 2 for <=4096),
 * falling back to raw per-pixel encoding when the palette would not make the output smaller.
 */
function encodePalette(encoded: string[]): { pixels: string; palette?: string; colorCount: number } {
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
            return indexWidth === 1 ? base64Chars[i] : base64Chars[i >> 6] + base64Chars[i & 63];
        })
        .join("");

    if (palette.length + indices.length >= raw.length) return { pixels: raw, colorCount };
    return { pixels: indices, palette, colorCount };
}

// ── PNG parsing ───────────────────────────────────────────────────────────────

function parsePng(filePath: string): { pixels: Pixels; width: number; height: number } {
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

// ── TGA parsing ───────────────────────────────────────────────────────────────

function readTgaPixel(buf: Buffer, offset: number, bpp: number): Pixel {
    // TGA stores BGR(A)
    const b = buf[offset] / 255,
        g = buf[offset + 1] / 255,
        r = buf[offset + 2] / 255;
    const a = bpp >= 4 ? buf[offset + 3] / 255 : 1;
    const norm = (v: number) => Math.round(v * 100000) / 100000;
    if (a < 1) return [norm(r), norm(g), norm(b), norm(a)];
    return [norm(r), norm(g), norm(b)];
}

function parseTga(filePath: string): { pixels: Pixels; width: number; height: number } | null {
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
            flatPixels[i] = readTgaPixel(buf, offset + i * bpp, bpp);
        }
    } else {
        // RLE (type 10)
        let i = 0;
        while (i < total) {
            const h = buf[offset++];
            const count = (h & 0x7f) + 1;
            if (h & 0x80) {
                const px = readTgaPixel(buf, offset, bpp);
                offset += bpp;
                for (let j = 0; j < count && i < total; j++, i++) flatPixels[i] = px;
            } else {
                for (let j = 0; j < count && i < total; j++, i++, offset += bpp) {
                    flatPixels[i] = readTgaPixel(buf, offset, bpp);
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

// ── downscaling ───────────────────────────────────────────────────────────────

function downscale(src: Pixels, srcW: number, srcH: number, outW: number, outH: number, format: TextureFormat): Pixels {
    const scaleX = srcW / outW,
        scaleY = srcH / outH;
    const result: Pixels = [];
    for (let ty = 0; ty < outH; ty++) {
        const row: Pixel[] = [];
        for (let tx = 0; tx < outW; tx++) {
            const x0 = tx * scaleX,
                x1 = (tx + 1) * scaleX;
            const y0 = ty * scaleY,
                y1 = (ty + 1) * scaleY;
            let r = 0,
                g = 0,
                b = 0,
                a = 0,
                maxA = 0,
                total = 0;
            let rFlat = 0,
                gFlat = 0,
                bFlat = 0;
            for (let sy = Math.floor(y0); sy < Math.ceil(y1); sy++) {
                for (let sx = Math.floor(x0); sx < Math.ceil(x1); sx++) {
                    const wx = Math.min(sx + 1, x1) - Math.max(sx, x0);
                    const wy = Math.min(sy + 1, y1) - Math.max(sy, y0);
                    const w = wx * wy;
                    const p = src[sy][sx];
                    const alpha = p[3] ?? 1;
                    r += p[0] * alpha * w;
                    g += p[1] * alpha * w;
                    b += p[2] * alpha * w;
                    rFlat += p[0] * w;
                    gFlat += p[1] * w;
                    bFlat += p[2] * w;
                    a += alpha * w;
                    maxA = Math.max(maxA, alpha);
                    total += w;
                }
            }
            const avgA = a / total;
            const alpha = format === "tga" ? avgA : avgA >= 0.5 ? maxA : 0;
            const norm = (v: number) => Math.round(v * 100000) / 100000;
            const [fr, fg, fb] =
                format === "tga"
                    ? [rFlat / total, gFlat / total, bFlat / total]
                    : [avgA > 0 ? r / a : 0, avgA > 0 ? g / a : 0, avgA > 0 ? b / a : 0];
            row.push([norm(fr), norm(fg), norm(fb), norm(alpha)]);
        }
        result.push(row);
    }
    return result;
}

// ── main export ───────────────────────────────────────────────────────────────

/** Find a matching texture file across multiple directories; later directories override earlier ones. */
function findTexture(dirs: string[], key: string): { path: string; format: TextureFormat } | null {
    for (const dir of [...dirs].reverse()) {
        const pngPath = path.join(dir, key + ".png");
        if (fs.existsSync(pngPath)) return { path: pngPath, format: "png" };
        const tgaPath = path.join(dir, key + ".tga");
        if (fs.existsSync(tgaPath)) return { path: tgaPath, format: "tga" };
    }
    return null;
}

export function generateTextures(texturesDirs: string[], textureKeys?: string[]): Record<string, TextureEntry> {
    const output: Record<string, TextureEntry> = {};
    let processed = 0,
        missing = 0;
    const largePalettes: { key: string; colorCount: number; palette: boolean }[] = [];

    // If no specific keys provided, discover all textures in the directories
    let keysToProcess: string[] = textureKeys || [];
    if (!textureKeys) {
        const keySet = new Set<string>();
        for (const dir of texturesDirs) {
            if (!fs.existsSync(dir)) continue;
            for (const file of fs.readdirSync(dir)) {
                if (file.endsWith(".png") || file.endsWith(".tga")) {
                    keySet.add(file.replace(/\.(png|tga)$/, ""));
                }
            }
        }
        keysToProcess = Array.from(keySet);
    }

    for (const key of keysToProcess) {
        const found = findTexture(texturesDirs, key);
        if (!found) {
            missing++;
            continue;
        }

        const { format } = found;
        const parsed = format === "png" ? parsePng(found.path) : parseTga(found.path);

        if (!format || !parsed) {
            missing++;
            continue;
        }

        const { pixels, width, height } = parsed;
        const hasAlpha = format === "tga" || pixels.some((row) => row.some((p) => (p[3] ?? 1) < 1));
        const outFormat: TextureFormat = format === "tga" ? "tga" : hasAlpha ? "rgba" : "rgb";
        const encoded = pixels.flat().map((p) => encodePixel(p, hasAlpha));
        const { colorCount, ...encodedPixels } = encodePalette(encoded);
        if (colorCount >= 64) largePalettes.push({ key, colorCount, palette: encodedPixels.palette !== undefined });
        output[key] = {
            ...encodedPixels,
            width,
            height,
            format: outFormat,
            uvScale: 1.0,
        };
        processed++;
    }

    if (missing > 0) console.warn(`  [textures] ${missing} file(s) not found in textures/`);
    console.log(`  [textures] ${processed} processed`);
    if (largePalettes.length > 0) {
        console.log(`  [textures] ${largePalettes.length} texture(s) with 64+ colors:`);
        for (const { key, colorCount, palette } of largePalettes.sort((a, b) => b.colorCount - a.colorCount)) {
            console.log(`    ${key}: ${colorCount} colors (${palette ? "palette" : "raw"})`);
        }
    }
    return output;
}
