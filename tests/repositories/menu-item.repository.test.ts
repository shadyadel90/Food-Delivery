import assert from 'node:assert/strict';
import { afterEach, before, describe, it, mock } from 'node:test';
import { SelectQueryBuilder } from 'typeorm';
import { AppDataSource } from '../../src/database/data-source';
import { MenuItemRepository } from '../../src/repositories/menu-item.repository';

describe('MenuItemRepository.searchAvailableItems', () => {
  before(async () => {
    // Loads the entities so the real SQL can be built. No database connection is opened.
    await (AppDataSource as unknown as { buildMetadatas(): Promise<void> }).buildMetadatas();
  });

  afterEach(() => mock.restoreAll());

  it('lists and counts only available dishes with an active category', async () => {
    let sql = '';
    // The rows and the total come from this one query builder, so both use its conditions.
    mock.method(
      SelectQueryBuilder.prototype,
      'getManyAndCount',
      async function (this: SelectQueryBuilder<object>) {
        sql = this.getQuery().replace(/\s+/g, ' ');
        return [[], 0];
      },
    );

    await new MenuItemRepository().searchAvailableItems({
      restaurantId: 1,
      menuId: 2,
      name: 'smash',
      skip: 0,
      take: 15,
    });

    assert.match(sql, /"menuItem"\."is_available" = /);
    assert.match(sql, /EXISTS \( SELECT 1 FROM "category_items" "link"/);
    assert.match(sql, /"link"\."item_id" = "menuItem"\."item_id" AND "category"\."is_active" = true/);
  });
});
