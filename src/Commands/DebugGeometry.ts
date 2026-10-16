import fs from "fs";
import path from "path";
import ConvertModels from "../Steps/ConvertModels.ts";
import type { CubeEntry, FaceUV, GeoEntry, Vec3 } from "../Types.ts";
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

    public async run(): Promise<void> {
        this.requirePath(this.inputPath, "Geometry file", "file");

        const models = ConvertModels.generateModelsFromFiles([this.inputPath]);
        const ids = Object.keys(models);
        if (ids.length === 0) this.fail("Error: No geometries found in file");

        const output = {
            format_version: "1.12.0",
            "minecraft:geometry": ids.map((id) => this.geoToBedrock(id, models[id])),
        };

        const outputPath = this.outputPath ?? `${this.inputPath.replace(/(\.geo)?\.json$/, "")}.compiled.geo.json`;
        fs.mkdirSync(path.dirname(outputPath), { recursive: true });
        fs.writeFileSync(outputPath, JSON.stringify(output, null, 2));

        console.log(`Done at ${Utils.now()}.`);
    }

    private geoToBedrock(id: string, geo: GeoEntry) {
        return {
            description: {
                identifier: `geometry.${id}`,
                texture_width: geo.textureWidth,
                texture_height: geo.textureHeight,
            },
            bones: [{ name: "compiled", pivot: [0, 0, 0], cubes: geo.cubes.map((cube) => this.cubeToBedrock(cube)) }],
        };
    }

    private cubeToBedrock(cube: CubeEntry): Record<string, unknown> {
        const [lo, hi] = cube.volume;
        const origin = DebugGeometry.scale([-hi[0], lo[1], lo[2]]);
        const max = DebugGeometry.scale([-lo[0], hi[1], hi[2]]);
        const size: Vec3 = [
            DebugGeometry.round(max[0] - origin[0]),
            DebugGeometry.round(max[1] - origin[1]),
            DebugGeometry.round(max[2] - origin[2]),
        ];

        const out: Record<string, unknown> = { origin, size };
        const box = this.detectBoxUV(cube.faces, size);
        if (box) {
            out.uv = [box.u0, box.v0];
            if (box.mirror) out.mirror = true;
        } else {
            out.uv = this.perFaceUV(cube.faces);
        }
        if (cube.pivot && cube.rotation) {
            out.pivot = DebugGeometry.scale([-cube.pivot[0], cube.pivot[1], cube.pivot[2]]);
            out.rotation = [cube.rotation[0], DebugGeometry.round(-cube.rotation[1]), DebugGeometry.round(-cube.rotation[2])];
        }
        return out;
    }

    private perFaceUV(
        faces: CubeEntry["faces"]
    ): Record<string, { uv: [number, number]; uv_size: [number, number]; uv_rotation?: number }> {
        const uv: Record<string, { uv: [number, number]; uv_size: [number, number]; uv_rotation?: number }> = {};
        for (const [face, rect] of Object.entries(faces) as [keyof CubeEntry["faces"], FaceUV][]) {
            const [u, v, w, h, rotation] = rect;
            const bedrockFace = Utils.directionToBedrock[face];
            uv[bedrockFace] = { uv: [u, v], uv_size: [w, h] };
            if (rotation) uv[bedrockFace].uv_rotation = rotation;
        }
        return uv;
    }

    /** Recovers `[u0, v0]` (and mirror) if the faces are exactly what ConvertModels.boxUVFaces would produce for this size. */
    private detectBoxUV(faces: CubeEntry["faces"], [W, H, D]: Vec3): { u0: number; v0: number; mirror: boolean } | null {
        const up = faces.Up;
        if (!up) return null;

        const mirror = up[2] < 0;
        const u0 = up[0] - D - (mirror ? W : 0);
        const v0 = up[1];

        const expected = ConvertModels.boxUVFaces(u0, v0, W, H, D, mirror);
        const keys = Object.keys(expected) as (keyof CubeEntry["faces"])[];
        const matches =
            keys.length === Object.keys(faces).length &&
            keys.every((k) => {
                const a = expected[k];
                const b = faces[k];
                return !!a && !!b && a.every((n, i) => Math.abs((n ?? 0) - (b[i] ?? 0)) < 1e-3);
            });
        return matches ? { u0, v0, mirror } : null;
    }

    public static round(n: number): number {
        return Math.round(n * 10000) / 10000;
    }

    public static scale(v: Vec3): Vec3 {
        return [DebugGeometry.round(v[0] * 16), DebugGeometry.round(v[1] * 16), DebugGeometry.round(v[2] * 16)];
    }
}

await new DebugGeometry().run();
