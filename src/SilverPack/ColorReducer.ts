import Data from "../Data.ts";
import type { DecodedImage } from "./PixelCodec.ts";

/** One distinct color of an image, as compiled textures can tell colors apart */
interface Swatch {
    key: number;
    rgba: [number, number, number, number];
    /** Oklab lightness, green-red and blue-yellow, then alpha */
    position: Position;
    count: number;
}

type Position = [number, number, number, number];

/** Swatches that will share one palette color */
interface Cluster {
    swatches: Swatch[];
    weight: number;
    mean: Position;
    nearest: Cluster | null;
    nearestCost: number;
}

/** Reduces an image to the colors that best represent it, so its compiled palette indices stay one character wide */
export default class ColorReducer {
    /** Stands for every fully transparent color, since no real color's key is negative */
    private static readonly invisibleKey = -1;

    /**
     * `image` with at most `Data.PaletteSingleCharColors` colors, all taken from the image; the same object when it already fits.
     * With `alphaIsTransparency`, fully transparent pixels can't be seen, so they share one color that nothing else merges into.
     */
    public static reduce(image: DecodedImage, alphaIsTransparency: boolean): DecodedImage {
        const limit = Data.PaletteSingleCharColors;
        if (this.countColors(image) <= limit) return image;

        const swatches = this.collectSwatches(image, alphaIsTransparency);
        const invisible = alphaIsTransparency ? swatches.get(this.invisibleKey) : undefined;
        const visible = [...swatches.values()].filter((swatch) => swatch !== invisible);
        const replacements = new Map<number, Swatch>();
        if (invisible) replacements.set(invisible.key, invisible);

        for (const cluster of this.cluster(visible, invisible ? limit - 1 : limit)) {
            const representative = this.representative(cluster);
            for (const swatch of cluster.swatches) replacements.set(swatch.key, representative);
        }

        const rgba = new Uint8Array(image.rgba.length);
        for (let i = 0; i < rgba.length; i += Data.ChannelCount) {
            const key = this.keyAt(image.rgba, i, alphaIsTransparency);
            rgba.set((replacements.get(key) as Swatch).rgba, i);
        }
        return { rgba, width: image.width, height: image.height };
    }

    private static countColors({ rgba }: DecodedImage): number {
        const colors = new Set<number>();
        for (let i = 0; i < rgba.length; i += Data.ChannelCount) colors.add(this.keyAt(rgba, i, false));
        return colors.size;
    }

    /** Identifies a color by its RGB and encoded alpha level, since alphas within a level compile to the same color */
    private static keyAt(rgba: Uint8Array, i: number, alphaIsTransparency: boolean): number {
        const level = Math.round((rgba[i + 3] / Data.ChannelMax) * Data.AlphaMax);
        if (alphaIsTransparency && level === 0) return this.invisibleKey;
        return ((rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2]) * (Data.AlphaMax + 1) + level;
    }

    private static collectSwatches({ rgba }: DecodedImage, alphaIsTransparency: boolean): Map<number, Swatch> {
        const swatches = new Map<number, Swatch>();
        for (let i = 0; i < rgba.length; i += Data.ChannelCount) {
            const key = this.keyAt(rgba, i, alphaIsTransparency);
            const swatch = swatches.get(key);
            if (swatch) {
                swatch.count++;
                continue;
            }

            const color: Swatch["rgba"] = key === this.invisibleKey ? [0, 0, 0, 0] : [rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3]];
            swatches.set(key, { key, rgba: color, position: this.toPosition(color), count: 1 });
        }
        return swatches;
    }

    /**
     * Merges swatches until at most `limit` clusters remain, always the pair whose merge changes the image least (Ward's
     * method). Counts are damped so a large area of near-identical shades can't crowd out a small, distinct detail.
     */
    private static cluster(swatches: Swatch[], limit: number): Cluster[] {
        const clusters = this.initialClusters(swatches);
        for (const cluster of clusters) this.findNearest(cluster, clusters);

        while (clusters.length > limit) {
            let merged = clusters[0];
            for (const cluster of clusters) if (cluster.nearestCost < merged.nearestCost) merged = cluster;

            const absorbed = merged.nearest as Cluster;
            this.merge(merged, absorbed);
            clusters.splice(clusters.indexOf(absorbed), 1);

            this.findNearest(merged, clusters);
            for (const cluster of clusters) {
                if (cluster === merged) continue;
                if (cluster.nearest === merged || cluster.nearest === absorbed) {
                    this.findNearest(cluster, clusters);
                    continue;
                }

                const cost = this.mergeCost(cluster, merged);
                if (cost < cluster.nearestCost) {
                    cluster.nearest = merged;
                    cluster.nearestCost = cost;
                }
            }
        }
        return clusters;
    }

    /** One cluster per swatch, or per coarser color when an image has too many swatches to compare them all */
    private static initialClusters(swatches: Swatch[]): Cluster[] {
        for (let shift = 0; ; shift++) {
            const groups = new Map<number, Swatch[]>();
            for (const swatch of swatches) {
                const [r, g, b, a] = swatch.rgba;
                const group = ((r >> shift) << 24) + ((g >> shift) << 16) + ((b >> shift) << 8) + (a >> shift);
                const members = groups.get(group);
                if (members) members.push(swatch);
                else groups.set(group, [swatch]);
            }
            if (groups.size <= Data.ColorReducerMaxClusters) return [...groups.values()].map((members) => this.newCluster(members));
        }
    }

    private static newCluster(swatches: Swatch[]): Cluster {
        const weights = swatches.map((swatch) => Math.sqrt(swatch.count));
        const weight = weights.reduce((sum, w) => sum + w, 0);
        const mean = [0, 1, 2, 3].map((axis) => swatches.reduce((sum, swatch, i) => sum + swatch.position[axis] * weights[i], 0) / weight);
        return { swatches, weight, mean: mean as Position, nearest: null, nearestCost: Infinity };
    }

    private static merge(into: Cluster, from: Cluster): void {
        const weight = into.weight + from.weight;
        into.mean = into.mean.map((n, axis) => (n * into.weight + from.mean[axis] * from.weight) / weight) as Position;
        into.weight = weight;
        into.swatches.push(...from.swatches);
    }

    private static findNearest(cluster: Cluster, clusters: Cluster[]): void {
        cluster.nearest = null;
        cluster.nearestCost = Infinity;
        for (const other of clusters) {
            if (other === cluster) continue;
            const cost = this.mergeCost(cluster, other);
            if (cost < cluster.nearestCost) {
                cluster.nearest = other;
                cluster.nearestCost = cost;
            }
        }
    }

    private static mergeCost(a: Cluster, b: Cluster): number {
        return ((a.weight * b.weight) / (a.weight + b.weight)) * this.distanceSquared(a.mean, b.mean);
    }

    private static distanceSquared(a: Position, b: Position): number {
        return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2 + (a[3] - b[3]) ** 2;
    }

    /** The cluster's color closest to its mean, so the palette only holds colors the image already has */
    private static representative(cluster: Cluster): Swatch {
        let best = cluster.swatches[0];
        for (const swatch of cluster.swatches) {
            if (this.distanceSquared(swatch.position, cluster.mean) < this.distanceSquared(best.position, cluster.mean)) best = swatch;
        }
        return best;
    }

    /** A color's position in Oklab, where distance follows how different colors look, plus alpha from 0 to 1 */
    private static toPosition([r, g, b, a]: Swatch["rgba"]): Position {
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
}
