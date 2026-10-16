import fs from "fs";
import path from "path";
import sharp from "sharp";
import PixelCodec from "../Helpers/PixelCodec.ts";
import type SilverPack from "../SilverPack.ts";
import { type ImageEntry } from "../Types.ts";

const gridSize = 32;

export default class ConvertImages {
    public static async convert(silverPack: SilverPack): Promise<Record<string, ImageEntry>> {
        const output: Record<string, ImageEntry> = {};
        for (const dir of silverPack.paths) Object.assign(output, await ConvertImages.readImagesDir(path.join(dir, "images")));
        return output;
    }

    private static async readImagesDir(imagesDir: string): Promise<Record<string, ImageEntry>> {
        const output: Record<string, ImageEntry> = {};
        if (!fs.existsSync(imagesDir)) return output;

        const files = fs.readdirSync(imagesDir, { recursive: true, encoding: "utf-8" }) as string[];
        for (const rel of files) {
            if (!rel.endsWith(".png")) continue;
            const key = rel.replace(/\\/g, "/").replace(/\.png$/, "");
            output[key] = await ConvertImages.toPixelGrid(path.join(imagesDir, rel));
        }
        return output;
    }

    /**
     * Scales the image to a square grid with nearest-neighbour sampling, then encodes it column by column.
     * Colour and alpha are resized separately, because sharp premultiplies alpha and can shift the colours of partly transparent pixels.
     */
    private static async toPixelGrid(file: string): Promise<ImageEntry> {
        const scale = { fit: "fill", kernel: "nearest" } as const;
        const [colour, alpha] = await Promise.all([
            sharp(file).removeAlpha().resize(gridSize, gridSize, scale).raw().toBuffer(),
            sharp(file).ensureAlpha().extractChannel(3).resize(gridSize, gridSize, scale).raw().toBuffer(),
        ]);

        const raw: [number, number, number, number][] = [];
        let hasAlpha = false;
        for (let x = 0; x < gridSize; x++) {
            for (let y = 0; y < gridSize; y++) {
                const a = alpha[y * gridSize + x] / 255;
                if (a < 1) hasAlpha = true;
                const i = (y * gridSize + x) * 3;
                raw.push([colour[i] / 255, colour[i + 1] / 255, colour[i + 2] / 255, a]);
            }
        }

        return { size: gridSize, pixels: raw.map((pixel) => PixelCodec.encodePixel(pixel, hasAlpha)).join(""), hasAlpha };
    }
}
