import fs from "fs";
import path from "path";
import { PNG } from "pngjs";

const gridSize = 32;

const base64Chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export default class ConvertImages {
    private static encodePixel(r: number, g: number, b: number, a: number, includeAlpha: boolean): string {
        const r8 = Math.round(r * 255);
        const g8 = Math.round(g * 255);
        const b8 = Math.round(b * 255);
        const rgb =
            base64Chars[r8 >> 2] +
            base64Chars[((r8 & 3) << 4) | (g8 >> 4)] +
            base64Chars[((g8 & 15) << 2) | (b8 >> 6)] +
            base64Chars[b8 & 63];
        if (!includeAlpha) return rgb;
        return rgb + base64Chars[Math.round(a * 63)];
    }

    private static toPixelGrid(png: PNG, size: number): { size: number; pixels: string; hasAlpha: boolean } {
        const { width: srcWidth, height: srcHeight, data } = png;
        const raw: [number, number, number, number][] = [];
        let hasAlpha = false;

        for (let x = 0; x < size; x++) {
            const srcX = Math.min(Math.floor(((x + 0.5) * srcWidth) / size), srcWidth - 1);
            for (let y = 0; y < size; y++) {
                const srcY = Math.min(Math.floor(((y + 0.5) * srcHeight) / size), srcHeight - 1);
                const i = (srcY * srcWidth + srcX) * 4;
                const a = data[i + 3] / 255;
                if (a < 1) hasAlpha = true;
                raw.push([data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, a]);
            }
        }

        return { size, pixels: raw.map(([r, g, b, a]) => ConvertImages.encodePixel(r, g, b, a, hasAlpha)).join(""), hasAlpha };
    }

    public static generateImages(imagesDir: string): Record<string, { size: number; pixels: string; hasAlpha: boolean }> {
        const output: Record<string, { size: number; pixels: string; hasAlpha: boolean }> = {};

        if (!fs.existsSync(imagesDir)) return output;

        const files = fs.readdirSync(imagesDir, { recursive: true, encoding: "utf-8" }) as string[];
        let count = 0;

        for (const rel of files) {
            if (!rel.endsWith(".png")) continue;
            const key = rel.replace(/\\/g, "/").replace(/\.png$/, "");
            const png = PNG.sync.read(fs.readFileSync(path.join(imagesDir, rel)));
            output[key] = ConvertImages.toPixelGrid(png, gridSize);
            count++;
        }

        console.log(`  [images] ${count} image(s) processed`);
        return output;
    }
}
