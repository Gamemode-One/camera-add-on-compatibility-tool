import fs from "fs";
import path from "path";
import PixelCodec from "../Helpers/PixelCodec.ts";
import type SilverPack from "../SilverPack.ts";
import type { Pixels, TextureEntry, TextureFormat } from "../Types.ts";

type SourceFormat = "png" | "tga";

interface FoundTexture {
    path: string;
    format: SourceFormat;
}

export default class ConvertTextures {
    public static convert(silverPack: SilverPack): Record<string, TextureEntry> {
        const output: Record<string, TextureEntry> = {};
        for (const key of silverPack.getReferencedTextures()) {
            const texture = this.encodeTexture(silverPack.paths, key);
            if (texture) output[key] = texture;
        }
        return output;
    }

    private static encodeTexture(texturesDirs: string[], key: string): TextureEntry | null {
        const found = this.findTexture(texturesDirs, key);
        if (!found) return null;

        const parsed = found.format === "png" ? PixelCodec.decodePng(found.path) : PixelCodec.decodeTga(found.path);
        if (!parsed) return null;

        const { pixels, width, height } = parsed;
        const hasAlpha = this.hasAlpha(found.format, pixels);
        const encoded = pixels.flat().map((p) => PixelCodec.encodePixel(p, hasAlpha));
        const palette = PixelCodec.encodePalette(encoded);

        return {
            pixels: palette.pixels,
            ...(palette.palette === undefined ? {} : { palette: palette.palette }),
            width,
            height,
            format: this.outputFormat(found.format, hasAlpha),
            uvScale: 1.0,
        };
    }

    private static findTexture(dirs: string[], key: string): FoundTexture | null {
        for (const dir of [...dirs].reverse()) {
            const pngPath = path.join(dir, `${key}.png`);
            if (fs.existsSync(pngPath)) return { path: pngPath, format: "png" };

            const tgaPath = path.join(dir, `${key}.tga`);
            if (fs.existsSync(tgaPath)) return { path: tgaPath, format: "tga" };
        }
        return null;
    }

    private static hasAlpha(format: SourceFormat, pixels: Pixels): boolean {
        return format === "tga" || pixels.some((row) => row.some((p) => (p[3] ?? 1) < 1));
    }

    private static outputFormat(format: SourceFormat, hasAlpha: boolean): TextureFormat {
        if (format === "tga") return "tga";
        return hasAlpha ? "rgba" : "rgb";
    }
}
