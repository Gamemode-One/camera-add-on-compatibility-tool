import path from "path";
import Data from "../Data.ts";
import GeometryUtils from "../Geometry/GeometryUtils.ts";
import VecMath from "../Geometry/VecMath.ts";
import GeometryCompiler from "../SilverPack/GeometryCompiler.ts";
import type { CubeEntry, Direction, FaceUV, GeoEntry, Vec3 } from "../SilverPack/Types.ts";
import { type VanillaCube, type VanillaFaceUV, type VanillaGeometry } from "../Vanilla/Types.ts";
import Utils from "../Utils.ts";
import Command from "./Command.ts";

export default class DebugGeometry extends Command {
    private readonly inputPath: string;
    private readonly outputPath: string | undefined;

    public constructor() {
        super({
            usage: [
                "Usage: npm run debug-geometry <geometryFile> [outputFile]",
                "  geometryFile: Path to a .geo.json file",
                "  outputFile:   Defaults to <geometryFile name>.compiled.geo.json next to the input",
            ],
            minPositional: 1,
        });
        this.inputPath = path.resolve(this.positional[0]);
        this.outputPath = this.positional[1] ? path.resolve(this.positional[1]) : undefined;
    }

    protected async run(): Promise<void> {
        this.requirePath(this.inputPath, "Geometry file", "file");
        console.log(`Reading ${Utils.displayPath(this.inputPath)}`);

        const models = GeometryCompiler.generateModelsFromFiles([this.inputPath]);
        const ids = Object.keys(models);
        if (ids.length === 0) this.fail("Error: No geometries found in file");

        console.log(`Found ${ids.length.toLocaleString()} geometries`);

        const output = {
            format_version: Data.DebugGeometryFormatVersion,
            [Data.VanillaGeometryKey]: ids.map((id) => this.geoToBedrock(id, models[id])),
        };
        const outputPath = this.outputPath ?? `${this.inputPath.replace(/(\.geo)?\.json$/, "")}.compiled.geo.json`;
        this.writeFile(outputPath, JSON.stringify(output, null, 2));
        console.log(`Wrote ${Utils.displayPath(outputPath)}`);
    }

    private geoToBedrock(id: string, geo: GeoEntry): VanillaGeometry {
        return {
            description: {
                identifier: `geometry.${id}`,
                texture_width: geo.textureWidth,
                texture_height: geo.textureHeight,
            },
            bones: [{ name: "compiled", pivot: [0, 0, 0], cubes: geo.cubes.map((cube) => this.cubeToBedrock(cube)) }],
        };
    }

    private cubeToBedrock(cube: CubeEntry): VanillaCube {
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
    private perFaceUV(faces: CubeEntry["faces"]): Partial<Record<Lowercase<Direction>, VanillaFaceUV>> {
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

    private round(n: number): number {
        return Math.round(n * 10000) / 10000;
    }

    /** Blocks to geometry pixels, rounded */
    private toPixels(v: Vec3): Vec3 {
        return VecMath.map(VecMath.scale(v, Data.PixelsPerBlock), this.round);
    }
}

await new DebugGeometry().execute();
