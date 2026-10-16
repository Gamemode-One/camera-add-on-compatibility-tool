import fs from "fs";
import path from "path";
import ConvertModels from "../Steps/ConvertModels.ts";
import type { CubeEntry, FaceUV, GeoEntry, Vec3 } from "../Types.ts";

// Inverse of faceMap in ConvertModels.ts
const faceToBedrock: Record<keyof CubeEntry["faces"], string> = {
    South: "north",
    North: "south",
    West: "west",
    East: "east",
    Up: "up",
    Down: "down",
};

const round = (n: number): number => Math.round(n * 10000) / 10000;

/** Recovers `[u0, v0]` (and mirror) if the faces are exactly what ConvertModels.boxUVFaces would produce for this size. */
const scale = (v: Vec3): Vec3 => [round(v[0] * 16), round(v[1] * 16), round(v[2] * 16)];

/** Reverses the X mirroring (flipXVolume/flipXPoint/flipXRotation) and block-unit scaling applied by the converter. */

export default class DebugGeometry {
    private static detectBoxUV(faces: CubeEntry["faces"], [W, H, D]: Vec3): { u0: number; v0: number; mirror: boolean } | null {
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

    private static cubeToBedrock(cube: CubeEntry): Record<string, unknown> {
        const [lo, hi] = cube.volume;
        const origin = scale([-hi[0], lo[1], lo[2]]);
        const max = scale([-lo[0], hi[1], hi[2]]);
        const size: Vec3 = [round(max[0] - origin[0]), round(max[1] - origin[1]), round(max[2] - origin[2])];

        const out: Record<string, unknown> = { origin, size };
        const box = DebugGeometry.detectBoxUV(cube.faces, size);
        if (box) {
            out.uv = [box.u0, box.v0];
            if (box.mirror) out.mirror = true;
        } else {
            const uv: Record<string, { uv: [number, number]; uv_size: [number, number]; uv_rotation?: number }> = {};
            for (const [face, rect] of Object.entries(cube.faces) as [keyof CubeEntry["faces"], FaceUV][]) {
                const [u, v, w, h, rotation] = rect;
                uv[faceToBedrock[face]] = { uv: [u, v], uv_size: [w, h] };
                if (rotation) uv[faceToBedrock[face]].uv_rotation = rotation;
            }
            out.uv = uv;
        }
        if (cube.pivot && cube.rotation) {
            out.pivot = scale([-cube.pivot[0], cube.pivot[1], cube.pivot[2]]);
            out.rotation = [cube.rotation[0], round(-cube.rotation[1]), round(-cube.rotation[2])];
        }
        return out;
    }

    private static geoToBedrock(id: string, geo: GeoEntry) {
        return {
            description: {
                identifier: `geometry.${id}`,
                texture_width: geo.textureWidth,
                texture_height: geo.textureHeight,
            },
            bones: [{ name: "compiled", pivot: [0, 0, 0], cubes: geo.cubes.map(DebugGeometry.cubeToBedrock) }],
        };
    }

    public static main() {
        const [inputArg, outputArg] = process.argv.slice(2);
        if (!inputArg) {
            console.error("Usage: npm run debug-geometry <geometryFile> [outputFile]");
            console.error("  geometryFile: Path to a .geo.json file");
            console.error("  outputFile:   Defaults to <geometryFile name>.compiled.geo.json next to the input");
            process.exit(1);
        }

        const inputPath = path.resolve(inputArg);
        if (!fs.existsSync(inputPath) || !fs.statSync(inputPath).isFile()) {
            console.error(`Error: Geometry file does not exist: ${inputPath}`);
            process.exit(1);
        }

        const outputPath = outputArg ? path.resolve(outputArg) : `${inputPath.replace(/(\.geo)?\.json$/, "")}.compiled.geo.json`;

        const models = ConvertModels.generateModelsFromFiles([inputPath]);
        const ids = Object.keys(models);
        if (ids.length === 0) {
            console.error("Error: No geometries found in file");
            process.exit(1);
        }

        const output = {
            format_version: "1.12.0",
            "minecraft:geometry": ids.map((id) => DebugGeometry.geoToBedrock(id, models[id])),
        };

        fs.mkdirSync(path.dirname(outputPath), { recursive: true });
        fs.writeFileSync(outputPath, JSON.stringify(output, null, 2));
        console.log(`Wrote ${ids.length} geometr${ids.length === 1 ? "y" : "ies"} to ${outputPath}`);
    }
}

DebugGeometry.main();
