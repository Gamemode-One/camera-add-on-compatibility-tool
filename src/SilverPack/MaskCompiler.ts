import fs from "fs";
import path from "path";
import sharp from "sharp";
import Data from "../Data.ts";
import Utils from "../Utils.ts";
import type SilverPack from "./SilverPack.ts";
import { type MaskDefinitions, type MaskEntry } from "./Types.ts";

/** Compiles images where only opacity matters (e.g. the cloud map) to 1-bit masks, keeping every pixel instead of resizing like ImageCompiler */
export default class MaskCompiler {
    public static async convert(silverPack: SilverPack): Promise<MaskDefinitions> {
        const output: MaskDefinitions = {};
        for (const [key, relPath] of Object.entries(Data.SilverpackMasks)) {
            const file = this.findSource(silverPack.paths, relPath);
            if (!file) {
                console.warn(`  Warning: mask "${key}" source ${relPath} not found in any silverpack`);
                continue;
            }

            try {
                output[key] = await this.toMask(file);
            } catch (err) {
                Utils.warnSkipped("mask", file, err);
            }
        }
        console.log(`Compiled masks: ${Object.keys(output).length.toLocaleString()}`);
        return output;
    }

    /** Later silverpacks override earlier ones */
    private static findSource(silverPackDirs: string[], relPath: string): string | undefined {
        return silverPackDirs
            .map((dir) => path.join(dir, relPath))
            .filter((file) => fs.existsSync(file))
            .at(-1);
    }

    private static async toMask(file: string): Promise<MaskEntry> {
        const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        const { width, height } = info;

        let bits = "";
        let packed = 0;
        let count = 0;
        for (let i = 0; i < width * height; i++) {
            const opaque = data[i * Data.ChannelCount + 3] >= Data.MaskAlphaThreshold;
            packed |= (opaque ? 1 : 0) << count;
            count++;
            if (count === Data.MaskBitsPerChar) {
                bits += Data.Base64Chars[packed];
                packed = 0;
                count = 0;
            }
        }
        if (count > 0) bits += Data.Base64Chars[packed];

        return { width, height, bits };
    }
}
