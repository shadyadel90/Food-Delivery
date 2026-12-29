import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, it, mock } from 'node:test';
import type { Application } from 'express';
import { env as baseEnv } from '../../src/config/env';

let currentIsProduction = false;

mock.module('../../src/config/index.ts', {
  namedExports: {
    env: {
      ...baseEnv,
      get isProduction() {
        return currentIsProduction;
      },
      get isDevelopment() {
        return !currentIsProduction;
      },
    },
  },
});

describe('API documentation availability', () => {
  it('swagger_ui_and_openapi_json_are_available_outside_production', async () => {
    const appServer = await startAppServer({ isProduction: false });

    try {
      const uiResponse = await fetch(`${appServer.baseUrl}/docs/`);
      const specResponse = await fetch(`${appServer.baseUrl}/docs.json`);
      const specBody = (await specResponse.json()) as {
        openapi?: string;
        info?: { description?: string };
      };

      assert.equal(uiResponse.status, 200);
      assert.match(String(uiResponse.headers.get('content-type')), /text\/html/);
      assert.equal(specResponse.status, 200);
      assert.equal(specBody.openapi, '3.0.3');
      assert.match(String(specBody.info?.description), /malformed.* 400.*too large.* 413/);
    } finally {
      await appServer.close();
    }
  });

  it('swagger_ui_and_openapi_json_return_not_found_in_production', async () => {
    const appServer = await startAppServer({ isProduction: true });

    try {
      const docsRoot = await fetch(`${appServer.baseUrl}/docs`);
      const docsTrailingSlash = await fetch(`${appServer.baseUrl}/docs/`);
      const docsSpec = await fetch(`${appServer.baseUrl}/docs.json`);

      assert.equal(docsRoot.status, 404);
      assert.equal(docsTrailingSlash.status, 404);
      assert.equal(docsSpec.status, 404);
    } finally {
      await appServer.close();
    }
  });
});

async function startAppServer(options: { isProduction: boolean }): Promise<{
  baseUrl: string;
  close: () => Promise<void>;
}> {
  currentIsProduction = options.isProduction;
  const { createApp } = await import('../../src/app.ts');
  const sut: Application = createApp();
  const server = await new Promise<Server>((resolve) => {
    const listening = sut.listen(0, '127.0.0.1', () => resolve(listening));
  });
  const { port } = server.address() as AddressInfo;

  return {
    baseUrl: `http://127.0.0.1:${port}${baseEnv.apiPrefix}`,
    close: async () => {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
