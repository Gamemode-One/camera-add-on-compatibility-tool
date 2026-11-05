# Silverpack Format

A silverpack is a standardized intermediate format used by Gamemode One's Camera Add-on to represent blocks, entities, textures, geometries, and images from Minecraft resource packs.

## Directory Structure

```
silverpack/
├── config.json         # Optional compile settings
├── definitions/
│   ├── blocks.json     # Block definitions (Custom JSON format)
│   └── entities.json   # Entity definitions (Custom JSON format)
├── models/             # Geometry files (Minecraft JSON format)
├── textures/           # Texture files (PNG or TGA)
└── images/             # Image assets (PNG)
```

## config.json

An optional file that turns on extra steps when the silverpack is compiled. The source files are never changed.

```json
{
    "optimizeUVs": true,
    "reduceColors": true
}
```

| Property       | Type    | Default | Description                                                |
| -------------- | ------- | ------- | ---------------------------------------------------------- |
| `optimizeUVs`  | boolean | `false` | Packs each geometry's textures down to the pixels it uses  |
| `reduceColors` | boolean | `false` | Limits each texture to 64 colors, chosen from that texture |
| `downscale`    | array   | `[]`    | Shrinks textures based on their height                     |

An option that is left out uses its default. When compiling several silverpacks together, each option takes its value from the last silverpack that sets it.

`downscale` is a list of rules. Each shrinks textures of `minHeight` pixels or taller by `factor`, and a texture uses the rule with the highest `minHeight` it reaches. With the rules below, textures under 32 pixels tall are unchanged, textures from 32 to 127 pixels tall are halved, and taller ones shrink to a quarter. A texture used by both models and unit blocks isn't shrunk.

```json
{
    "downscale": [
        { "minHeight": 32, "factor": 2 },
        { "minHeight": 128, "factor": 4 }
    ]
}
```

Use `downscale` with `optimizeUVs` when models have thin faces. `optimizeUVs` shrinks each face on its own, so a face always keeps its own pixels. Otherwise the whole texture is shrunk at once, which can make thin faces show the wrong pixels or disappear.

## definitions/blocks.json

The blocks definition file contains all block entries with their rendering properties.

### Supported Features

- **Geometry**: Custom 3D models (`.geo.json`)
- **Textures**: Single or per-face mapped textures
- **Variants**: Different models and textures per variant

### Unsupported Features

- **Flipbooks**
- **Materials**
- **Particles**

### Structure

```json
{
    "block_identifier": {/* block entry */},
    "block_identifier[properties]": {/* block variant */}
}
```

Block identifiers follow the Minecraft format:

- Base blocks: `minecraft:stone`, `minecraft:dirt`
- With properties: `minecraft:acacia_door[upper_block_bit=true]`

### Keys

#### Common

| Property        | Type    | Description                                            |
| --------------- | ------- | ------------------------------------------------------ |
| `type`          | string  | Either `"unit"` or `"model"`                           |
| `isUncentered`  | boolean | Whether block is not centered (e.g., flowers)          |
| `preserveAlpha` | boolean | Whether to preserve transparency for TGA files         |
| `rotation`      | object  | Overrides how the block's states rotate it (see below) |

##### Rotation override

By default a block is rotated using the built-in state mapping. `rotation` replaces that mapping for this block: `key` is the block state to read, and `values` maps each state value to `[x, y, z]` degrees. If the state's value isn't listed, the block is not rotated.

```json
"rotation": {
    "key": "minecraft:cardinal_direction",
    "values": { "north": [0, 180, 0], "east": [0, 270, 0], "south": [0, 0, 0], "west": [0, 90, 0] }
}
```

#### Type: "unit"

Used for simple textured blocks without a specific geometry model.

| Property   | Type             | Description                         |
| ---------- | ---------------- | ----------------------------------- |
| `type`     | string           | `"unit"`                            |
| `texture`  | string           | Path to single texture              |
| `textures` | string \| object | Single texture or per-face textures |

#### Type: "model"

Used for blocks with specific geometry models.

| Property   | Type   | Description         |
| ---------- | ------ | ------------------- |
| `type`     | string | `"model"`           |
| `geometry` | string | Geometry identifier |
| `texture`  | string | Path to texture     |

### Examples

**(Unit) Single Texture Example:**

```json
{
    "minecraft:barrier": {
        "type": "unit",
        "textures": "textures/blocks/empty"
    }
}
```

**(Unit) Face Textures Example:**

```json
{
    "minecraft:brown_mushroom_block[huge_mushroom_bits=1]": {
        "type": "unit",
        "textures": {
            "Up": "textures/blocks/mushroom_block_skin_brown",
            "North": "textures/blocks/mushroom_block_skin_brown",
            "South": "textures/blocks/mushroom_block_inside",
            "West": "textures/blocks/mushroom_block_skin_brown",
            "East": "textures/blocks/mushroom_block_inside",
            "Down": "textures/blocks/mushroom_block_inside"
        }
    }
}
```

**(Model) Example:**

```json
{
    "minecraft:activator_rail[rail_direction=0,rail_data_bit=false]": {
        "type": "model",
        "texture": "textures/blocks/rail_activator",
        "geometry": "geometry.rail.north_south"
    }
}
```

## definitions/entities.json

The entities definition file contains all entity entries with their rendering properties.

### Supported Features

- **Geometry**: Entities can have a single geometry model
- **Texture**: Entities can have a single texture
- **Variants**: You can change the model / texture based on the entity state

### Unsupported Features

- **Animations**
- **Materials**
- **Particles**

### Structure

```json
{
    "entity_identifier": {/* entity entry */},
    "entity_identifier[properties]": {/* entity variant */}
}
```

Entity identifiers follow the Minecraft format:

- Base entities: `minecraft:cow`, `minecraft:chicken`
- With custom properties: `gm1_ape:example[gm1_ape:type=custom_type]`
- With hardcoded filters: `minecraft:cow[climate_variant=cold,is_baby=true]`
    - `variant`
    - `mark_variant`
    - `climate_variant`
    - `oxidation_level`
    - `color`
    - `color2`
    - `skin_id`
    - `is_baby`
    - `is_chested`
    - `is_charged`
    - `is_ignited`
    - `is_saddled`
    - `is_shaking`
    - `is_sheared`
    - `is_tamed`

### Keys

| Property   | Type   | Description          |
| ---------- | ------ | -------------------- |
| `geometry` | string | Geometry identifier  |
| `texture`  | string | Path to texture file |

### Examples

**Simple Entity:**

```json
{
    "minecraft:allay": {}
}
```

**Entity with Geometry and Texture:**

```json
{
    "minecraft:cow": {
        "geometry": "geometry.gm1_ape.cow",
        "texture": "textures/entity/cow/cow"
    },
    "minecraft:cow[climate_variant=cold,is_baby=true]": {
        "geometry": "geometry.cow.baby",
        "texture": "textures/entity/cow/cow_cold_baby"
    }
}
```

**Entity with Texture Variants:**

```json
{
    "minecraft:sheep[is_baby=false,is_sheared=false,color=0]": {
        "geometry": "geometry.gm1_ape.sheep",
        "texture": "textures/entity/sheep/sheep_white"
    },
    "minecraft:sheep[is_baby=false,is_sheared=false,color=1]": {
        "geometry": "geometry.gm1_ape.sheep",
        "texture": "textures/entity/sheep/sheep_orange"
    }
}
```

## models/

The `models/` directory contains Minecraft JSON geometry files.

## textures/

The `textures/` directory contains texture files referenced in the definitions.
These can be in PNG or TGA format.

## images/

> [!NOTE]
> This feature is used for internal development only

The `images/` directory contains additional image assets, typically PNG files.
