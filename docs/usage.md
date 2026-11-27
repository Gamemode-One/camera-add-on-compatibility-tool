# Usage Guide

## Installation

Clone this repository to your local machine, then install the dependencies by running the following command from the repository root:

```bash
npm install
```

## Step 1: Convert Your Minecraft Pack into a Silverpack

First, convert your Minecraft resource pack (and optionally a behavior pack) into a Silverpack. The `convert-minecraft-pack` script extracts the block and entity assets that are supported by the Camera Add-on. If you provide a behavior pack, it extracts block definitions from it; otherwise, they are extracted from the resource pack. This will not do all the work for you, but it will give you a good starting point.

Run the following command in your terminal:

```bash
npm run convert-minecraft-pack <resourcePackPath> [behaviorPackPath] <outputPath> [--all-assets]
```

**Arguments:**

- `resourcePackPath`: Path to your Minecraft resource pack
- `behaviorPackPath`: (Optional) Path to your Minecraft behavior pack
- `outputPath`: Directory where the Silverpack will be created
- `--all-assets`: (Optional) Copy every texture and model in the resource pack, not just the ones the definitions use

The Silverpack also contains a `config.json` which enables `optimizeUVs` and `reduceColors` to optimize the compiled size. If the output folder already has a `config.json`, it is left unchanged. See [Step 5](#step-5-test-and-refine-your-silverpack) for adjusting it.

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

In the previous step, the tool generated a Silverpack folder based on your resource pack and behavior pack. However, manual adjustments may still be necessary. When converting from a resource pack, the tool generates definitions based on the "default" texture and geometry of an entity. When converting from a behavior pack, the tool extracts blocks from the `minecraft:geometry` and `minecraft:material_instances` components.

If a block or entity has variants (visual changes based on state or properties), you will need to manually define them in the `definitions/blocks.json` and `definitions/entities.json` files in your Silverpack. You will also need to manually copy any assets used by the variants into the Silverpack. See the [Format Guide](./format.md) for detailed information on how to structure these definition files.

You may also need to adjust the pose of your entity models. Because animations are not supported, entities will appear in their default pose.

## Step 3: Compile Your Silverpack to an `.mcfunction` File

Next, you need to compile your Silverpack into a single `.mcfunction` file that can be shipped with your Minecraft add-on.

Run the following command in your terminal:

```bash
npm run compile-to-mcfunction <silverpackPath> <outputPath>
```

**Arguments:**

- `silverpackPath`: Path to the Silverpack directory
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

Once you have a compiled version of your Silverpack, you need to add it to your add-on. The file should be put somewhere in your add-on's `BP/functions` folder. We recommend placing the function inside a namespaced folder to ensure it doesn't conflict with other add-ons a player may have installed (e.g. `BP/functions/studio_name/project_name/silverpack.mcfunction`).

This function must be called every time your add-on loads or reloads. The recommended approach is to call it with the [`/function`](https://minecraft.fandom.com/wiki/Commands/function) command via the Scripting API's [`runCommand`](https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/dimension?view=minecraft-bedrock-stable#runcommand) method.

## Step 5: Test and Refine Your Silverpack

To test your Silverpack, you must add both the Camera Add-on and your add-on to a Minecraft world. Once you are in-game, run `/give @s gm1_ape:camera.item.0` and `/give @s gm1_ape:camera_film_1 64` to give yourself a camera and some film. Then, add the film to the camera and use it to take pictures of your blocks and entities.

If you encounter any issues, refer back to the [Format Guide](./format.md) and adjust your assets and definitions as necessary. Repeat Steps 2–4 until your Silverpack is complete and your entities and blocks are rendered correctly by the camera.

### Adjusting the File Size

You can change the size of the compiled `.mcfunction` by editing the `config.json` in your Silverpack and compiling again. See the [Format Guide](./format.md#configjson) for what each option does, or the [Tips & Tricks](./tips.md#reducing-file-size) page for practical advice.

### Debugging Commands

To help with debugging, you can run the following commands in-game:

- `/gm1_ape:silverpack.log <type> <identifier>`
    - Log the raw JSON of a Silverpack element
    - e.g. `/gm1_ape:silverpack.log blocks minecraft:stone`
- `/gm1_ape:silverpack.debug <type> <identifier>`
    - Debug a block or entity registered in the Silverpack
    - e.g. `/gm1_ape:silverpack.debug block minecraft:stone`

## Alternative: Compile Your Silverpack to JavaScript Blob Files

> [!NOTE]
> This feature is used for internal development only.

If you are working on the Camera Add-on itself, you should use `compile-to-blobs` rather than `compile-to-mcfunction`. This will generate JavaScript blob files that can be imported into the Camera Add-on's codebase.

Run the following command in your terminal:

```bash
npm run compile-to-blobs <silverpackPath> [silverpackPath2] ... [silverpackPathN] <outputPath>
```

**Arguments:**

- `silverpackPath`: Path(s) to the Silverpack directory/directories
    - Note: Later packs take precedence over earlier packs.
- `outputPath`: Directory where blob files will be generated

**Example:**

```bash
npm run compile-to-blobs "./output/silverpack" "./output/blobs"
```
