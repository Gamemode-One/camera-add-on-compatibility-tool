import fs from "fs";
import path from "path";
import { generateModelsFromFiles } from "../Steps/ConvertModels.ts";
import type { CubeEntry, FaceUV, GeoEntry, Vec3 } from "../Types.ts";

// Inverse of FACE_MAP in ConvertModels.ts
const FACE_TO_BEDROCK: Record<keyof CubeEntry["faces"], string> = {
    South: "north",
    North: "south",
    West: "east",
    East: "west",
    Up: "up",
    Down: "down",
};

const round = (n: number): number => Math.round(n * 10000) / 10000;
const scale = (v: Vec3): Vec3 => [round(v[0] * 16), round(v[1] * 16), round(v[2] * 16)];

/** Reverses the X mirroring (flipXVolume/flipXPoint/flipXRotation) and block-unit scaling applied by the converter. */
function cubeToBedrock(cube: CubeEntry): Record<string, unknown> {
    const [lo, hi] = cube.volume;
    const origin = scale([-hi[0], lo[1], lo[2]]);
    const max = scale([-lo[0], hi[1], hi[2]]);
    const size: Vec3 = [round(max[0] - origin[0]), round(max[1] - origin[1]), round(max[2] - origin[2])];

    const uv: Record<string, { uv: [number, number]; uv_size: [number, number] }> = {};
    for (const [face, rect] of Object.entries(cube.faces) as [keyof CubeEntry["faces"], FaceUV][]) {
        const [u, v, w, h] = rect;
        uv[FACE_TO_BEDROCK[face]] = { uv: [u, v], uv_size: [w, h] };
    }

    const out: Record<string, unknown> = { origin, size, uv };
    if (cube.pivot && cube.rotation) {
        out.pivot = scale([-cube.pivot[0], cube.pivot[1], cube.pivot[2]]);
        out.rotation = [cube.rotation[0], round(-cube.rotation[1]), round(-cube.rotation[2])];
    }
    return out;
}

function geoToBedrock(id: string, geo: GeoEntry) {
    return {
        description: {
            identifier: `geometry.${id}`,
            texture_width: geo.textureWidth,
            texture_height: geo.textureHeight,
        },
        bones: [{ name: "compiled", pivot: [0, 0, 0], cubes: geo.cubes.map(cubeToBedrock) }],
    };
}

function main() {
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

    const outputPath = outputArg
        ? path.resolve(outputArg)
        : inputPath.replace(/(\.geo)?\.json$/, "") + ".compiled.geo.json";

    const models = generateModelsFromFiles([inputPath]);
    const ids = Object.keys(models);
    if (ids.length === 0) {
        console.error("Error: No geometries found in file");
        process.exit(1);
    }

    const output = {
        format_version: "1.12.0",
        "minecraft:geometry": ids.map((id) => geoToBedrock(id, models[id])),
    };

    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, JSON.stringify(output, null, 2));
    console.log(`Wrote ${ids.length} geometr${ids.length === 1 ? "y" : "ies"} to ${outputPath}`);
}

main();
