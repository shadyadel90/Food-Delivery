import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildOpenApiDocument } from '../../src/docs/openapi';
import { AddCartItemDto } from '../../src/dtos/cart/add-cart-item.dto';
import { CART_ERRORS } from '../../src/errors';
import '../../src/routes';

type Schema = {
  $ref?: string;
  type?: string;
  maximum?: number;
  items?: Schema;
  properties?: Record<string, Schema>;
};
type Operation = {
  parameters?: { name: string; schema: Schema }[];
  requestBody?: { content: Record<string, { schema: Schema }> };
};

const MAX_ID = 2_147_483_647;

/** Every id a request can carry, read from the API document, with its maximum. */
const requestIds = (): [string, number | undefined][] => {
  const document = buildOpenApiDocument();
  const schemas = document.components!.schemas as Record<string, Schema>;
  const ids: [string, number | undefined][] = [];

  for (const [path, operations] of Object.entries(document.paths)) {
    for (const [method, operation] of Object.entries(operations as Record<string, Operation>)) {
      const visit = (name: string, schema: Schema): void => {
        const resolved = schema.$ref ? schemas[schema.$ref.split('/').at(-1)!] : schema;

        if (/Ids?$/.test(name)) {
          ids.push([`${method} ${path} ${name}`, (resolved.items ?? resolved).maximum]);
        }
        for (const [key, property] of Object.entries(resolved.properties ?? {})) {
          visit(key, property);
        }
      };

      operation.parameters?.forEach(({ name, schema }) => visit(name, schema));
      Object.values(operation.requestBody?.content ?? {}).forEach(({ schema }) => visit('', schema));
    }
  }

  return ids;
};

describe('id limit', () => {
  it('gives every id in a request the largest value the database holds', () => {
    const ids = requestIds();

    assert.ok(ids.length > 40, `found only ${ids.length} ids`);
    assert.deepEqual(
      ids.filter(([, maximum]) => maximum !== MAX_ID),
      [],
    );
  });

  it('accepts the largest id and refuses the next one', () => {
    assert.equal(AddCartItemDto.safeParse({ itemId: MAX_ID, quantity: 1 }).success, true);

    for (const itemId of [MAX_ID + 1, 1e12]) {
      const result = AddCartItemDto.safeParse({ itemId, quantity: 1 });

      assert.equal(result.error?.issues[0].message, CART_ERRORS.INVALID_ITEM_ID);
    }
  });
});
