import Data from "../Data.ts";
import GeometryUtils from "../Geometry/GeometryUtils.ts";
import VecMath from "../Geometry/VecMath.ts";
import type { CubeEntry, Direction, FaceUV, GeoEntry, Vec3 } from "./Types.ts";
import { type VanillaCube, type VanillaFaceUV, type VanillaGeometry } from "../Vanilla/Types.ts";

/** Turns compiled geometries back into Bedrock geometry */
export default class GeometryDecompiler {
    /** Rounding factor for output numbers (10000 = 4 decimal places), or 0 to keep full precision */
    private static precision = 10000;

    /** A Bedrock .geo.json file's contents holding `geometries` */
    public static toGeoFile(geometries: Record<string, GeoEntry>, round = true): object {
        this.precision = round ? 10000 : 0;
        return {
            format_version: Data.DebugGeometryFormatVersion,
            [Data.VanillaGeometryKey]: Object.entries(geometries).map(([id, geo]) => this.geoToBedrock(id, geo)),
        };
    }

    public static geoToBedrock(id: string, geo: GeoEntry): VanillaGeometry {
        return {
            description: {
                identifier: id.startsWith("geometry.") ? id : `geometry.${id}`,
                texture_width: geo.textureWidth,
                texture_height: geo.textureHeight,
            },
            bones: [{ name: "compiled", pivot: [0, 0, 0], cubes: geo.cubes.map((cube) => this.cubeToBedrock(cube)) }],
        };
    }

    private static cubeToBedrock(cube: CubeEntry): VanillaCube {
        const [lo, hi] = cube.volume;
        const origin = this.toPixels([-hi[0], lo[1], lo[2]]);
        const max = this.toPixels([-lo[0], hi[1], hi[2]]);
        const size = VecMath.map(VecMath.sub(max, origin), this.round);

        const out: VanillaCube = { origin, size };
        const box = GeometryUtils.detectBoxUV(cube.faces, size);
        if (box) {
            out.uv = [box.u0, box.v0];
            if (box.mirror) out.mirror = true;
        } else {
            out.uv = this.perFaceUV(cube.faces);
        }
        if (cube.pivot && cube.rotation) {
            out.pivot = this.toPixels([-cube.pivot[0], cube.pivot[1], cube.pivot[2]]);
            out.rotation = [cube.rotation[0], this.round(-cube.rotation[1]), this.round(-cube.rotation[2])];
        }
        return out;
    }

    /** The inverse of `GeometryUtils.perFaceUVToFaces` */
    private static perFaceUV(faces: CubeEntry["faces"]): Partial<Record<Lowercase<Direction>, VanillaFaceUV>> {
        const uv: Partial<Record<Lowercase<Direction>, VanillaFaceUV>> = {};
        for (const [face, rect] of Object.entries(faces) as [Direction, FaceUV][]) {
            const [u, v, w, h, rotation] = rect;
            uv[face.toLowerCase() as Lowercase<Direction>] = {
                uv: [u, v],
                uv_size: [w, h],
                ...(rotation ? { uv_rotation: rotation } : {}),
            };
        }
        return uv;
    }

    private static round(n: number): number {
        const p = GeometryDecompiler.precision;
        return p ? Math.round(n * p) / p : n;
    }

    /** Blocks to geometry pixels, rounded */
    private static toPixels(v: Vec3): Vec3 {
        return VecMath.map(VecMath.scale(v, Data.PixelsPerBlock), GeometryDecompiler.round);
    }
}
