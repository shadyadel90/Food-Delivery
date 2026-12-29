import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

/** First version of each package without a known security alert. */
const PATCHED: Record<string, string> = {
  'proxy-addr': '2.0.8',
  zod: '4.6.6',
  'body-parser': '2.4.0',
  morgan: '1.12.1',
  qs: '6.16.1',
  semver: '7.8.6',
};

const lockFile = readFileSync(new URL('../../pnpm-lock.yaml', import.meta.url), 'utf8');

describe('patched packages in the lock file', () => {
  for (const [name, minimum] of Object.entries(PATCHED)) {
    it(`every_resolved_copy_of_${name}_is_at_least_${minimum}`, () => {
      const versions = resolvedVersions(name);

      assert.ok(versions.length > 0, `${name} was not found in pnpm-lock.yaml`);
      assert.deepEqual(
        versions.filter((version) => isBelow(version, minimum)),
        [],
      );
    });
  }

  it('versions_are_compared_as_numbers', () => {
    assert.equal(isBelow('6.9.10', '6.16.1'), true);
    assert.equal(isBelow('6.16.1', '6.16.1'), false);
    assert.equal(isBelow('7.0.0', '6.16.1'), false);
    assert.equal(isBelow('6.16.1-beta.1', '6.16.1'), true);
  });
});

/** Reads the `name@version` keys of the packages and snapshots sections. */
function resolvedVersions(name: string): string[] {
  const key = new RegExp(`^  '?${name}@([^:'(]+)[^:]*:`, 'gm');

  return [...new Set([...lockFile.matchAll(key)].map((match) => match[1]))];
}

function isBelow(version: string, minimum: string): boolean {
  const [release, preRelease] = version.split('-');
  const actual = release.split('.').map(Number);
  const wanted = minimum.split('.').map(Number);
  const index = actual.findIndex((part, position) => part !== wanted[position]);

  return index === -1 ? preRelease !== undefined : actual[index] < wanted[index];
}
