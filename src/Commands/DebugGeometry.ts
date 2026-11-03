import path from "path";
import GeometryCompiler from "../SilverPack/GeometryCompiler.ts";
import GeometryDecompiler from "../SilverPack/GeometryDecompiler.ts";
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

        const outputPath = this.outputPath ?? `${this.inputPath.replace(/(\.geo)?\.json$/, "")}.compiled.geo.json`;
        this.writeFile(outputPath, JSON.stringify(GeometryDecompiler.toGeoFile(models), null, 2));
        console.log(`Wrote ${Utils.displayPath(outputPath)}`);
    }
}

await new DebugGeometry().execute();
