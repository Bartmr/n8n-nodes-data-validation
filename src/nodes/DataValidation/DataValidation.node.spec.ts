import { IExecuteFunctions } from "n8n-core";
import { INodeExecutionData } from "n8n-workflow";
import { DataValidation } from "./DataValidation.node";

type ParameterMap = Record<string, unknown>;

const schema = {
  type: "object",
  properties: {
    foo: { type: "integer" },
    bar: { type: "string" },
  },
  required: ["foo"],
  additionalProperties: false,
};

function makeContext(
  items: INodeExecutionData[],
  parameters: ParameterMap
): IExecuteFunctions {
  // Only the surface used by DataValidation.execute is mocked. Cast keeps
  // the test focused on behaviour rather than the full IExecuteFunctions API.
  return {
    getInputData: () => items,
    getNodeParameter: (name: string, _itemIndex: number, fallback?: unknown) =>
      name in parameters ? parameters[name] : fallback,
    getNode: () => ({ name: "Data Validation" }),
    prepareOutputData: (data: INodeExecutionData[]) => Promise.resolve([data]),
  } as unknown as IExecuteFunctions;
}

async function execute(
  ctx: IExecuteFunctions
): Promise<INodeExecutionData[][]> {
  const node = new DataValidation();
  return node.execute.call(ctx);
}

function expectDefined<T>(value: T | undefined): T {
  if (value === undefined) {
    throw new Error("Expected value to be defined");
  }
  return value;
}

describe("DataValidation node", () => {
  describe("with useErrorOutput disabled (default)", () => {
    it("passes valid items through on the main output", async () => {
      const ctx = makeContext([{ json: { foo: 1, bar: "hello" } }], {
        jsonSchema: JSON.stringify(schema),
        useErrorOutput: false,
      });

      const result = await execute(ctx);

      expect(result).toHaveLength(1);
      const main = expectDefined(result[0]);
      expect(main).toHaveLength(1);
      expect(expectDefined(main[0]).json).toEqual({ foo: 1, bar: "hello" });
    });

    it("throws when an item fails validation", async () => {
      const ctx = makeContext([{ json: { bar: "missing foo" } }], {
        jsonSchema: JSON.stringify(schema),
        useErrorOutput: false,
      });

      await expect(execute(ctx)).rejects.toThrow(/Invalid data/);
    });
  });

  describe("with useErrorOutput enabled", () => {
    it("routes valid items to the first output", async () => {
      const ctx = makeContext([{ json: { foo: 1 } }], {
        jsonSchema: JSON.stringify(schema),
        useErrorOutput: true,
      });

      const result = await execute(ctx);

      const valid = expectDefined(result[0]);
      const invalid = expectDefined(result[1]);
      expect(valid).toHaveLength(1);
      expect(expectDefined(valid[0]).json).toEqual({ foo: 1 });
      expect(invalid).toHaveLength(0);
    });

    it("routes invalid items to the second output with structured ajv errors", async () => {
      const ctx = makeContext([{ json: { bar: "missing foo" } }], {
        jsonSchema: JSON.stringify(schema),
        useErrorOutput: true,
      });

      const result = await execute(ctx);

      const valid = expectDefined(result[0]);
      const invalid = expectDefined(result[1]);
      expect(valid).toHaveLength(0);
      expect(invalid).toHaveLength(1);
      const errorItem = expectDefined(invalid[0]).json as {
        bar: string;
        error: {
          message: string;
          errors: Array<{ keyword: string; instancePath: string }>;
        };
      };
      expect(errorItem.bar).toBe("missing foo");
      expect(errorItem.error.message).toBe("Invalid data");
      expect(Array.isArray(errorItem.error.errors)).toBe(true);
      expect(expectDefined(errorItem.error.errors[0]).keyword).toBe("required");
    });

    it("splits a mixed batch between the two outputs", async () => {
      const ctx = makeContext(
        [
          { json: { foo: 1 } },
          { json: { bar: "no foo here" } },
          { json: { foo: 2, bar: "ok" } },
        ],
        { jsonSchema: JSON.stringify(schema), useErrorOutput: true }
      );

      const result = await execute(ctx);

      const valid = expectDefined(result[0]);
      const invalid = expectDefined(result[1]);
      expect(valid).toHaveLength(2);
      expect(invalid).toHaveLength(1);
      expect(valid.map((i) => i.json)).toEqual([
        { foo: 1 },
        { foo: 2, bar: "ok" },
      ]);
      expect(expectDefined(invalid[0]).pairedItem).toEqual({ item: 1 });
    });

    it("still throws on schema-compile errors regardless of the toggle", async () => {
      const ctx = makeContext([{ json: { foo: 1 } }], {
        jsonSchema: "not valid json",
        useErrorOutput: true,
      });

      await expect(execute(ctx)).rejects.toThrow(/Invalid JSON Schema/);
    });
  });
});
