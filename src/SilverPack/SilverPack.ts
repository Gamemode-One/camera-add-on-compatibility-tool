import fs from "fs";
import path from "path";
import Data from "../Data.ts";
import Utils from "../Utils.ts";

import Definitions from "./Definitions.ts";
import { type CompiledPack, type DownscaleRule, type SilverPackConfig } from "./Types.ts";
import TextureDownscaler from "./TextureDownscaler.ts";
import GeometryCompiler from "./GeometryCompiler.ts";
import TextureCompiler from "./TextureCompiler.ts";
import ImageCompiler from "./ImageCompiler.ts";
import MaskCompiler from "./MaskCompiler.ts";
import UvOptimizer, { type OptimizedAssets } from "./UvOptimizer.ts";

export default class SilverPack {
    public readonly paths: string[];
    public readonly definitions: Definitions;
    public readonly config: SilverPackConfig;
    public readonly downscaler: TextureDownscaler;

    public get isEmpty(): boolean {
        return this.definitions.isEmpty;
    }

    public get modelsDirs(): string[] {
        return this.paths.map((p) => path.join(p, Data.SilverpackModelsDir)).filter((p) => fs.existsSync(p));
    }

    private constructor(paths: string[], definitions: Definitions, config: SilverPackConfig) {
        this.paths = paths;
        this.definitions = definitions;
        this.config = config;
        this.downscaler = new TextureDownscaler(config.downscale, definitions);
    }

    public static load(paths: string[]): SilverPack {
        console.log(`Loading ${paths.length} silverpacks`);
        paths.forEach((p, i) => {
            const note = paths.length > 1 && i === paths.length - 1 ? " (later packs override earlier ones)" : "";
            console.log(`  ${Utils.displayPath(p)}${note}`);
        });

        const definitions = Definitions.load(paths);
        console.log(`Definitions: ${definitions.describe()}`);

        const config = this.loadConfig(paths);
        console.log(
            `Config: optimizeUVs ${config.optimizeUVs}, reduceColors ${config.reduceColors}, downscale ${JSON.stringify(config.downscale)}`
        );
        return new SilverPack(paths, definitions, config);
    }

    public async compile(): Promise<CompiledPack> {
        const raw = GeometryCompiler.parse(this);
        const optimized: OptimizedAssets = this.config.optimizeUVs
            ? UvOptimizer.optimizeSilverPack(this, raw)
            : { geometries: {}, textures: {} };

        // In registration order: assets before the blocks and entities that use them
        return {
            geometries: GeometryCompiler.convert(this, { ...raw, ...optimized.geometries }),
            textures: TextureCompiler.convert(this, optimized.textures),
            images: await ImageCompiler.convert(this),
            masks: await MaskCompiler.convert(this),
            blocks: this.definitions.blocks,
            entities: this.definitions.entitiesWithoutType(),
        };
    }

    /** Each config option's check, and what its value must be when the check fails */
    private static readonly configOptions: Record<keyof SilverPackConfig, { isValid(value: unknown): boolean; expected: string }> = {
        optimizeUVs: { isValid: (value) => typeof value === "boolean", expected: "true or false" },
        reduceColors: { isValid: (value) => typeof value === "boolean", expected: "true or false" },
        downscale: {
            isValid: (value) => SilverPack.isDownscaleRules(value),
            expected: 'a list of rules with a positive minHeight and a factor of 1 or more, e.g. [{ "minHeight": 32, "factor": 2 }]',
        },
    };

    /** Merges each silverpack's optional config file over the defaults; later paths override earlier ones. Like definitions, a file that can't be parsed is an error */
    private static loadConfig(paths: string[]): SilverPackConfig {
        const config: SilverPackConfig = { optimizeUVs: false, reduceColors: false, downscale: [] };
        for (const dir of paths) {
            const configPath = path.join(dir, Data.SilverpackConfigFile);
            if (!fs.existsSync(configPath)) continue;

            const options = Utils.readJsonc<Record<string, unknown>>(configPath);
            for (const [key, value] of Object.entries(options)) this.applyOption(config, key, value, configPath);
        }
        return config;
    }

    /** Sets one option from a config file, warning about an unknown option and throwing on a value it can't take */
    private static applyOption(config: SilverPackConfig, key: string, value: unknown, configPath: string): void {
        if (!Object.hasOwn(this.configOptions, key)) {
            console.warn(`  Warning: unknown option "${key}" in ${Utils.displayPath(configPath)}`);
            return;
        }

        const option = this.configOptions[key as keyof SilverPackConfig];
        if (!option.isValid(value)) throw new Error(`Option "${key}" in ${Utils.displayPath(configPath)} must be ${option.expected}`);
        Object.assign(config, { [key]: value });
    }

    private static isDownscaleRules(value: unknown): value is DownscaleRule[] {
        if (!Array.isArray(value)) return false;
        return value.every((rule: Partial<DownscaleRule> | null) => {
            const { minHeight, factor } = rule ?? {};
            return typeof minHeight === "number" && minHeight > 0 && typeof factor === "number" && factor >= 1;
        });
    }
}
