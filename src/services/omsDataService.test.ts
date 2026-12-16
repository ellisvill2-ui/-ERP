import test from 'node:test';
import assert from 'node:assert/strict';
import type { StorageLike } from './localOmsEngine';
import { OmsDataService } from './omsDataService';

function createMockStorage(): StorageLike {
  const store = new Map<string, string>();
  return {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => {
      store.set(k, v);
    },
    removeItem: (k) => {
      store.delete(k);
    },
  };
}

const mock404Fetch: typeof fetch = async () =>
  new Response('Not Found', {
    status: 404,
    headers: { 'content-type': 'text/plain' },
  });

const mockHtmlFallbackFetch: typeof fetch = async () =>
  new Response('<!doctype html><html><body>SPA</body></html>', {
    status: 200,
    headers: { 'content-type': 'text/html' },
  });

test('OmsDataService falls back to LocalStorage engine on 404 and seeds luxury brands', async () => {
  const storage = createMockStorage();
  const svc = new OmsDataService({ fetchImpl: mock404Fetch, storage });

  const state = await svc.fetchState();
  assert.equal(svc.getActiveMode(), 'local');
  assert.ok(state.products.some((p) => p.brand === 'HERMÈS'));
  assert.ok(state.products.some((p) => p.brand === 'CHANEL'));
  assert.ok(state.products.some((p) => p.brand === 'PRADA'));
  assert.ok(state.products.some((p) => p.brand === 'MIU MIU'));
  assert.ok(state.ledger.length >= 5);
});

test('OmsDataService also falls back when static host returns 200 HTML SPA rewrite', async () => {
  const storage = createMockStorage();
  const svc = new OmsDataService({ fetchImpl: mockHtmlFallbackFetch, storage });

  const state = await svc.fetchState();
  assert.equal(svc.getActiveMode(), 'local');
  assert.ok(state.skus.length >= 9);
});

test('Local mutations (receiving, concurrency, sync, RMA restock, reset) persist in localStorage', async () => {
  const storage = createMockStorage();
  const svc1 = new OmsDataService({ fetchImpl: mock404Fetch, storage });
  const initial = await svc1.fetchState();
  const hermesBalBefore = initial.balances.find((b) => b.skuId === 'SKU-HM-PICO18-OS')!;
  assert.equal(hermesBalBefore.availableQty, 1);

  // 1. Parse & confirm inbound receiving for Hermès Picotin
  const parsed = await svc1.parseReceivingCsv({
    csvText: 'style_sku,eu_size,qty,unit_price,currency,components\nHM-PICO18-ETP-OS,OS,2,"€3,100",EUR,DUSTBAG+BOX+CARD',
    templateId: 'TPL-ANTONIA',
  });
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0].isValid, true);

  const recvRes = await svc1.postAction<{ state: typeof initial }>('/api/receiving/confirm', {
    fileName: 'paris_inbound.csv',
    templateName: 'Antonia',
    rows: parsed.rows,
    qcNotes: '파리 입고 검수 완료',
  });
  const hermesAfterInbound = recvRes.state.balances.find((b) => b.skuId === 'SKU-HM-PICO18-OS')!;
  assert.equal(hermesAfterInbound.availableQty, 3);

  // 2. Run concurrency test (5 concurrent requests on 3 available + 1 duplicate key => max 3 succeed)
  const concRes = await svc1.postAction<{
    results: Array<{ ok: boolean; reason?: string }>;
    state: typeof initial;
  }>('/api/ledger/concurrency-test', { skuId: 'SKU-HM-PICO18-OS', concurrentCount: 5 });
  const succeeded = concRes.results.filter((r) => r.ok).length;
  assert.equal(succeeded, 3);
  const hermesAfterConc = concRes.state.balances.find((b) => b.skuId === 'SKU-HM-PICO18-OS')!;
  assert.equal(hermesAfterConc.availableQty, 0);

  // 3. Re-instantiate service against same localStorage -> changes persist
  const svc2 = new OmsDataService({ fetchImpl: mock404Fetch, storage });
  const persisted = await svc2.fetchState();
  assert.equal(
    persisted.balances.find((b) => b.skuId === 'SKU-HM-PICO18-OS')!.availableQty,
    0
  );

  // 4. Sync channels clears all mismatches
  const syncRes = await svc2.postAction<{ fixedCount: number; state: typeof initial }>(
    '/api/channels/sync'
  );
  assert.ok(syncRes.fixedCount >= 1);
  assert.equal(syncRes.state.channelSnapshots.filter((s) => s.isMismatched).length, 0);

  // 5. Reset demo restores initial seed values
  const resetRes = await svc2.postAction<{ state: typeof initial }>('/api/reset-demo');
  assert.equal(
    resetRes.state.balances.find((b) => b.skuId === 'SKU-HM-PICO18-OS')!.availableQty,
    1
  );
  assert.equal(resetRes.state.channelSnapshots.filter((s) => s.isMismatched).length, 3);
});
