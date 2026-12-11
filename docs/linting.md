# Linting

`bun run lint` runs two linters, one after the other:

1. **oxlint** (`.oxlintrc.json`) runs every rule it implements. It takes about half a second for the whole tree.
2. **ESLint** (`eslint.config.js`) runs only the rules oxlint does not have. `eslint-plugin-oxlint` reads `.oxlintrc.json` and switches off in ESLint every rule that oxlint already runs, so no rule runs twice.

The rule set is the one ESLint ran before oxlint was added: `@tanstack/eslint-config` with the overrides in `eslint.config.js`. No rule was dropped. Each rule moved to oxlint kept its severity and options.

## Mapping

Before the switch, a fixture file was written for each rule. It contained one violation, and for rules with options, a second fixture that must not fire. Both the old ESLint-only config and the new oxlint + ESLint pair were run on these fixtures. For every rule moved to oxlint, the result was the same in both:

- Every rule that the old config reported also fired under the new pair.
- No negative fixture fired.
- `no-delete-var`, `no-with` and `no-nonoctal-decimal-escape` are parse errors in TypeScript modules under both, so they can never be reached.

On the tree itself, both setups lint the same 747 files and report the same ten `no-shadow` warnings. oxlint also found three unsafe optional chains hidden behind `as` casts, which ESLint missed. Those three were fixed.

### Run by oxlint (62 rules)

| group           | rules                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| core (`eslint`) | `for-direction`, `no-async-promise-executor`, `no-case-declarations`, `no-class-assign`, `no-compare-neg-zero`, `no-cond-assign` (`except-parens`), `no-constant-binary-expression`, `no-constant-condition` (`checkLoops: allExceptWhileTrue`), `no-control-regex`, `no-debugger`, `no-delete-var`, `no-dupe-else-if`, `no-duplicate-case`, `no-empty-character-class`, `no-empty-pattern`, `no-empty-static-block`, `no-ex-assign`, `no-extra-boolean-cast`, `no-fallthrough`, `no-global-assign`, `no-invalid-regexp`, `no-irregular-whitespace`, `no-loss-of-precision`, `no-misleading-character-class`, `no-nonoctal-decimal-escape`, `no-regex-spaces`, `no-self-assign`, `no-shadow` (warn, typescript-eslint options), `no-shadow-restricted-names` (`reportGlobalThis: false`), `no-sparse-arrays`, `no-unsafe-finally`, `no-unsafe-optional-chaining`, `no-unused-labels`, `no-unused-private-class-members`, `no-useless-backreference`, `no-useless-catch`, `no-useless-escape`, `no-var`, `no-with`, `prefer-const`, `require-yield`, `use-isnan`, `valid-typeof` |
| `import`        | `consistent-type-specifier-style` (`prefer-top-level`), `first`, `newline-after-import`, `no-commonjs`, `no-duplicates`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `typescript`    | `ban-ts-comment` (`ts-ignore` only with a description), `consistent-type-imports` (`type-imports`), `method-signature-style` (`property`), `no-duplicate-enum-values`, `no-extra-non-null-assertion`, `no-inferrable-types` (`ignoreParameters`), `no-misused-new`, `no-namespace`, `no-non-null-asserted-optional-chain`, `no-unsafe-function-type`, `no-wrapper-object-types`, `prefer-as-const`, `prefer-for-of` (warn), `triple-slash-reference`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

### Still run by ESLint (7 rules)

| rule                                                                   | why it stays in ESLint                                                          |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `@typescript-eslint/no-for-in-array`                                   | needs type information. oxlint's type-aware mode (tsgolint) is still a preview. |
| `@typescript-eslint/no-unnecessary-type-assertion`                     | needs type information (same reason)                                            |
| `@typescript-eslint/no-unnecessary-condition`                          | needs type information, and oxlint lists it under nursery                       |
| `@typescript-eslint/naming-convention` (type parameters `T` / `TName`) | not implemented in oxlint                                                       |
| `@stylistic/spaced-comment`                                            | not implemented in oxlint (stylistic plugin)                                    |
| `node/prefer-node-protocol`                                            | not implemented in oxlint                                                       |
| `no-octal`                                                             | oxlint leaves it to strict-mode parsing. It stays in ESLint so nothing changes. |

The three type-aware rules are what makes ESLint slow: building the TypeScript program takes about 20 of its 21 seconds. Once oxlint's type-aware mode is stable and covers the rest of the table, ESLint, `eslint-plugin-oxlint` and `@tanstack/eslint-config` can be removed.

## Changing rules

- **Adding a rule oxlint supports:** add it to `.oxlintrc.json`. ESLint switches it off by itself.
- **Adding a rule only ESLint has:** add it to `eslint.config.js`, above the `buildFromOxlintConfigFile` line.
- **Inline suppressions:** `// eslint-disable-next-line <rule>` comments still work, because oxlint honours them as well.
