import fs from "fs";
import path from "path";
import Data from "../Data.ts";
import Utils from "../Utils.ts";

import Definitions from "./Definitions.ts";
import { type CompiledPack } from "./Types.ts";
import GeometryCompiler from "./GeometryCompiler.ts";
import TextureCompiler from "./TextureCompiler.ts";
import ImageCompiler from "./ImageCompiler.ts";
import UvOptimizer from "./UvOptimizer.ts";

export default class SilverPack {
    public readonly paths: string[];
    public readonly definitions: Definitions;

    public get isEmpty(): boolean {
        return this.definitions.isEmpty;
    }

    public get modelsDirs(): string[] {
        return this.paths.map((p) => path.join(p, Data.SilverpackModelsDir)).filter((p) => fs.existsSync(p));
    }

    private constructor(paths: string[], definitions: Definitions) {
        this.paths = paths;
        this.definitions = definitions;
    }

    public static load(paths: string[]): SilverPack {
        console.log(`Loading ${paths.length} silverpacks`);
        paths.forEach((p, i) => {
            const note = paths.length > 1 && i === paths.length - 1 ? " (later packs override earlier ones)" : "";
            console.log(`  ${Utils.displayPath(p)}${note}`);
        });

        const definitions = Definitions.load(paths);
        console.log(`Definitions: ${definitions.describe()}`);
        return new SilverPack(paths, definitions);
    }

    public async compile(): Promise<CompiledPack> {
        const raw = GeometryCompiler.parse(this);
        const optimized = UvOptimizer.optimizeSilverPack(this, raw);

        // In registration order: assets before the blocks and entities that use them
        return {
            geometries: GeometryCompiler.convert(this, { ...raw, ...optimized.geometries }),
            textures: TextureCompiler.convert(this, optimized.textures),
            images: await ImageCompiler.convert(this),
            blocks: this.definitions.blocks,
            entities: this.definitions.entitiesWithoutType(),
        };
    }
}
