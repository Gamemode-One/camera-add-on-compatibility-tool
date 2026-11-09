import fs from "fs";
import path from "path";
import sharp from "sharp";
import Data from "../Data.ts";
import Utils from "../Utils.ts";
import ColorUtils from "./ColorUtils.ts";
import PixelCodec from "./PixelCodec.ts";
import type SilverPack from "./SilverPack.ts";
import { type ImageDefinitions, type ImageEntry } from "./Types.ts";

export default class ImageCompiler {
    /** Converts every silverpack's images; unreadable images are warned about and left out */
    public static async convert(silverPack: SilverPack): Promise<ImageDefinitions> {
        const files = this.findImages(silverPack.paths);
        console.log(`Compiling images: ${files.size.toLocaleString()}`);

        const output: ImageDefinitions = {};
        for (const [key, file] of files) {
            try {
                output[key] = await this.toPixelGrid(file);
            } catch (err) {
                Utils.warnSkipped("image", file, err);
            }
        }
        return output;
    }

    /** Each image file, keyed by its path in the images folder without extension; later silverpacks override earlier ones */
    private static findImages(silverPackDirs: string[]): Map<string, string> {
        const files = new Map<string, string>();
        for (const dir of silverPackDirs) {
            const imagesDir = path.join(dir, Data.SilverpackImagesDir);
            if (!fs.existsSync(imagesDir)) continue;

            for (const file of Utils.walkFiles(imagesDir, (name) => name.toLowerCase().endsWith(Data.PngExtension))) {
                files.set(path.relative(imagesDir, file).replace(/\\/g, "/").slice(0, -Data.PngExtension.length), file);
            }
        }
        return files;
    }

    private static async toPixelGrid(file: string): Promise<ImageEntry> {
        const size = Data.ImageGridSize;
        const rgba = await sharp(file).ensureAlpha().resize(size, size, { fit: "fill", kernel: "nearest" }).raw().toBuffer();
        const hasAlpha = PixelCodec.hasTransparency(rgba);

        // Column by column, as the runtime (AssetUtils.sampleImage) indexes pixels by `col * size + row`
        let pixels = "";
        for (let x = 0; x < size; x++) {
            for (let y = 0; y < size; y++) pixels += PixelCodec.encodePixel(ColorUtils.pixelAt(rgba, y * size + x), hasAlpha);
        }

        return { size, pixels, hasAlpha };
    }
}
