import '../../docs/extend-zod';
import { z } from 'zod';
import { RESTAURANT_ERRORS } from '../../errors';
import { MAX_ID } from '../../shared/id';

const ITEM_PRICE = /^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/;

const optionalText = z
  .string()
  .trim()
  .nullable()
  .optional()
  .transform((value) => (value === undefined ? undefined : value || null));

const hasMenuItemChange = (value: {
  name?: string;
  price?: string;
  imagePath?: string;
  description?: string | null;
  notes?: string | null;
  categoryIds?: number[];
}): boolean =>
  value.name !== undefined ||
  value.price !== undefined ||
  value.imagePath !== undefined ||
  value.description !== undefined ||
  value.notes !== undefined ||
  value.categoryIds !== undefined;

export const UpdateMenuItemDto = z
  .object({
    name: z
      .string({ error: RESTAURANT_ERRORS.INVALID_ITEM_NAME })
      .trim()
      .min(1, RESTAURANT_ERRORS.INVALID_ITEM_NAME)
      .max(100, RESTAURANT_ERRORS.INVALID_ITEM_NAME)
      .optional()
      .openapi({ example: 'Falafel' }),
    price: z
      .string({ error: RESTAURANT_ERRORS.INVALID_ITEM_PRICE })
      .regex(ITEM_PRICE, RESTAURANT_ERRORS.INVALID_ITEM_PRICE)
      .optional()
      .openapi({ example: '12.50' }),
    imagePath: z
      .url({ error: RESTAURANT_ERRORS.INVALID_ITEM_IMAGE })
      .max(512, RESTAURANT_ERRORS.INVALID_ITEM_IMAGE)
      .optional()
      .openapi({ example: 'https://cdn.example.com/falafel.png' }),
    description: optionalText.openapi({ example: 'Crispy falafel sandwich' }),
    notes: optionalText.openapi({ example: null }),
    categoryIds: z
      .array(
        z
          .number({ error: RESTAURANT_ERRORS.INVALID_CATEGORY_ID })
          .int(RESTAURANT_ERRORS.INVALID_CATEGORY_ID)
          .min(1, RESTAURANT_ERRORS.INVALID_CATEGORY_ID)
          .max(MAX_ID, RESTAURANT_ERRORS.INVALID_CATEGORY_ID),
        { error: RESTAURANT_ERRORS.EMPTY_ITEM_CATEGORIES },
      )
      .min(1, RESTAURANT_ERRORS.EMPTY_ITEM_CATEGORIES)
      .optional()
      .openapi({ example: [1, 2] }),
  })
  .superRefine((value, ctx) => {
    if (!hasMenuItemChange(value)) {
      ctx.addIssue({
        code: 'custom',
        message: RESTAURANT_ERRORS.EMPTY_ITEM_UPDATE,
      });
    }
  })
  .openapi('UpdateMenuItem');

export type UpdateMenuItemDto = z.infer<typeof UpdateMenuItemDto>;
