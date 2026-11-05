import fs from "fs";
import Data from "../Data.ts";
import path from "path";
import Utils from "../Utils.ts";
import ColorReducer from "./ColorReducer.ts";
import PixelCodec, { type DecodedImage } from "./PixelCodec.ts";
import type SilverPack from "./SilverPack.ts";
import type { TextureDefinitions, TextureEntry, TextureFormat } from "./Types.ts";
import type { OptimizedTexture } from "./UvOptimizer.ts";

/** The file formats a silverpack texture can be read from */
export type InputFormat = "png" | "tga";

export interface FoundTexture {
    path: string;
    format: InputFormat;
}

export default class TextureCompiler {
    /**
     * Encodes the textures the silverpack's definitions reference, warning about any that no silverpack has.
     * `optimized` textures are encoded in place of the files on disk.
     */
    public static convert(silverPack: SilverPack, optimized: Record<string, OptimizedTexture> = {}): TextureDefinitions {
        const referenced = silverPack.definitions.referencedTextures();
        const found = new Map<string, FoundTexture>();
        const missing: string[] = [];
        for (const key of referenced) {
            if (Object.hasOwn(optimized, key)) continue;

            const texture = this.findTexture(silverPack.paths, key);
            if (texture) found.set(key, texture);
            else missing.push(key);
        }

        const pngCount = [...found.values()].filter((texture) => texture.format === "png").length;
        const formats = found.size > 0 ? ` (${pngCount.toLocaleString()} png, ${(found.size - pngCount).toLocaleString()} tga)` : "";
        const count = found.size + Object.keys(optimized).length;
        console.log(`Compiling textures: ${count.toLocaleString()} of ${referenced.size.toLocaleString()} referenced${formats}`);
        for (const key of missing) console.warn(`  Warning: texture "${key}" is referenced but not found`);

        const output: TextureDefinitions = {};
        let reducedCount = 0;
        const encode = (key: string, image: DecodedImage, format: InputFormat): void => {
            // In a TGA, alpha is a tint mask rather than transparency
            const reduced = silverPack.config.reduceColors ? ColorReducer.reduce(image, format !== "tga") : image;
            if (reduced !== image) reducedCount++;
            output[key] = this.encodeTexture(reduced, format, silverPack.downscaler.uvScale(key));
        };

        for (const [key, texture] of Object.entries(optimized)) encode(key, texture.image, texture.format);
        for (const [key, texture] of found) {
            const image = this.loadTexture(silverPack, key, texture);
            if (image) encode(key, image, texture.format);
        }

        if (silverPack.config.downscale.length > 0) {
            console.log(`Downscaled: ${silverPack.downscaler.downscaledCount.toLocaleString()} textures`);
        }
        if (silverPack.config.reduceColors) {
            console.log(`Reduced colors: ${reducedCount.toLocaleString()} textures to ${Data.PaletteSingleCharColors} or fewer`);
        }
        return output;
    }

    /** Decodes a texture file to RGBA, downscaled as the silverpack's config says; null when it can't be read */
    public static loadTexture(silverPack: SilverPack, key: string, found: FoundTexture): DecodedImage | null {
        const image = this.readTexture(found);
        // In a TGA, alpha is a tint mask rather than transparency
        return image && silverPack.downscaler.apply(key, image, found.format !== "tga");
    }

    /** Decodes a texture file to RGBA; null when it can't be read */
    public static readTexture(found: FoundTexture): DecodedImage | null {
        try {
            return found.format === "png" ? PixelCodec.decodePng(found.path) : PixelCodec.decodeTga(found.path);
        } catch (err) {
            Utils.warnSkipped("texture", found.path, err);
            return null;
        }
    }

    /** Encodes decoded RGBA pixels as a texture entry, keeping the source's format */
    private static encodeTexture(image: DecodedImage, format: InputFormat, uvScale: number): TextureEntry {
        const { rgba, width, height } = image;
        const hasAlpha = format === "tga" || PixelCodec.hasTransparency(rgba);
        const palette = PixelCodec.encodePalette(PixelCodec.encodePixels(rgba, hasAlpha));

        return {
            pixels: palette.pixels,
            ...(palette.palette === undefined ? {} : { palette: palette.palette }),
            width,
            height,
            format: this.outputFormat(format, hasAlpha),
            uvScale,
        };
    }

    /** The texture file for `key` in the last silverpack that has one, preferring PNG over TGA */
    public static findTexture(silverPackDirs: string[], key: string): FoundTexture | null {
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
