import { IExecuteFunctions } from "n8n-core";
import {
  IDataObject,
  INodeExecutionData,
  INodeType,
  INodeTypeDescription,
  NodeApiError,
  NodeOperationError,
} from "n8n-workflow";
import Ajv, { Schema } from "ajv";

export class DataValidation implements INodeType {
  description: INodeTypeDescription = {
    displayName: "Data Validation",
    name: "dataValidation",
    group: ["transform"],
    version: 1,
    description: "Validate input data before continuing the workflow",
    defaults: {
      name: "Data Validation",
      color: "#000000",
    },
    inputs: ["main"],
    // When `useErrorOutput` is false (default) the node has a single "main"
    // output and throws on validation failure — matching previous behaviour.
    // When toggled on it exposes a second "Invalid" output so validation
    // failures can be handled inside the workflow. Expression-driven outputs
    // are evaluated by modern n8n at workflow-edit time; the cast is needed
    // because the n8n-workflow typing pinned here predates this feature.
    outputs:
      `={{ $parameter["useErrorOutput"] === true ? [{ type: "main", displayName: "Valid" }, { type: "main", displayName: "Invalid" }] : [{ type: "main" }] }}` as unknown as string[],
    properties: [
      {
        displayName: "JSON Schema",
        name: "jsonSchema",
        type: "json",
        typeOptions: {
          alwaysOpenEditWindow: true,
        },
        default: JSON.stringify(
          {
            type: "object",
            properties: {
              foo: { type: "integer" },
              bar: { type: "string" },
            },
            required: ["foo"],
            additionalProperties: false,
          },
          undefined,
          2
        ),
        placeholder: "",
        // eslint-disable-next-line n8n-nodes-base/node-param-description-miscased-json
        description:
          "Visit https://ajv.js.org/ or https://json-schema.org/ to learn how to describe your validation rules in JSON Schemas",
      },
      {
        displayName: "Use Error Output",
        name: "useErrorOutput",
        type: "boolean",
        default: false,
        description:
          "Whether to route items that fail validation to a second 'Invalid' output (carrying the original item plus an `error` object with the Ajv errors) instead of throwing and stopping the workflow. Schema-compile failures still throw.",
      },
    ],
  };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const items = this.getInputData();
    const validItems: INodeExecutionData[] = [];
    const invalidItems: INodeExecutionData[] = [];

    const jsonSchemaString = this.getNodeParameter("jsonSchema", 0);
    const useErrorOutput =
      this.getNodeParameter("useErrorOutput", 0, false) === true;

    if (typeof jsonSchemaString !== "string") {
      throw new NodeOperationError(this.getNode(), "Invalid JSON Schema");
    }

    let jsonSchema: Schema;

    try {
      jsonSchema = JSON.parse(jsonSchemaString) as Schema;
    } catch (err) {
      throw new NodeOperationError(this.getNode(), "Invalid JSON Schema");
    }

    const ajv = new Ajv();
    let validate: ReturnType<typeof ajv["compile"]>;

    try {
      validate = ajv.compile(jsonSchema);
    } catch (err) {
      throw new NodeOperationError(this.getNode(), "Invalid JSON Schema");
    }

    for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
      const item = items[itemIndex]!;

      const json: IDataObject = item.json;

      const valid = validate(json);

      if (!valid) {
        if (useErrorOutput) {
          const errorJson: IDataObject = Object.assign({}, json, {
            error: {
              message: "Invalid data",
              errors: validate.errors,
            },
          });
          invalidItems.push({
            json: errorJson,
            pairedItem: {
              item: itemIndex,
            },
          });
          continue;
        }

        throw new NodeApiError(
          this.getNode(),
          {
            errors: JSON.stringify(validate.errors, undefined, 4),
          },
          {
            itemIndex,
            message: "Invalid data",
            description: JSON.stringify(validate.errors, undefined, 4),
            httpCode: "400",
          }
        );
      }

      validItems.push({
        json,
        pairedItem: {
          item: itemIndex,
        },
      });
    }

    if (useErrorOutput) {
      return [validItems, invalidItems];
    }

    return this.prepareOutputData(validItems);
  }
}
