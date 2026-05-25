## How to

This n8n community node validates input data using JSON Schemas.

Visit <https://ajv.js.org/> or <https://json-schema.org/> to learn how to describe your validation rules in JSON Schemas.

### Handling validation failures

By default the node throws when an item fails validation, stopping the
workflow. Enable the **Use Error Output** toggle to expose a second `Invalid`
output instead. Items that fail validation are sent there as:

```json
{
  "...original item fields...": "...",
  "error": {
    "message": "Invalid data",
    "errors": [
      {
        "instancePath": "",
        "keyword": "required",
        "params": { "missingProperty": "foo" },
        "message": "must have required property 'foo'"
      }
    ]
  }
}
```

The `error.errors` array is the raw Ajv `ErrorObject[]`, so downstream nodes
can inspect `instancePath`, `keyword`, `params`, `message`, etc. and react
without bouncing the failure into a separate error-handling workflow.

Schema-compile errors (e.g. the JSON Schema itself is malformed) always
throw, regardless of the toggle.

## Library development

### Changing the supported Node version

- Files to be changed
  - .nvmrc
  - Dockerfile.dev
  - package.json
    - `engine` field
    - `@types/node` version
  - tsconfig.base.json
  - .github/workflows/main.yml and other CI config files
- delete all `node_modules` directories and `package-lock.json` files
- run `npm run install`
