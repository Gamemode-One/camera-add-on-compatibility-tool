import fs from "fs";
import Data from "../Data.ts";
import path from "path";
import Utils from "../Utils.ts";
import PixelCodec, { type DecodedImage } from "./PixelCodec.ts";
import type SilverPack from "./SilverPack.ts";
import type { TextureDefinitions, TextureEntry, TextureFormat } from "./Types.ts";

type InputFormat = "png" | "tga";

interface FoundTexture {
    path: string;
    format: InputFormat;
}

export default class TextureCompiler {
    /** Encodes the textures the silverpack's definitions reference, warning about any that no silverpack has */
    public static convert(silverPack: SilverPack): TextureDefinitions {
        const referenced = silverPack.definitions.referencedTextures();
        const found = new Map<string, FoundTexture>();
        const missing: string[] = [];
        for (const key of referenced) {
            const texture = this.findTexture(silverPack.paths, key);
            if (texture) found.set(key, texture);
            else missing.push(key);
        }

        const pngCount = [...found.values()].filter((texture) => texture.format === "png").length;
        const formats = found.size > 0 ? ` (${pngCount.toLocaleString()} png, ${(found.size - pngCount).toLocaleString()} tga)` : "";
        console.log(`Compiling textures: ${found.size.toLocaleString()} of ${referenced.size.toLocaleString()} referenced${formats}`);
        for (const key of missing) console.warn(`  Warning: texture "${key}" is referenced but not found`);

        const output: TextureDefinitions = {};
        for (const [key, texture] of found) {
            const encoded = this.encodeTexture(texture);
            if (encoded) output[key] = encoded;
        }
        return output;
    }

    /** Encodes a texture file; null when it can't be read */
    private static encodeTexture(found: FoundTexture): TextureEntry | null {
        let image: DecodedImage;
        try {
            image = found.format === "png" ? PixelCodec.decodePng(found.path) : PixelCodec.decodeTga(found.path);
        } catch (err) {
            Utils.warnSkipped("texture", found.path, err);
            return null;
        }

        const { rgba, width, height } = image;
        const hasAlpha = found.format === "tga" || PixelCodec.hasTransparency(rgba);
        const palette = PixelCodec.encodePalette(PixelCodec.encodePixels(rgba, hasAlpha));

        return {
            pixels: palette.pixels,
            ...(palette.palette === undefined ? {} : { palette: palette.palette }),
            width,
            height,
            format: this.outputFormat(found.format, hasAlpha),
            uvScale: 1.0,
        };
    }

    /** The texture file for `key` in the last silverpack that has one, preferring PNG over TGA */
    private static findTexture(silverPackDirs: string[], key: string): FoundTexture | null {
        for (const dir of [...silverPackDirs].reverse()) {
            const pngPath = path.join(dir, `${key}${Data.PngExtension}`);
            if (fs.existsSync(pngPath)) return { path: pngPath, format: "png" };

            const tgaPath = path.join(dir, `${key}${Data.TgaExtension}`);
            if (fs.existsSync(tgaPath)) return { path: tgaPath, format: "tga" };
        }
        return null;
    }

    private static outputFormat(format: InputFormat, hasAlpha: boolean): TextureFormat {
        if (format === "tga") return "tga";
        return hasAlpha ? "rgba" : "rgb";
    }
}
