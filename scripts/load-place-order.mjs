// New users are verified with the test code 123456, so the API must run with
// OTP_TEST_CODE_ENABLED=true (and NODE_ENV other than production).
const BASE_URL = process.env.BASE_URL ?? 'http://127.0.0.1:3000';
const API_PREFIX = process.env.API_PREFIX ?? '/api/v1';
const USERS = Number(process.env.USERS ?? 1000);
const SETUP_CONCURRENCY = Number(process.env.SETUP_CONCURRENCY ?? 20);
const PASSWORD = process.env.SEED_PASSWORD;

if (!PASSWORD) {
  console.error('Set SEED_PASSWORD to the password the seed was run with.');
  process.exit(1);
}

const OTP = process.env.OTP ?? '123456';
const SEED_PHONE = process.env.SEED_PHONE ?? '+970599000001';
const ITEM_ID = process.env.ITEM_ID ? Number(process.env.ITEM_ID) : null;
const MODE = process.env.MODE ?? 'orders';

const ADDRESS = {
  label: 'Home',
  city: 'Ramallah',
  area: 'Al-Masyoun',
  street: 'Main Street',
  building: '12',
  floor: '3',
  isDefault: true,
};

if (!Number.isInteger(USERS) || USERS < 1) {
  throw new Error('USERS must be a positive integer');
}

if (MODE !== 'orders' && MODE !== 'cart') {
  throw new Error('MODE must be "orders" or "cart"');
}

const api = (path) => `${BASE_URL}${API_PREFIX}${path}`;

const phoneFor = (index) => `+970597${String(index).padStart(6, '0')}`;

const percentile = (sorted, p) => {
  if (sorted.length === 0) {
    return 0;
  }

  const rank = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[rank];
};

const request = async (method, path, { body, token } = {}) => {
  const started = performance.now();

  try {
    const response = await fetch(api(path), {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    let payload = null;

    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = { message: text };
    }

    return {
      status: response.status,
      payload,
      ms: performance.now() - started,
    };
  } catch (error) {
    const message = error.cause?.code ?? error.message;
    return {
      status: 0,
      payload: { message },
      ms: performance.now() - started,
    };
  }
};

const requireOk = (result, expected, label) => {
  if (result.status !== expected) {
    const message = result.payload?.message ?? JSON.stringify(result.payload);
    throw new Error(`${label} failed (${result.status}): ${message}`);
  }

  return result.payload.data;
};

const mapPool = async (count, concurrency, work) => {
  const results = new Array(count);
  let next = 0;

  const worker = async () => {
    while (true) {
      const index = next;
      next += 1;

      if (index >= count) {
        return;
      }

      results[index] = await work(index);
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, count) }, worker));
  return results;
};

const login = async (phoneNumber) =>
  request('POST', '/customers/login', { body: { phoneNumber, password: PASSWORD } });

const registerAndVerify = async (index) => {
  const phoneNumber = phoneFor(index);
  const registered = await request('POST', '/customers/register', {
    body: {
      fullName: `Load User ${index}`,
      phoneNumber,
      password: PASSWORD,
    },
  });
  const customerId = requireOk(registered, 201, `register ${phoneNumber}`).customerId;
  const verified = await request('POST', '/customers/verify-phone', {
    body: { customerId, otp: OTP },
  });

  if (verified.status === 400) {
    throw new Error(
      `verify ${phoneNumber} failed (400): the API refused code ${OTP}. ` +
        'Start the API with OTP_TEST_CODE_ENABLED=true (not in production), then ' +
        'delete the unverified load users or use a fresh database before running this again.',
    );
  }

  return requireOk(verified, 200, `verify ${phoneNumber}`).accessToken;
};

const getAccessToken = async (index) => {
  const phoneNumber = phoneFor(index);
  const loggedIn = await login(phoneNumber);

  if (loggedIn.status === 200) {
    return loggedIn.payload.data.accessToken;
  }

  return registerAndVerify(index);
};

const resolveItemId = async () => {
  if (ITEM_ID) {
    return ITEM_ID;
  }

  const seeded = await login(SEED_PHONE);

  if (seeded.status !== 200) {
    throw new Error(
      `Could not login seed customer ${SEED_PHONE}. Run pnpm seed or set ITEM_ID.`,
    );
  }

  const cart = await request('GET', '/cart', { token: seeded.payload.data.accessToken });
  const itemId = requireOk(cart, 200, 'seed cart').items?.[0]?.itemId;

  if (!itemId) {
    throw new Error('Seed customer cart is empty. Re-seed the database or set ITEM_ID.');
  }

  return itemId;
};

const ensureAddressId = async (token) => {
  const listed = await request('GET', '/addresses', { token });
  const existing = requireOk(listed, 200, 'list addresses').addresses?.[0]?.addressId;

  if (existing) {
    return existing;
  }

  const created = await request('POST', '/addresses', { token, body: ADDRESS });
  return requireOk(created, 201, 'create address').addressId;
};

const resolvePaymentMethodId = async (token) => {
  const listed = await request('GET', '/payment-methods', { token });
  const methods = requireOk(listed, 200, 'list payment methods').paymentMethods ?? [];
  const preferred = methods.find((method) => method.isPreferred) ?? methods[0];

  if (!preferred) {
    throw new Error('No payment methods found. Run pnpm seed.');
  }

  return preferred.paymentMethodId;
};

const prepareOrderUser = async (index, itemId) => {
  const token = await getAccessToken(index);
  const [addressId, added] = await Promise.all([
    ensureAddressId(token),
    request('POST', '/cart/items', { token, body: { itemId, quantity: 1 } }),
  ]);

  requireOk(added, 200, `add cart item for user ${index}`);

  return { token, addressId };
};

const printStats = (label, results, expectedStatus) => {
  const byStatus = new Map();
  const latencies = [];

  for (const result of results) {
    byStatus.set(result.status, (byStatus.get(result.status) ?? 0) + 1);
    latencies.push(result.ms);
  }

  latencies.sort((a, b) => a - b);
  const okCount = results.filter((result) => result.status === expectedStatus).length;
  const wall = results.reduce((max, result) => Math.max(max, result.ms), 0);

  console.log(`\n${label}`);
  console.log(`  sent:     ${results.length}`);
  console.log(`  ${expectedStatus}:      ${okCount}`);
  console.log(
    `  other:    ${[...byStatus.entries()]
      .filter(([status]) => Number(status) !== expectedStatus)
      .map(([status, count]) => `${status}=${count}`)
      .join(', ') || 'none'}`,
  );
  console.log(
    `  latency:  min=${latencies[0]?.toFixed(0) ?? 0}ms p50=${percentile(latencies, 50).toFixed(0)}ms p95=${percentile(latencies, 95).toFixed(0)}ms p99=${percentile(latencies, 99).toFixed(0)}ms max=${latencies.at(-1)?.toFixed(0) ?? 0}ms`,
  );
  console.log(`  wall:     ${wall.toFixed(0)}ms`);
  console.log(`  throughput: ${(results.length / (wall / 1000)).toFixed(1)} req/s`);

  const sample = results.find((result) => result.status !== expectedStatus);
  if (sample) {
    console.log(`  sample error: ${sample.status} ${sample.payload?.message ?? JSON.stringify(sample.payload)}`);
  }
};

const burst = async (users, work) => {
  const started = performance.now();
  const results = await Promise.all(users.map(work));
  return { results, wallMs: performance.now() - started };
};

const runCartBurst = async (itemId) => {
  console.log(`Add-to-cart load: ${USERS} concurrent users against ${api('/cart/items')}`);
  console.log('Setup logs in each customer, then fires every POST /cart/items at once.\n');

  const setupStarted = performance.now();
  const users = await mapPool(USERS, SETUP_CONCURRENCY, async (index) => ({
    token: await getAccessToken(index + 1),
  }));
  console.log(`Setup ready in ${((performance.now() - setupStarted) / 1000).toFixed(1)}s`);

  const { results, wallMs } = await burst(users, (user) =>
    request('POST', '/cart/items', { token: user.token, body: { itemId, quantity: 1 } }),
  );

  printStats(`Add to cart burst (${USERS} in flight)`, results, 200);
  console.log(`  burst wall clock: ${wallMs.toFixed(0)}ms`);
};

const runOrderBurst = async (itemId) => {
  console.log(`Place-order load: ${USERS} concurrent users against ${api('/orders')}`);
  console.log('Setup creates one customer+cart each, then fires every POST /orders at once.\n');

  const setupStarted = performance.now();
  const users = await mapPool(USERS, SETUP_CONCURRENCY, (index) => prepareOrderUser(index + 1, itemId));
  const paymentMethodId = await resolvePaymentMethodId(users[0].token);
  console.log(
    `Setup ready in ${((performance.now() - setupStarted) / 1000).toFixed(1)}s (paymentMethodId=${paymentMethodId})`,
  );

  const { results, wallMs } = await burst(users, (user) =>
    request('POST', '/orders', {
      token: user.token,
      body: { addressId: user.addressId, paymentMethodId },
    }),
  );

  printStats(`Place order burst (${USERS} in flight)`, results, 201);
  console.log(`  burst wall clock: ${wallMs.toFixed(0)}ms`);
};

const main = async () => {
  const itemId = await resolveItemId();
  console.log(`Using itemId=${itemId}\n`);

  if (MODE === 'cart') {
    await runCartBurst(itemId);
    return;
  }

  await runOrderBurst(itemId);
};

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
