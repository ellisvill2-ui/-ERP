import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateChannelPrice,
  calculateLandedCost,
  InventoryLedgerEngine,
  normalizeCurrencyPrice,
  normalizeSize,
  parseAndValidateExcelRows,
} from './ledgerEngine';
import type {
  ChannelPricingRule,
  ExcelMappingTemplate,
  InventoryBalance,
  InventoryLedgerEntry,
  Product,
  ProductSku,
} from '../../shared/types';

test('calculateLandedCost computes FX, tariff, VAT, and unit landed cost accurately', () => {
  const result = calculateLandedCost({
    wholesalePriceForeign: 1000,
    currency: 'EUR',
    fxRate: 1500,
    intlShippingFeeKrw: 100000,
    customsDutyRatePct: 8,
    vatRatePct: 10,
    customsBrokerFeeKrw: 35000,
    quantity: 2,
  });

  // 1000 * 2 * 1500 = 3,000,000
  // taxable = 3,100,000 -> duty 8% = 248,000
  // vat = (3,100,000 + 248,000) * 10% = 334,800
  // total = 3,000,000 + 248,000 + 334,800 + 135,000 = 3,717,800 -> unit = 1,858,900
  assert.equal(result.foreignTotalKrw, 3000000);
  assert.equal(result.dutyKrw, 248000);
  assert.equal(result.vatKrw, 334800);
  assert.equal(result.totalLandedKrw, 3717800);
  assert.equal(result.unitLandedKrw, 1858900);
});

test('normalizeSize & normalizeCurrencyPrice normalize European boutique inputs', () => {
  assert.equal(normalizeSize('38,5', 'SHOES').normalized, 'EU 38.5');
  assert.equal(normalizeSize('US 7', 'SHOES').normalized, 'EU 38');
  assert.equal(normalizeSize('IT 44', 'APPAREL').normalized, 'IT 44');
  assert.equal(normalizeSize('OS', 'BAG').normalized, 'ONE SIZE');

  assert.deepEqual(normalizeCurrencyPrice('€1.450,00', 'EUR'), { amount: 1450, currency: 'EUR' });
  assert.deepEqual(normalizeCurrencyPrice('$2,150', 'EUR'), { amount: 2150, currency: 'USD' });
});

test('parseAndValidateExcelRows catches invalid SKUs and negative quantities while passing valid rows', () => {
  const products: Product[] = [
    {
      id: 'P1',
      styleCode: 'CH-22-BLK',
      brand: 'CHANEL',
      nameKo: '클래식 플랩백',
      nameEn: 'Classic Flap',
      category: 'BAG',
      season: '26SS',
      originCountry: 'FR',
      material: 'Lambskin',
      isPreOrder: false,
      heroImageUrl: '/a.jpg',
      galleryImageUrls: ['/a.jpg'],
      qcSampleImageUrl: '/qc.jpg',
    },
  ];
  const skus: ProductSku[] = [
    {
      id: 'SKU1',
      skuCode: 'CH-FLAP-BLK-OS',
      barcode: '8801',
      productId: 'P1',
      color: 'Black',
      rawSize: 'OS',
      normalizedSize: 'ONE SIZE',
      sizeSystem: 'FREE',
      landedCostKrw: 8200000,
      baseRetailPriceKrw: 11200000,
      safetyStock: 1,
    },
  ];
  const template: ExcelMappingTemplate = {
    id: 'T1',
    name: 'Antonia',
    supplierName: 'Antonia Milano',
    sizeStandard: 'EU',
    columnMapping: {
      skuColumn: 'ref_sku',
      sizeColumn: 'size',
      qtyColumn: 'qty',
      priceColumn: 'cost',
      currencyColumn: 'curr',
      componentsColumn: 'accessories',
    },
  };

  const csv = [
    'ref_sku,size,qty,cost,curr,accessories',
    'CH-FLAP-BLK-OS,OS,2,"€5,100",EUR,DUSTBAG+BOX+CARD',
    'UNKNOWN-SKU,EU 38,-1,invalid,EUR,DUSTBAG',
  ].join('\n');

  const parsed = parseAndValidateExcelRows(csv, template, skus, products);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].isValid, true);
  assert.equal(parsed[0].qty, 2);
  assert.equal(parsed[0].normalizedPriceEur, 5100);
  assert.equal(parsed[1].isValid, false);
  assert.equal(parsed[1].errors.length, 3);
});

test('InventoryLedgerEngine prevents overselling under concurrent order requests and respects idempotency', async () => {
  const balances = new Map<string, InventoryBalance>([
    [
      'SKU1',
      {
        skuId: 'SKU1',
        physicalQty: 2,
        reservedQty: 0,
        availableQty: 2,
        inboundExpectedQty: 0,
        returnInspectingQty: 0,
        damagedQty: 0,
        version: 1,
        updatedAt: new Date().toISOString(),
      },
    ],
  ]);
  const skus = new Map<string, ProductSku>([
    [
      'SKU1',
      {
        id: 'SKU1',
        skuCode: 'CH-FLAP-BLK-OS',
        barcode: '8801',
        productId: 'P1',
        color: 'Black',
        rawSize: 'OS',
        normalizedSize: 'ONE SIZE',
        sizeSystem: 'FREE',
        landedCostKrw: 8000000,
        baseRetailPriceKrw: 11000000,
        safetyStock: 1,
      },
    ],
  ]);
  const ledger: InventoryLedgerEntry[] = [];
  const engine = new InventoryLedgerEngine(balances, ledger, skus);

  // Fire 5 concurrent reservation requests for qty 1 when only 2 are available
  const results = await Promise.all([
    engine.reserveForOrder({ skuId: 'SKU1', qty: 1, idempotencyKey: 'ORD-1', orderNumber: 'O-1', actorName: 'SYS' }),
    engine.reserveForOrder({ skuId: 'SKU1', qty: 1, idempotencyKey: 'ORD-2', orderNumber: 'O-2', actorName: 'SYS' }),
    engine.reserveForOrder({ skuId: 'SKU1', qty: 1, idempotencyKey: 'ORD-3', orderNumber: 'O-3', actorName: 'SYS' }),
    engine.reserveForOrder({ skuId: 'SKU1', qty: 1, idempotencyKey: 'ORD-4', orderNumber: 'O-4', actorName: 'SYS' }),
    engine.reserveForOrder({ skuId: 'SKU1', qty: 1, idempotencyKey: 'ORD-1', orderNumber: 'O-1-RETRY', actorName: 'SYS' }),
  ]);

  const succeeded = results.filter((r) => r.ok);
  const duplicates = results.filter((r) => r.reason === 'DUPLICATE_IDEMPOTENCY');
  const insufficient = results.filter((r) => r.reason === 'INSUFFICIENT_STOCK');

  assert.equal(succeeded.length, 2);
  assert.equal(duplicates.length, 1);
  assert.equal(insufficient.length, 2);
  assert.equal(balances.get('SKU1')!.availableQty, 0);
  assert.equal(balances.get('SKU1')!.reservedQty, 2);
  assert.equal(balances.get('SKU1')!.physicalQty, 2);
});

test('RMA inspection restores availableQty ONLY on RESALE_READY, never on DEFECTIVE_B_GRADE', async () => {
  const balances = new Map<string, InventoryBalance>([
    [
      'SKU1',
      {
        skuId: 'SKU1',
        physicalQty: 1,
        reservedQty: 0,
        availableQty: 1,
        inboundExpectedQty: 0,
        returnInspectingQty: 0,
        damagedQty: 0,
        version: 1,
        updatedAt: new Date().toISOString(),
      },
    ],
  ]);
  const skus = new Map<string, ProductSku>();
  const ledger: InventoryLedgerEntry[] = [];
  const engine = new InventoryLedgerEngine(balances, ledger, skus);

  await engine.receiveRmaReturn({
    skuId: 'SKU1',
    qty: 1,
    idempotencyKey: 'RMA-RCV-1',
    rmaNumber: 'RMA-100',
    actorName: '물류팀',
  });
  assert.equal(balances.get('SKU1')!.returnInspectingQty, 1);
  assert.equal(balances.get('SKU1')!.availableQty, 1);

  await engine.completeRmaInspection({
    skuId: 'SKU1',
    qty: 1,
    grade: 'DEFECTIVE_B_GRADE',
    idempotencyKey: 'RMA-INSP-1',
    rmaNumber: 'RMA-100',
    actorName: 'QC팀',
    inspectorNote: '스크래치 발견',
  });
  assert.equal(balances.get('SKU1')!.availableQty, 1);
  assert.equal(balances.get('SKU1')!.damagedQty, 1);

  await engine.receiveRmaReturn({
    skuId: 'SKU1',
    qty: 1,
    idempotencyKey: 'RMA-RCV-2',
    rmaNumber: 'RMA-101',
    actorName: '물류팀',
  });
  await engine.completeRmaInspection({
    skuId: 'SKU1',
    qty: 1,
    grade: 'RESALE_READY',
    idempotencyKey: 'RMA-INSP-2',
    rmaNumber: 'RMA-101',
    actorName: 'QC팀',
    inspectorNote: '구성품 완비 정상',
  });
  assert.equal(balances.get('SKU1')!.availableQty, 2);
  assert.equal(balances.get('SKU1')!.physicalQty, 2);
});

test('calculateChannelPrice computes channel fees and net margin properly', () => {
  const rule: ChannelPricingRule = {
    channelCode: 'MUSTIT',
    channelName: '머스트잇',
    commissionRatePct: 12,
    pgFeeRatePct: 0,
    targetMarginPct: 18,
    fxBufferPct: 2,
  };
  const res = calculateChannelPrice(2000000, rule, 'STANDARD');
  assert.ok(res.listedPriceKrw > 2800000);
  assert.equal(res.expectedNetMarginKrw, res.listedPriceKrw - 2000000 - res.channelFeeKrw - res.pgFeeKrw);
});
