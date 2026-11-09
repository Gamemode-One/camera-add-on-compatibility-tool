# Usage Guide

## Installation

Before using the tool, you must install the dependencies.

Run the following command in your terminal:

```bash
npm install
```

## Step 1: Convert Your Minecraft Pack into a Silverpack

To begin, you need to convert your Minecraft resource pack (and optionally a behavior pack) into a Silverpack. The `convert-minecraft-pack` script extracts the relevant block and entity assets that are supported by the Camera Add-on. If you provide a behavior pack, it will extract block definitions from it, otherwise block definitions will be extracted from the resource pack. This will not do all the work for you, but it will give you a good starting point.

Run the following command in your terminal:

```bash
npm run convert-minecraft-pack <resource-pack-path> [behavior-pack-path] <output-path> [--all-assets]
```

**Arguments:**

- `resource-pack-path`: Path to your Minecraft resource pack
- `behavior-pack-path`: (Optional) Path to your Minecraft behavior pack
- `output-path`: Directory where the Silverpack will be created
- `--all-assets`: (Optional) Copy every texture and model in the resource pack, not just the ones the definitions use

The Silverpack also gets a `config.json` that turns on `optimizeUVs` and `reduceColors` to keep the compiled file small. If the output folder already has a `config.json`, it is left as it is. See [Step 5](#step-5-test-and-refine-your-silverpack) for adjusting it.

**Examples:**

With resource pack only:

```bash
npm run convert-minecraft-pack "./my_resource_pack" "./output/silverpack"
```

With both resource pack and behavior pack:

```bash
npm run convert-minecraft-pack "./my_resource_pack" "./my_behavior_pack" "./output/silverpack"
```

## Step 2: Manually Adjust Silverpack

In the previous step, the tool generated a Silverpack based on your resource pack and behavior pack. However, manual adjustments may still be necessary. When converting from a resource pack, it generates definitions based on the "default" texture and geometry of an entity. When converting from a behavior pack, it extracts blocks from the `minecraft:geometry` and `minecraft:material_instances` components.

If a block or entity has variants (visual changes based on state or properties), you will need to manually define them in `definitions/blocks.json` and `definitions/entities.json` files in your Silverpack. You will also need to manually copy the assets used by the variants into the Silverpack.

You can reference the [Format Guide](./format.md) for detailed information on how to structure these definition files.

You may also need to adjust the pose of your entity models. Because animations are not supported, entities will appear in their default pose, which may appear awkward

## Step 3: Compile Your Silverpack to an `.mcfunction` File

Next, you need to compile your Silverpack into a single `.mcfunction` file that can be shipped with your Minecraft add-on.

Run the following command in your terminal:

```bash
npm run compile-to-mcfunction <silverpackPath> <outputPath>
```

**Arguments:**

- `silverpackPath`: Path to silverpack directory
- `outputPath`: Output file path (`.mcfunction`) or directory (will create `output.mcfunction`)

**Example:**

```bash
npm run compile-to-mcfunction "./output/silverpack" "./output/blobs.mcfunction"
```

Or specify a directory:

```bash
npm run compile-to-mcfunction "./output/silverpack" "./output/"
```

## Step 4: Add the `.mcfunction` to Your Add-on

Once you have a compiled version of your Silverpack, you need to add it to your addon. The file should be put somewhere in your addons `BP/functions` folder. It is recommended you place the function inside a namespaced folder to ensure it doesn't conflict with other addons a player may have installed (e.g. `BP/functions/studio_name/project_name/silverpack.mcfunction`).

This function must be run every time your addon loads or reloads. The recommended approach is to call it with the [`/function`](https://minecraft.fandom.com/wiki/Commands/function) command via the Scripting API’s [`runCommand`](https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/dimension?view=minecraft-bedrock-stable#runcommand) method.

## Step 5: Test and Refine your Silverpack

To test your Silverpack, you must add both the Camera add-on and your add-on to a Minecraft world. Once you are in-game, run `/give @s gm1_ape:camera.item.0` and `/give @s gm1_ape:camera_film_1 64` to give yourself a camera and some film. Then, add the film to the camera and use it to take pictures of your blocks and entities.

If you encounter any issues, refer back to the Silverpack format guide and adjust your assets and definitions as necessary. Repeat the compilation steps until your Silverpack is complete and your entities and blocks are rendered correctly by the camera.

### Adjusting the File Size

You can change the size of the compiled `.mcfunction` by editing the `config.json` in your Silverpack and compiling again. It turns on `optimizeUVs` and `reduceColors` by default. Add `downscale` rules to shrink large textures further, or turn an option off if it changes how something looks. See the [Format Guide](./format.md#configjson) for what each option does.

### Debugging Commands

To help with debugging, you can run the following command in-game:

- `/gm1_ape:silverpack.log <type> <identifier>`
    - Log raw JSON of a silverpack element
    - e.g. `/gm1_ape:silverpack.log blocks minecraft:stone`
- `/gm1_ape:silverpack.debug <type> <identifier>`
    - Debug a block or entity registered in silverpack
    - e.g. `/gm1_ape:silverpack.debug block minecraft:stone`

---

## Alternative: Compile Your Silverpack to JavaScript Blob Files

> [!NOTE]
> This feature is used for internal development only

If you are working on the Camera Add-on itself, you should use `compile-to-blobs` rather than `compile-to-mcfunction`. This will generate JavaScript blob files that can be imported into the Camera Add-on's codebase.

Run the following command in your terminal:

```bash
npm run compile-to-blobs <silverpackPath> [silverpackPath2] ... [silverpackPathN] <outputPath>
```

**Arguments:**

- `silverpackPath`: Path(s) to silverpack directory/directories
    - Note: Later packs take precedence over earlier packs.
- `outputPath`: Directory where blob files will be generated

**Example:**

```bash
npm run compile-to-blobs "./output/silverpack" "./output/blobs"
```
