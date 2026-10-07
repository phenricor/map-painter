// Small zod → JSON Schema converter for structured outputs (output_config.format / tool input_schema).
// zod/v4's exporter produces draft 2020-12; this pass keeps only the keywords strict structured outputs accept
// (type, properties, required, items, anyOf, enum, $defs/$ref, additionalProperties:false, minItems 0|1) and moves
// every other constraint (maxLength, minimum, maxItems…) into `description`, so the model still sees it.
// Zod re-validates everything after the call, so nothing is lost.
import * as z from 'zod/v4';

export type JsonSchema = Record<string, unknown>;

function convert(node: JsonSchema): JsonSchema {
  const src: JsonSchema = { ...node };
  const out: JsonSchema = {};
  const take = (k: string) => {
    const v = src[k];
    delete src[k];
    return v;
  };
  delete src.$schema;
  const defs = take('$defs') as Record<string, JsonSchema> | undefined;
  if (defs) out.$defs = Object.fromEntries(Object.entries(defs).map(([k, v]) => [k, convert(v)]));
  const ref = take('$ref');
  if (ref !== undefined) {
    out.$ref = ref;
    return out;
  }
  const anyOf = (take('anyOf') ?? take('oneOf')) as JsonSchema[] | undefined;
  const allOf = take('allOf') as JsonSchema[] | undefined;
  const type = take('type');
  const cnst = take('const');
  const en = take('enum');
  if (anyOf) out.anyOf = anyOf.map(convert);
  else if (allOf) out.allOf = allOf.map(convert);
  else if (type !== undefined) out.type = type;
  else if (cnst !== undefined) out.type = typeof cnst === 'number' ? 'number' : typeof cnst === 'boolean' ? 'boolean' : 'string';
  if (cnst !== undefined) out.enum = [cnst];
  else if (en !== undefined) out.enum = en;
  const description = take('description');
  if (description !== undefined) out.description = description;
  if (type === 'object') {
    const props = (take('properties') ?? {}) as Record<string, JsonSchema>;
    out.properties = Object.fromEntries(Object.entries(props).map(([k, v]) => [k, convert(v)]));
    const req = take('required');
    if (req !== undefined) out.required = req;
    take('additionalProperties');
    out.additionalProperties = false;
  } else if (type === 'array') {
    const items = take('items');
    if (items) out.items = convert(items as JsonSchema);
    const minItems = src.minItems;
    if (minItems === 0 || minItems === 1) {
      out.minItems = minItems;
      delete src.minItems;
    }
  } else if (type === 'string') {
    take('format'); // free text formats are not needed
  }
  if (Object.keys(src).length) {
    const extra = Object.entries(src)
      .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
      .join(', ');
    out.description = `${out.description ? `${out.description}\n` : ''}{${extra}}`;
  }
  return out;
}

const cache = new WeakMap<object, JsonSchema>();

/** JSON Schema for structured outputs from a zod/v4 schema (cached per schema instance). */
export function toOutputSchema(schema: z.ZodType): JsonSchema {
  const hit = cache.get(schema);
  if (hit) return hit;
  // refinements are invisible to JSON Schema; zod checks them after the call
  const raw = z.toJSONSchema(schema, { reused: 'ref', unrepresentable: 'any', io: 'output' }) as JsonSchema;
  const out = convert(raw);
  cache.set(schema, out);
  return out;
}
