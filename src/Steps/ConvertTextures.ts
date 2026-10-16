import fs from "fs";
import path from "path";
import type { TextureEntry, TextureFormat } from "../Types.ts";
import PixelCodec from "../Helpers/PixelCodec.ts";

export default class ConvertTextures {
    /** Find a matching texture file across multiple directories; later directories override earlier ones. */
    private static findTexture(dirs: string[], key: string): { path: string; format: "png" | "tga" } | null {
        for (const dir of [...dirs].reverse()) {
            const pngPath = path.join(dir, `${key}.png`);
            if (fs.existsSync(pngPath)) return { path: pngPath, format: "png" };
            const tgaPath = path.join(dir, `${key}.tga`);
            if (fs.existsSync(tgaPath)) return { path: tgaPath, format: "tga" };
        }
        return null;
    }

    /** Keeps TGA as-is (it stores alpha); PNG is stored as RGBA only when some pixel is not fully opaque */
    private static outputFormat(format: "png" | "tga", hasAlpha: boolean): TextureFormat {
        if (format === "tga") return "tga";
        return hasAlpha ? "rgba" : "rgb";
    }

    public static generateTextures(texturesDirs: string[], textureKeys?: string[]): Record<string, TextureEntry> {
        const output: Record<string, TextureEntry> = {};
        let processed = 0,
            missing = 0;
        const largePalettes: { key: string; colorCount: number; palette: boolean }[] = [];

        // If no specific keys provided, discover all textures in the directories
        let keysToProcess: string[] = textureKeys ?? [];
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
            const found = ConvertTextures.findTexture(texturesDirs, key);
            if (!found) {
                missing++;
                continue;
            }

            const { format } = found;
            const parsed = format === "png" ? PixelCodec.decodePng(found.path) : PixelCodec.decodeTga(found.path);

            if (!parsed) {
                missing++;
                continue;
            }

            const { pixels, width, height } = parsed;
            const hasAlpha = format === "tga" || pixels.some((row) => row.some((p) => (p[3] ?? 1) < 1));
            const outFormat = ConvertTextures.outputFormat(format, hasAlpha);
            const encoded = pixels.flat().map((p) => PixelCodec.encodePixel(p, hasAlpha));
            const { colorCount, ...encodedPixels } = PixelCodec.encodePalette(encoded);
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
}
