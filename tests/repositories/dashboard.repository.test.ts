import assert from 'node:assert/strict';
import { afterEach, before, describe, it, mock } from 'node:test';
import { SelectQueryBuilder } from 'typeorm';
import { AppDataSource } from '../../src/database/data-source';
import { DashboardRepository } from '../../src/repositories/dashboard.repository';

const period = { start: new Date('2026-12-25'), end: new Date('2026-12-26') };

describe('DashboardRepository order totals', () => {
  const repository = new DashboardRepository();

  before(async () => {
    // Loads the entities so the real SQL can be built. No database connection is opened.
    await (AppDataSource as unknown as { buildMetadatas(): Promise<void> }).buildMetadatas();
  });

  afterEach(() => mock.restoreAll());

  it('leaves cancelled orders out of the count and the amount', async () => {
    let sql = '';
    let parameters: unknown[] = [];
    mock.method(
      SelectQueryBuilder.prototype,
      'getRawOne',
      async function (this: SelectQueryBuilder<object>) {
        [sql, parameters] = this.getQueryAndParameters();
        return { count: '1', amount: '440' };
      },
    );

    const totals = await repository.aggregateOrderTotalsInPeriod(period, 3);

    assert.match(sql, /"order"\."status" != \$3/);
    assert.deepEqual(parameters, [period.start, period.end, 'canceled', 3]);
    assert.deepEqual(totals, { count: 1, amount: '440.00' });
  });
});
