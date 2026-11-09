import Data from "../Data.ts";
import type { DecodedImage } from "./PixelCodec.ts";

/** One pixel's RGBA channels, each a byte (0–255) */
export type Pixel = [r: number, g: number, b: number, a: number];

/** A color in Oklab (lightness, green-red, blue-yellow), plus alpha from 0 to 1 */
export type Oklab = [l: number, a: number, b: number, alpha: number];

/** Reading pixels from RGBA bytes, the alpha levels compiled textures store, and color spaces */
export default class ColorUtils {
    /** The pixel at `index`, counting pixels rather than bytes */
    public static pixelAt(rgba: Uint8Array, index: number): Pixel {
        const i = index * Data.ChannelCount;
        return [rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3]];
    }

    /** The pixel at `x`, `y`, wrapping around the image's edges as the renderer does */
    public static wrappedPixelAt({ rgba, width, height }: DecodedImage, x: number, y: number): Pixel {
        return this.pixelAt(rgba, this.wrap(y, height) * width + this.wrap(x, width));
    }

    /** The level (0–`Data.AlphaMax`) a compiled texture stores an alpha byte as */
    public static alphaLevel(alpha: number): number {
        return Math.round((alpha / Data.ChannelMax) * Data.AlphaMax);
    }

    /** The alpha byte a compiled texture's alpha level decodes to */
    public static alphaFromLevel(level: number): number {
        return Math.round((level / Data.AlphaMax) * Data.ChannelMax);
    }

    /** A pixel in Oklab, where distance follows how different colors look */
    public static toOklab([r, g, b, a]: Pixel): Oklab {
        const [lr, lg, lb] = [r, g, b].map((channel) => this.toLinear(channel / Data.ChannelMax));
        const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
        const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
        const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
        return [
            0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
            a / Data.ChannelMax,
        ];
    }

    /** Undoes sRGB gamma on a channel from 0 to 1 */
    private static toLinear(channel: number): number {
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    }

    /** `value` folded into `[0, size)` */
    private static wrap(value: number, size: number): number {
        return ((value % size) + size) % size;
    }
}
