import js from "@eslint/js";
import tsEslint from "@typescript-eslint/eslint-plugin";
import tsParser from "@typescript-eslint/parser";
import eslintConfigPrettier from "eslint-config-prettier";
import minecraftLinting from "eslint-plugin-minecraft-linting";
import tseslint from "typescript-eslint";

export default [
    eslintConfigPrettier,
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
        files: ["src/**/*.ts"],
        ignores: [".github", "node_modules/*"],
        languageOptions: {
            parser: tsParser,
            parserOptions: {
                ecmaVersion: "latest",
                sourceType: "module",
                project: "./tsconfig.json",
            },
        },
        plugins: {
            tsEslint,
            "minecraft-linting": minecraftLinting,
        },
        rules: {
            ...tsEslint.configs["eslint-recommended"].rules,
            ...tsEslint.configs["recommended"].rules,
            // Disable from recommended
            "no-unused-vars": "off",
            indent: "off",
            "linebreak-style": "off",
            semi: "off",
            "class-methods-use-this": "off",
            "@typescript-eslint/no-loss-of-precision": "off",
            "@typescript-eslint/ban-ts-comment": "off",
            // Eslint
            quotes: ["error", "double", { avoidEscape: true }],
            "no-empty": ["error", { allowEmptyCatch: true }],
            eqeqeq: ["error", "always"],
            "prefer-arrow-callback": "error",
            "prefer-template": "error",
            "no-else-return": "error",
            "no-lonely-if": "error",
            "no-unneeded-ternary": "error",
            "no-useless-return": "error",
            yoda: "error",
            "no-underscore-dangle": "error",
            "no-nested-ternary": "error",
            "no-lone-blocks": "error",
            "require-yield": "error",
            "grouped-accessor-pairs": "error",
            complexity: ["error", { max: 20 }],
            "max-depth": ["error", 4],
            "max-lines": ["error", { max: 400, skipComments: true, skipBlankLines: true }],
            "max-lines-per-function": ["error", { max: 80, skipComments: true, skipBlankLines: true }],
            // TypeScript rules
            "@typescript-eslint/explicit-member-accessibility": "error",
            "@typescript-eslint/no-unused-vars": [
                "error",
                { args: "all", ignoreRestSiblings: true, argsIgnorePattern: "^_" },
            ],
            "@typescript-eslint/no-confusing-non-null-assertion": "error",
            "@typescript-eslint/naming-convention": [
                "error",
                {
                    selector: "class",
                    format: ["PascalCase"],
                    leadingUnderscore: "allow",
                },
                {
                    selector: "classMethod",
                    format: ["camelCase"],
                },
                {
                    selector: "classMethod",
                    modifiers: ["private"],
                    format: ["camelCase", "PascalCase"],
                    leadingUnderscore: "allow",
                },
                {
                    selector: "function",
                    format: ["camelCase"],
                },
                {
                    selector: "variable",
                    format: ["camelCase", "PascalCase"],
                    leadingUnderscore: "allow",
                },
            ],
            "@typescript-eslint/prefer-nullish-coalescing": ["error", { ignoreIfStatements: true }],
            "@typescript-eslint/prefer-optional-chain": "error",
            "@typescript-eslint/array-type": [
                "error",
                {
                    default: "array",
                },
            ],
            "@typescript-eslint/consistent-type-definitions": ["error", "interface"],
            "@typescript-eslint/method-signature-style": ["error", "method"],
            "@typescript-eslint/prefer-for-of": "error",
            "@typescript-eslint/prefer-includes": "error",
            "@typescript-eslint/prefer-string-starts-ends-with": "error",
            "@typescript-eslint/prefer-readonly": "error",
            "@typescript-eslint/prefer-enum-initializers": "error",
            "@typescript-eslint/no-unnecessary-boolean-literal-compare": "error",
            "@typescript-eslint/promise-function-async": "error",
            "@typescript-eslint/adjacent-overload-signatures": "error",
            "@typescript-eslint/consistent-generic-constructors": ["error", "constructor"],
            "@typescript-eslint/consistent-indexed-object-style": ["error", "record"],
            "@typescript-eslint/prefer-function-type": "error",
            "@typescript-eslint/prefer-literal-enum-member": "error",
        },
    },
];
