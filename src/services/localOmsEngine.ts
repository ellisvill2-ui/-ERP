import {
  calculateChannelPrice,
  calculateLandedCost,
  InventoryLedgerEngine,
  parseAndValidateExcelRows,
} from '../server/domain/ledgerEngine';
import { createSeedState, IMG_QC_DUSTBAG } from '../server/seedData';
import type {
  BoutiquePurchaseOrder,
  DetailPageBlock,
  InventoryBalance,
  MemberTier,
  OmsStateSnapshot,
  ParsedExcelRow,
  ProductSku,
  RmaInspectionGrade,
  SalesChannelCode,
} from '../shared/types';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const STORAGE_KEY = 'atelier_ops_oms_state_v2';

function createMemoryStorage(): StorageLike {
  const mem = new Map<string, string>();
  return {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => {
      mem.set(k, v);
    },
    removeItem: (k) => {
      mem.delete(k);
    },
  };
}

function getDefaultStorage(): StorageLike {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Ignore restricted storage environments
  }
  return createMemoryStorage();
}

function migrateAssetUrl(url: string): string {
  if (url.startsWith('/src/assets/images/')) {
    return url.replace('/src/assets/images/', '/images/');
  }
  return url;
}

function normalizeSnapshotPaths(snapshot: OmsStateSnapshot): OmsStateSnapshot {
  for (const p of snapshot.products) {
    p.heroImageUrl = migrateAssetUrl(p.heroImageUrl);
    p.qcSampleImageUrl = migrateAssetUrl(p.qcSampleImageUrl);
    p.galleryImageUrls = p.galleryImageUrls.map(migrateAssetUrl);
  }
  for (const u of snapshot.units) {
    u.qcPhotoUrls = u.qcPhotoUrls.map(migrateAssetUrl);
  }
  for (const m of snapshot.mediaAssets) {
    m.cdnUrl = migrateAssetUrl(m.cdnUrl);
  }
  for (const o of snapshot.orders) {
    o.productImageUrl = migrateAssetUrl(o.productImageUrl);
    o.qcPhotoUrls = o.qcPhotoUrls.map(migrateAssetUrl);
  }
  return snapshot;
}

export class LocalOmsEngine {
  private storage: StorageLike;
  private state: OmsStateSnapshot;
  private balanceMap = new Map<string, InventoryBalance>();
  private skuMap = new Map<string, ProductSku>();
  private ledgerEngine!: InventoryLedgerEngine;

  constructor(storage?: StorageLike) {
    this.storage = storage ?? getDefaultStorage();
    this.state = this.loadOrSeed();
    this.rebuildEngine();
  }

  private loadOrSeed(): OmsStateSnapshot {
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as OmsStateSnapshot;
        if (
          parsed &&
          Array.isArray(parsed.products) &&
          parsed.products.length > 0 &&
          Array.isArray(parsed.skus) &&
          parsed.skus.length > 0 &&
          Array.isArray(parsed.balances)
        ) {
          return normalizeSnapshotPaths(parsed);
        }
      }
    } catch {
      // Fallback to fresh seed if JSON is corrupted
    }
    const seed = createSeedState();
    this.saveState(seed);
    return seed;
  }

  private rebuildEngine() {
    this.balanceMap.clear();
    this.skuMap.clear();
    for (const b of this.state.balances) {
      this.balanceMap.set(b.skuId, b);
    }
    for (const s of this.state.skus) {
      this.skuMap.set(s.id, s);
    }
    this.ledgerEngine = new InventoryLedgerEngine(
      this.balanceMap,
      this.state.ledger,
      this.skuMap
    );
  }

  private saveState(snapshot: OmsStateSnapshot) {
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore storage quota errors
    }
  }

  private persist(): OmsStateSnapshot {
    this.state.balances = Array.from(this.balanceMap.values());
    this.saveState(this.state);
    return this.getStateSnapshot();
  }

  private syncChannelSnapshotsForSku(skuId: string) {
    const bal = this.balanceMap.get(skuId);
    if (!bal) return;
    const now = new Date().toISOString();
    for (const snap of this.state.channelSnapshots) {
      if (snap.skuId === skuId) {
        snap.ledgerAvailableQty = bal.availableQty;
        snap.reportedQty = bal.availableQty;
        snap.isMismatched = false;
        snap.lastCheckedAt = now;
      }
    }
  }

  public getStateSnapshot(): OmsStateSnapshot {
    return JSON.parse(JSON.stringify(this.state)) as OmsStateSnapshot;
  }

  public resetToSeed(): { ok: true; state: OmsStateSnapshot } {
    this.state = createSeedState();
    this.rebuildEngine();
    return { ok: true, state: this.persist() };
  }

  public createPo(payload: {
    supplierName: string;
    country: string;
    invoiceNumber: string;
    currency: 'EUR' | 'USD' | 'GBP';
    fxRate: number;
    intlShippingFeeKrw: number;
    customsDutyRatePct: number;
    vatRatePct: number;
    customsBrokerFeeKrw: number;
    awbTrackingNo: string;
    skuId: string;
    orderedQty: number;
    unitWholesalePrice: number;
    actorName?: string;
  }) {
    const sku = this.state.skus.find((s) => s.id === payload.skuId);
    const prod = sku ? this.state.products.find((p) => p.id === sku.productId) : null;
    if (!sku || !prod) {
      throw new Error('유효하지 않은 SKU입니다.');
    }

    const landed = calculateLandedCost({
      wholesalePriceForeign: Number(payload.unitWholesalePrice),
      currency: payload.currency,
      fxRate: Number(payload.fxRate),
      intlShippingFeeKrw: Number(payload.intlShippingFeeKrw),
      customsDutyRatePct: Number(payload.customsDutyRatePct),
      vatRatePct: Number(payload.vatRatePct),
      customsBrokerFeeKrw: Number(payload.customsBrokerFeeKrw),
      quantity: Number(payload.orderedQty),
    });

    const newPo: BoutiquePurchaseOrder = {
      id: `PO-${Date.now().toString().slice(-6)}`,
      poNumber: `PO-2026-${Math.floor(1300 + Math.random() * 800)}`,
      supplierName: payload.supplierName,
      country: payload.country,
      invoiceNumber: payload.invoiceNumber,
      currency: payload.currency,
      fxRate: Number(payload.fxRate),
      intlShippingFeeKrw: Number(payload.intlShippingFeeKrw),
      customsDutyRatePct: Number(payload.customsDutyRatePct),
      vatRatePct: Number(payload.vatRatePct),
      customsBrokerFeeKrw: Number(payload.customsBrokerFeeKrw),
      awbTrackingNo: payload.awbTrackingNo || 'DHL-PENDING',
      status: 'ORDERED',
      orderedAt: new Date().toISOString(),
      items: [
        {
          skuId: sku.id,
          skuCode: sku.skuCode,
          productName: `${prod.brand} ${prod.nameKo}`,
          orderedQty: Number(payload.orderedQty),
          receivedQty: 0,
          unitWholesalePrice: Number(payload.unitWholesalePrice),
          unitLandedCostKrw: landed.unitLandedKrw,
        },
      ],
    };

    this.state.purchaseOrders.unshift(newPo);
    sku.landedCostKrw = landed.unitLandedKrw;

    const bal = this.balanceMap.get(sku.id);
    if (bal) {
      bal.inboundExpectedQty += Number(payload.orderedQty);
      bal.updatedAt = new Date().toISOString();
    }

    this.state.auditLogs.unshift({
      id: `AUD-${Date.now()}`,
      actorRole: 'MD_SOURCING',
      actorName: payload.actorName ?? '김서연 (MD/소싱팀)',
      action: 'CREATE_PO',
      target: newPo.poNumber,
      detail: `${payload.supplierName} · ${sku.skuCode} ${payload.orderedQty}ea 발주 및 Landed Cost ₩${landed.unitLandedKrw.toLocaleString()} 반영`,
      createdAt: new Date().toISOString(),
    });

    return { ok: true, po: newPo, landed, state: this.persist() };
  }

  public parseReceiving(payload: { csvText: string; templateId: string }) {
    const template =
      this.state.excelTemplates.find((t) => t.id === payload.templateId) ??
      this.state.excelTemplates[0];
    const rows = parseAndValidateExcelRows(
      payload.csvText,
      template,
      this.state.skus,
      this.state.products
    );
    return { template, rows };
  }

  public async confirmReceiving(payload: {
    fileName: string;
    templateName: string;
    rows: ParsedExcelRow[];
    qcNotes?: string;
    actorName?: string;
  }) {
    const actorName = payload.actorName ?? '박지훈 (물류/창고팀)';
    const qcNotes = payload.qcNotes ?? '부티크 엑셀 입고 검수 통과';
    const validRows = payload.rows.filter((r) => r.isValid && r.matchedSkuId && r.qty > 0);
    if (validRows.length === 0) {
      throw new Error('입고 확정 가능한 유효 행이 없습니다.');
    }

    const batchId = `BATCH-${Date.now().toString().slice(-5)}`;
    const createdUnits = [];

    for (const row of validRows) {
      const sku = this.state.skus.find((s) => s.id === row.matchedSkuId)!;
      const prod = this.state.products.find((p) => p.id === sku.productId)!;

      await this.ledgerEngine.confirmInbound({
        skuId: sku.id,
        qty: row.qty,
        idempotencyKey: `${batchId}-${sku.id}-${row.qty}`,
        referenceType: 'EXCEL_BATCH',
        referenceId: batchId,
        actorName,
        memo: `${payload.fileName} 엑셀 자동 입고 확정 (+${row.qty}ea)`,
      });

      for (let q = 0; q < row.qty; q += 1) {
        const serialCode = `AT-${prod.brand.slice(0, 2)}26-${Math.floor(1000 + Math.random() * 8999)}`;
        const unit = {
          id: `UNIT-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          serialCode,
          skuId: sku.id,
          skuCode: sku.skuCode,
          productName: `${prod.brand} ${prod.nameKo}`,
          state: 'IN_STOCK' as const,
          hasDustbag: row.hasDustbag,
          hasOriginalBox: row.hasOriginalBox,
          hasGuaranteeCard: row.hasGuaranteeCard,
          hasExtraTag: true,
          qcPhotoUrls: [IMG_QC_DUSTBAG, prod.heroImageUrl],
          qcNotes,
          locationBin: `BIN-${prod.category.slice(0, 3)}-${Math.floor(10 + Math.random() * 80)}`,
          batchId,
          createdAt: new Date().toISOString(),
        };
        this.state.units.unshift(unit);
        createdUnits.push(unit);
      }

      const bal = this.balanceMap.get(sku.id);
      if (bal) {
        for (const snap of this.state.channelSnapshots) {
          if (snap.skuId === sku.id) {
            snap.ledgerAvailableQty = bal.availableQty;
            snap.isMismatched = snap.reportedQty !== bal.availableQty;
          }
        }
      }
    }

    const batch = {
      id: batchId,
      fileName: payload.fileName || 'boutique_inbound.csv',
      templateName: payload.templateName || '표준 템플릿',
      totalRows: payload.rows.length,
      validRows: validRows.length,
      errorRows: payload.rows.length - validRows.length,
      confirmedBy: actorName,
      confirmedAt: new Date().toISOString(),
    };
    this.state.excelBatches.unshift(batch);

    this.state.auditLogs.unshift({
      id: `AUD-${Date.now()}`,
      actorRole: 'WAREHOUSE_LOGISTICS',
      actorName,
      action: 'EXCEL_INBOUND_CONFIRM',
      target: batchId,
      detail: `${validRows.length}개 행 입고 확정 및 개체 ${createdUnits.length}건 시리얼 생성`,
      createdAt: new Date().toISOString(),
    });

    return { ok: true, batch, createdUnits, state: this.persist() };
  }

  public async runConcurrencyTest(payload: { skuId: string; concurrentCount?: number }) {
    const concurrentCount = payload.concurrentCount ?? 5;
    const sku = this.state.skus.find((s) => s.id === payload.skuId);
    const prod = sku ? this.state.products.find((p) => p.id === sku.productId) : null;
    if (!sku || !prod) {
      throw new Error('SKU를 찾을 수 없습니다.');
    }

    const batchTag = Date.now().toString().slice(-5);
    const sharedDuplicateKey = `SIM-DUP-${batchTag}`;
    const requests = Array.from({ length: concurrentCount }).map((_, idx) => {
      const idempotencyKey =
        idx === concurrentCount - 1
          ? sharedDuplicateKey
          : idx === 0
            ? sharedDuplicateKey
            : `SIM-${batchTag}-${idx}`;
      const orderNo = `SIM-ORD-${batchTag}-${idx + 1}`;
      return this.ledgerEngine
        .reserveForOrder({
          skuId: sku.id,
          qty: 1,
          idempotencyKey,
          orderNumber: orderNo,
          actorName: 'CONCURRENCY_SIMULATOR',
          memo: `동시성 선점 테스트 요청 #${idx + 1}`,
        })
        .then((result) => ({ attempt: idx + 1, idempotencyKey, orderNo, ...result }));
    });

    const results = await Promise.all(requests);

    for (const r of results) {
      if (r.ok) {
        const assignedUnit = this.state.units.find(
          (u) => u.skuId === sku.id && u.state === 'IN_STOCK'
        );
        if (assignedUnit) assignedUnit.state = 'RESERVED';
        this.state.orders.unshift({
          id: `ORD-${Date.now()}-${r.attempt}`,
          orderNumber: r.orderNo,
          channelCode: 'KREAM',
          externalOrderId: `SIM-${r.orderNo}`,
          idempotencyKey: r.idempotencyKey,
          customerName: `동시주문 고객 #${r.attempt}`,
          customerPhone: '010-0000-0000',
          shippingAddress: '서울시 강남구 테헤란로 (동시성 검증 주문)',
          memberTier: 'STANDARD',
          skuId: sku.id,
          skuCode: sku.skuCode,
          productName: `${prod.brand} ${prod.nameKo}`,
          productImageUrl: prod.heroImageUrl,
          assignedUnitSerial: assignedUnit?.serialCode ?? null,
          qcPhotoUrls: assignedUnit?.qcPhotoUrls ?? [IMG_QC_DUSTBAG],
          qty: 1,
          unitPriceKrw: sku.baseRetailPriceKrw,
          unitLandedCostKrw: sku.landedCostKrw,
          channelFeeKrw: Math.round(sku.baseRetailPriceKrw * 0.085),
          pgFeeKrw: 0,
          netMarginKrw:
            sku.baseRetailPriceKrw -
            sku.landedCostKrw -
            Math.round(sku.baseRetailPriceKrw * 0.085),
          status: 'RESERVED',
          courierName: null,
          trackingNumber: null,
          createdAt: new Date().toISOString(),
          shippedAt: null,
        });
      }
    }

    const bal = this.balanceMap.get(sku.id);
    if (bal) {
      for (const snap of this.state.channelSnapshots) {
        if (snap.skuId === sku.id) {
          snap.ledgerAvailableQty = bal.availableQty;
          snap.isMismatched = snap.reportedQty !== bal.availableQty;
        }
      }
    }

    return { ok: true, results, state: this.persist() };
  }

  public async adjustCycleCount(payload: {
    skuId: string;
    actualPhysicalQty: number;
    memo: string;
    actorName?: string;
  }) {
    const actorName = payload.actorName ?? '박지훈 (물류/창고팀)';
    const result = await this.ledgerEngine.adjustCycleCount({
      skuId: payload.skuId,
      actualPhysicalQty: Number(payload.actualPhysicalQty),
      idempotencyKey: `CC-${payload.skuId}-${Date.now()}`,
      actorName,
      memo: payload.memo || '정기 재고 실사 조정',
    });

    this.syncChannelSnapshotsForSku(payload.skuId);
    this.state.auditLogs.unshift({
      id: `AUD-${Date.now()}`,
      actorRole: 'WAREHOUSE_LOGISTICS',
      actorName,
      action: 'CYCLE_COUNT_ADJUST',
      target: payload.skuId,
      detail: `실사 물리재고 ${payload.actualPhysicalQty}ea 조정 및 채널 동기화 완료`,
      createdAt: new Date().toISOString(),
    });
    return { ok: true, result, state: this.persist() };
  }

  public requestPresignedMedia(payload: {
    productId: string;
    fileName: string;
    assetType: 'STUDIO' | 'QC_INSPECTION' | 'COMPONENT' | 'DETAIL_BANNER';
    mimeType?: string;
    sizeBytes?: number;
  }) {
    const prod = this.state.products.find((p) => p.id === payload.productId);
    const brandSlug = (prod?.brand ?? 'luxury').toLowerCase().replace(/\s+/g, '-');
    const hash = Math.random().toString(36).slice(2, 8);
    const cleanName = payload.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const objectKey = `products/${brandSlug}/${payload.productId}/${payload.assetType.toLowerCase()}_${hash}_${cleanName}`;
    const presignedUploadUrl = `https://r2-upload.atelier-ops.internal/atelier-media/${objectKey}?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Expires=300&sig=${hash}`;
    const cdnUrl = prod?.heroImageUrl ?? IMG_QC_DUSTBAG;

    const asset = {
      id: `MED-${Date.now()}`,
      productId: payload.productId,
      objectKey,
      cdnUrl,
      assetType: payload.assetType,
      mimeType: payload.mimeType ?? 'image/webp',
      sizeBytes: payload.sizeBytes ?? 245000,
      uploadedAt: new Date().toISOString(),
    };
    this.state.mediaAssets.unshift(asset);
    return { ok: true, presignedUploadUrl, asset, state: this.persist() };
  }

  public saveBuilder(payload: {
    productId: string;
    blocks: DetailPageBlock[];
    isPublished: boolean;
  }) {
    const existing = this.state.detailTemplates.find((t) => t.productId === payload.productId);
    if (existing) {
      existing.blocks = payload.blocks;
      existing.isPublished = payload.isPublished;
      existing.updatedAt = new Date().toISOString();
    } else {
      const prod = this.state.products.find((p) => p.id === payload.productId);
      this.state.detailTemplates.push({
        productId: payload.productId,
        categoryType: prod?.category ?? 'BAG',
        blocks: payload.blocks,
        isPublished: payload.isPublished,
        updatedAt: new Date().toISOString(),
      });
    }
    return { ok: true, state: this.persist() };
  }

  public syncChannels(payload?: { skuId?: string }) {
    const skuId = payload?.skuId;
    const now = new Date().toISOString();
    let fixedCount = 0;

    for (const snap of this.state.channelSnapshots) {
      if (!skuId || snap.skuId === skuId) {
        const bal = this.balanceMap.get(snap.skuId);
        if (bal) {
          if (snap.reportedQty !== bal.availableQty) fixedCount += 1;
          snap.ledgerAvailableQty = bal.availableQty;
          snap.reportedQty = bal.availableQty;
          snap.isMismatched = false;
          snap.lastCheckedAt = now;
        }
      }
    }

    this.state.auditLogs.unshift({
      id: `AUD-${Date.now()}`,
      actorRole: 'ONLINE_OPS',
      actorName: '강민혁 (온라인운영팀)',
      action: 'CHANNEL_STOCK_RESYNC',
      target: skuId ?? 'ALL_CHANNELS',
      detail: `원장 가용재고 기준 전 채널 동기화 완료 (${fixedCount}건 불일치 해소)`,
      createdAt: now,
    });

    return { ok: true, fixedCount, state: this.persist() };
  }

  public updateChannelRule(payload: {
    channelCode: SalesChannelCode;
    commissionRatePct: number;
    targetMarginPct: number;
    fxBufferPct: number;
  }) {
    const rule = this.state.channelRules.find((r) => r.channelCode === payload.channelCode);
    if (!rule) {
      throw new Error('채널을 찾을 수 없습니다.');
    }

    rule.commissionRatePct = Number(payload.commissionRatePct);
    rule.targetMarginPct = Number(payload.targetMarginPct);
    rule.fxBufferPct = Number(payload.fxBufferPct);

    const now = new Date().toISOString();
    for (const listing of this.state.channelListings) {
      if (listing.channelCode === payload.channelCode) {
        const sku = this.state.skus.find((s) => s.id === listing.skuId);
        if (sku) {
          const calc = calculateChannelPrice(sku.landedCostKrw, rule, 'STANDARD');
          listing.commissionRatePct = rule.commissionRatePct;
          listing.targetMarginPct = rule.targetMarginPct;
          listing.listedPriceKrw = calc.listedPriceKrw;
          listing.expectedNetMarginKrw = calc.expectedNetMarginKrw;
          listing.expectedNetMarginPct = calc.expectedNetMarginPct;
          listing.lastSyncedAt = now;
        }
      }
    }

    return { ok: true, state: this.persist() };
  }

  public togglePreOrder(payload: { productId: string }) {
    const prod = this.state.products.find((p) => p.id === payload.productId);
    if (prod) {
      prod.isPreOrder = !prod.isPreOrder;
    }
    return { ok: true, state: this.persist() };
  }

  public async checkoutStorefront(payload: {
    skuId: string;
    qty?: number;
    customerName: string;
    customerPhone: string;
    shippingAddress: string;
    memberTier?: MemberTier;
    channelCode?: SalesChannelCode;
  }) {
    const qty = payload.qty ?? 1;
    const memberTier = payload.memberTier ?? 'STANDARD';
    const channelCode = payload.channelCode ?? 'D2C';

    const sku = this.state.skus.find((s) => s.id === payload.skuId);
    const prod = sku ? this.state.products.find((p) => p.id === sku.productId) : null;
    if (!sku || !prod) {
      throw new Error('상품 SKU 정보를 찾을 수 없습니다.');
    }

    const orderNumber = `ORD-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 899)}`;
    const idempotencyKey = `WEB-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const reserveRes = await this.ledgerEngine.reserveForOrder({
      skuId: sku.id,
      qty,
      idempotencyKey,
      orderNumber,
      actorName: 'D2C_CHECKOUT_ENGINE',
      memo: `${channelCode} 결제 완료 -> 재고 선점 (${payload.customerName})`,
    });

    if (!reserveRes.ok) {
      throw new Error('가용 재고가 부족하여 주문을 진행할 수 없습니다.');
    }

    const rule =
      this.state.channelRules.find((r) => r.channelCode === channelCode) ??
      this.state.channelRules[0];
    const pricing = calculateChannelPrice(sku.landedCostKrw, rule, memberTier);

    const unit = this.state.units.find(
      (u) => u.skuId === sku.id && u.state === 'IN_STOCK'
    );
    if (unit) unit.state = 'RESERVED';

    const newOrder = {
      id: `ORD-${Date.now()}`,
      orderNumber,
      channelCode,
      externalOrderId: `${channelCode}-${Math.floor(10000 + Math.random() * 89999)}`,
      idempotencyKey,
      customerName: payload.customerName,
      customerPhone: payload.customerPhone,
      shippingAddress: payload.shippingAddress,
      memberTier,
      skuId: sku.id,
      skuCode: sku.skuCode,
      productName: `${prod.brand} ${prod.nameKo}`,
      productImageUrl: prod.heroImageUrl,
      assignedUnitSerial: unit?.serialCode ?? null,
      qcPhotoUrls: unit?.qcPhotoUrls ?? [IMG_QC_DUSTBAG, prod.heroImageUrl],
      qty,
      unitPriceKrw: pricing.listedPriceKrw,
      unitLandedCostKrw: sku.landedCostKrw,
      channelFeeKrw: pricing.channelFeeKrw * qty,
      pgFeeKrw: pricing.pgFeeKrw * qty,
      netMarginKrw: pricing.expectedNetMarginKrw * qty,
      status: 'RESERVED' as const,
      courierName: null,
      trackingNumber: null,
      createdAt: new Date().toISOString(),
      shippedAt: null,
    };

    this.state.orders.unshift(newOrder);
    this.syncChannelSnapshotsForSku(sku.id);

    this.state.alimtalkLogs.unshift({
      id: `ALM-${Date.now()}`,
      orderId: newOrder.id,
      orderNumber: newOrder.orderNumber,
      templateCode: 'ATELIER_ORDER_RESERVED',
      recipientPhone: payload.customerPhone,
      messagePreview: `[ATELIER] ${payload.customerName}님, 주문(${orderNumber})이 접수되어 정품 개체(${unit?.serialCode ?? '배정대기'})가 선점되었습니다.`,
      status: 'SENT',
      sentAt: new Date().toISOString(),
    });

    return { ok: true, order: newOrder, state: this.persist() };
  }

  public async shipOrder(
    orderId: string,
    payload: {
      serialCode: string;
      courierName?: string;
      trackingNumber?: string;
      actorName?: string;
    }
  ) {
    const order = this.state.orders.find((o) => o.id === orderId);
    if (!order) {
      throw new Error('주문을 찾을 수 없습니다.');
    }
    if (order.status === 'SHIPPED' || order.status === 'DELIVERED') {
      throw new Error('이미 출고 완료된 주문입니다.');
    }

    const courierName = payload.courierName ?? 'CJ대한통운(안심특송)';
    const actorName = payload.actorName ?? '박지훈 (물류/창고팀)';
    const finalTracking =
      payload.trackingNumber?.trim() || `6849${Math.floor(10000000 + Math.random() * 89999999)}`;
    const finalSerial =
      payload.serialCode || order.assignedUnitSerial || `AT-QC-${Date.now().toString().slice(-4)}`;

    await this.ledgerEngine.confirmShipment({
      skuId: order.skuId,
      qty: order.qty,
      idempotencyKey: `SHIP-${order.id}`,
      orderNumber: order.orderNumber,
      actorName,
      serialCode: finalSerial,
    });

    const unit = this.state.units.find(
      (u) => u.serialCode === finalSerial || (u.skuId === order.skuId && u.state === 'RESERVED')
    );
    if (unit) {
      unit.state = 'SHIPPED';
    }

    order.assignedUnitSerial = finalSerial;
    order.courierName = courierName;
    order.trackingNumber = finalTracking;
    order.status = 'SHIPPED';
    order.shippedAt = new Date().toISOString();

    this.syncChannelSnapshotsForSku(order.skuId);

    this.state.alimtalkLogs.unshift({
      id: `ALM-${Date.now()}`,
      orderId: order.id,
      orderNumber: order.orderNumber,
      templateCode: 'ATELIER_SHIPPED_TRACKING',
      recipientPhone: order.customerPhone,
      messagePreview: `[ATELIER] ${order.customerName}님, 검수 완료된 상품(${finalSerial})이 ${courierName}(${finalTracking})으로 발송되었습니다.`,
      status: 'SENT',
      sentAt: new Date().toISOString(),
    });

    this.state.auditLogs.unshift({
      id: `AUD-${Date.now()}`,
      actorRole: 'WAREHOUSE_LOGISTICS',
      actorName,
      action: 'SHIPMENT_DISPATCH',
      target: order.orderNumber,
      detail: `개체 ${finalSerial} 출고 검수 완료 및 송장(${finalTracking}) 전 채널 반영`,
      createdAt: new Date().toISOString(),
    });

    return { ok: true, order, state: this.persist() };
  }

  public replyCsTicket(
    ticketId: string,
    payload: { text: string; resolve?: boolean; actorName?: string }
  ) {
    const ticket = this.state.csTickets.find((t) => t.id === ticketId);
    if (!ticket) {
      throw new Error('CS 티켓을 찾을 수 없습니다.');
    }

    ticket.messages.push({
      id: `MSG-${Date.now()}`,
      sender: 'AGENT',
      authorName: payload.actorName ?? '윤서아 (CS팀)',
      text: payload.text,
      timestamp: new Date().toISOString(),
    });
    ticket.status = payload.resolve ? 'RESOLVED' : 'IN_PROGRESS';

    return { ok: true, ticket, state: this.persist() };
  }

  public async createRma(payload: {
    orderId: string;
    requestType?: 'RETURN' | 'EXCHANGE';
    reason: string;
  }) {
    const order = this.state.orders.find((o) => o.id === payload.orderId);
    if (!order) {
      throw new Error('주문을 찾을 수 없습니다.');
    }

    const rmaNumber = `RMA-2026-${Math.floor(1100 + Math.random() * 800)}`;
    await this.ledgerEngine.receiveRmaReturn({
      skuId: order.skuId,
      qty: order.qty,
      idempotencyKey: `RMA-RCV-${rmaNumber}`,
      rmaNumber,
      actorName: '윤서아 (CS팀)',
    });

    const rma = {
      id: `RMA-${Date.now()}`,
      rmaNumber,
      orderId: order.id,
      orderNumber: order.orderNumber,
      skuId: order.skuId,
      skuCode: order.skuCode,
      productName: order.productName,
      unitSerialCode: order.assignedUnitSerial,
      requestType: payload.requestType ?? ('RETURN' as const),
      reason: payload.reason,
      inspectionGrade: 'PENDING' as const,
      inspectorNote: '',
      restockedToLedger: false,
      refundAmountKrw: order.unitPriceKrw * order.qty,
      createdAt: new Date().toISOString(),
      inspectedAt: null,
    };
    this.state.rmaRequests.unshift(rma);
    order.status = 'RMA_REQUESTED';

    this.state.alimtalkLogs.unshift({
      id: `ALM-${Date.now()}`,
      orderId: order.id,
      orderNumber: order.orderNumber,
      templateCode: 'ATELIER_RMA_RECEIVED',
      recipientPhone: order.customerPhone,
      messagePreview: `[ATELIER] ${order.customerName}님, ${rmaNumber} 회수 입고가 확인되어 QC 검수가 진행됩니다.`,
      status: 'SENT',
      sentAt: new Date().toISOString(),
    });

    return { ok: true, rma, state: this.persist() };
  }

  public async inspectRma(
    rmaId: string,
    payload: {
      grade: Exclude<RmaInspectionGrade, 'PENDING'>;
      inspectorNote?: string;
      actorName?: string;
    }
  ) {
    const rma = this.state.rmaRequests.find((r) => r.id === rmaId);
    if (!rma) {
      throw new Error('RMA 요청을 찾을 수 없습니다.');
    }
    if (rma.inspectionGrade !== 'PENDING') {
      throw new Error('이미 검수 판정이 완료된 RMA 건입니다.');
    }

    const actorName = payload.actorName ?? '최유리 (물류/QC팀)';
    const inspectorNote = payload.inspectorNote ?? '';
    const result = await this.ledgerEngine.completeRmaInspection({
      skuId: rma.skuId,
      qty: 1,
      grade: payload.grade,
      idempotencyKey: `RMA-INSP-${rma.id}`,
      rmaNumber: rma.rmaNumber,
      actorName,
      inspectorNote,
    });

    rma.inspectionGrade = payload.grade;
    rma.inspectorNote = inspectorNote;
    rma.restockedToLedger = result.restocked;
    rma.inspectedAt = new Date().toISOString();

    const order = this.state.orders.find((o) => o.id === rma.orderId);
    if (order) {
      order.status = 'RETURNED';
      this.state.alimtalkLogs.unshift({
        id: `ALM-${Date.now()}`,
        orderId: order.id,
        orderNumber: order.orderNumber,
        templateCode:
          payload.grade === 'RESALE_READY' ? 'ATELIER_RMA_REFUND_DONE' : 'ATELIER_RMA_HOLD_NOTICE',
        recipientPhone: order.customerPhone,
        messagePreview:
          payload.grade === 'RESALE_READY'
            ? `[ATELIER] ${order.customerName}님, 반품 검수 정상 통과되어 ₩${rma.refundAmountKrw.toLocaleString()} 환불 처리가 완료되었습니다.`
            : `[ATELIER] ${order.customerName}님, 반품 검수 결과(${payload.grade}) 확인되어 CS 담당자가 별도 안내드릴 예정입니다.`,
        status: 'SENT',
        sentAt: new Date().toISOString(),
      });
    }

    if (rma.unitSerialCode) {
      const unit = this.state.units.find((u) => u.serialCode === rma.unitSerialCode);
      if (unit) {
        unit.state = payload.grade === 'RESALE_READY' ? 'IN_STOCK' : payload.grade;
        unit.qcNotes = `[RMA 검수] ${inspectorNote}`;
      }
    }

    if (result.restocked) {
      this.syncChannelSnapshotsForSku(rma.skuId);
    }

    this.state.auditLogs.unshift({
      id: `AUD-${Date.now()}`,
      actorRole: 'WAREHOUSE_LOGISTICS',
      actorName,
      action: 'RMA_INSPECTION_COMPLETE',
      target: rma.rmaNumber,
      detail: `${payload.grade} 판정 -> ${result.restocked ? '가용재고 1ea 자동 복원 & 채널 동기화' : 'B급/수선 격리 (가용재고 미복원)'}`,
      createdAt: new Date().toISOString(),
    });

    return { ok: true, rma, result, state: this.persist() };
  }
}
