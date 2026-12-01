# Tips & Tricks

## Introduction

While the [Usage Guide](./usage.md) covers the logistics of creating a Silverpack for your add-on, this companion guide covers common challenges you might face and how to solve them.

Depending on your add-on, some work might be required to make sure every entity and block is rendered correctly. Entities must use the correct geometry, texture, and variants. Blocks offer more customization, so you can get them right in all of their states.

## Testing

### Reloading Your Silverpack

After recompiling your Silverpack, run `/reload` in-game to load the changes. You don't need to run `/reload all`.

### Debug Commands

The Camera Add-on includes several commands to help you check what your Silverpack has registered:

| Command                                           | Description                                                                    |
| ------------------------------------------------- | ------------------------------------------------------------------------------ |
| `/gm1_ape:silverpack.debug <type> <identifier>`   | Shows the geometry and texture defined for a block or entity.                  |
| `/gm1_ape:silverpack.log <type> <identifier>`     | Logs the raw JSON definition of a block, entity, geometry, image, or texture.  |
| `/gm1_ape:silverpack.missing <type> <identifier>` | Logs any missing definitions for a block, entity, geometry, image, or texture. |
| `/gm1_ape:raycast`                                | Logs the block you are looking at.                                             |

### Photographing Mobs

Mobs that wander around are hard to photograph consistently. We have to suggestions to hold them in place:

- **Command block:** Run the following in a repeating command block, replacing `ID` with the entity's identifier:

```
/execute as @e[type=ID,c=1] at @s run tp @s ~~~ 0 0
```

- **Behavior pack:** Use a test behavior pack that removes your entities' AI.

## General & Entity Rendering

### Geometry and Textures

Your Silverpack contains geometries and textures which the camera uses to render entities and blocks. However, it doesn't support everything a resource pack does.

There are no render controllers or animation controllers. Entities render essentially as they appear in Blockbench. They can't reference multiple geometries or textures, or switch between them dynamically. If your block or entity references multiple textures, you must combine them into a single texture atlas.

Bone visibility is ignored, so delete any bones that should be invisible.

### Variants

You can add variants of an entity by defining their data in `definitions/entities.json`. If your entity has many variants, consider which ones are essential.

For example, at launch, the Camera Add-on renders only a villager's biome variant. We chose not to render profession or rank, to limit the number of permutations.

## Block Rendering

### Block Geometry

Blocks work similarly to entities, but they have some additional challenges.

Most importantly, your block geometry won't render correctly if it extends beyond the block's selection box. Either increase the size of the selection box, or create a smaller geometry.

Blocks with custom geometries work much the same way as entities do. However, if your block is a unit cube, you can assign a different texture to each face instead of merging them into one atlas:

```json
    "minecraft:grass_block": {
        "type": "unit",
        "textures": {
            "Up": "textures/blocks/grass_top",
            "North": "textures/blocks/grass_side",
            "South": "textures/blocks/grass_side",
            "West": "textures/blocks/grass_side",
            "East": "textures/blocks/grass_side",
            "Down": "textures/blocks/dirt"
        }
    }
```

### Block Textures

If your block has biome tinting, ensure you set `tint_method` in the block's `minecraft:map_color` component.

By default, if your block uses a `.tga` file, the alpha channel is treated as biome tint strength. If you want the alpha channel to be treated as transparency, add `"preserveAlpha": true`.

### Block Variants

You can add variants for your blocks using their state data. If your blocks use any of the following properties, Silverpack automatically adds a variant for every direction:

- `minecraft:cardinal_direction`
- `minecraft:facing_direction`
- `minecraft:vertical_half`
- `minecraft:block_face`
- `minecraft:direction`
- `minecraft:weirdo_direction`
- `minecraft:ground_sign_direction`
- `minecraft:rotation`
- `minecraft:pillar_axis`
- `minecraft:orientation`
- `minecraft:torch_facing_direction`
- `minecraft:portal_axis`

If you aren't using any of these properties, or your block rotates incorrectly, add a variant for each rotation manually.

## Reducing File Size

To make your add-on compatible with the Camera Add-on, you need to ship the generated Silverpack `.mcfunction` file with it. However, since the Silverpack contains copies of many of the assets in your resource pack, it can noticeably increase your add-on's file size.

A few options in your Silverpack's `config.json` can reduce this automatically. Edit them, then compile your Silverpack again. These options only affect the compiled output and never modify your source files. See the [Format Guide](./format.md#configjson) for details on each option.

If you enable `reduceColors`, each texture is limited to 64 colors, using an optimized palette where needed. This enables a more efficient compression format.

If you enable `optimizeUVs`, your textures are packed as compactly as possible, and the geometries that use them are updated to match the new UV map. Textures that share a geometry with other textures are skipped. If the geometry is small, consider duplicating it so each texture can be optimized.

For a cruder approach, you can also use `downscale` to reduce the resolution of your textures. This lowers in-game render quality, but because camera photos are low resolution, the difference may be unnoticeable.

There are also some manual ways to reduce file size. If you have complex geometries, it might be worth simplifying them. If multiple models use the same texture, point them all to the same path instead of including a copy for each. As mentioned above, you could also reduce the number of [variants](#variants) you support.
