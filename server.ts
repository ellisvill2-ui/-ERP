import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  calculateChannelPrice,
  calculateLandedCost,
  parseAndValidateExcelRows,
} from './src/server/domain/ledgerEngine';
import { IMG_QC_DUSTBAG } from './src/server/seedData';
import { omsStore } from './src/server/store';
import type {
  BoutiquePurchaseOrder,
  DepartmentRole,
  DetailPageBlock,
  LandedCostInput,
  MemberTier,
  RmaInspectionGrade,
  SalesChannelCode,
} from './src/shared/types';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  // ==========================================================================
  // 1. BOOTSTRAP / FULL SNAPSHOT / RESET / SCHEMA INSPECTOR
  // ==========================================================================
  app.get('/api/state', (_req, res) => {
    res.json(omsStore.state);
  });

  app.post('/api/reset-demo', (_req, res) => {
    const fresh = omsStore.resetToSeed();
    res.json({ ok: true, state: fresh });
  });

  app.get('/api/schema', (_req, res) => {
    const schemaPath = path.resolve(process.cwd(), 'prisma/schema.prisma');
    const schema = fs.existsSync(schemaPath)
      ? fs.readFileSync(schemaPath, 'utf-8')
      : '// schema.prisma not found';
    res.json({ schema });
  });

  // ==========================================================================
  // 2. SOURCING, CUSTOMS & LANDED COST
  // ==========================================================================
  app.post('/api/sourcing/calculate-cost', (req, res) => {
    const input = req.body as LandedCostInput;
    const breakdown = calculateLandedCost(input);
    res.json(breakdown);
  });

  app.post('/api/sourcing/po', (req, res) => {
    const {
      supplierName,
      country,
      invoiceNumber,
      currency,
      fxRate,
      intlShippingFeeKrw,
      customsDutyRatePct,
      vatRatePct,
      customsBrokerFeeKrw,
      awbTrackingNo,
      skuId,
      orderedQty,
      unitWholesalePrice,
      actorName = '김서연 (MD/소싱팀)',
    } = req.body as {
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
    };

    const sku = omsStore.state.skus.find((s) => s.id === skuId);
    const prod = sku ? omsStore.state.products.find((p) => p.id === sku.productId) : null;
    if (!sku || !prod) {
      res.status(400).json({ error: '유효하지 않은 SKU입니다.' });
      return;
    }

    const landed = calculateLandedCost({
      wholesalePriceForeign: Number(unitWholesalePrice),
      currency,
      fxRate: Number(fxRate),
      intlShippingFeeKrw: Number(intlShippingFeeKrw),
      customsDutyRatePct: Number(customsDutyRatePct),
      vatRatePct: Number(vatRatePct),
      customsBrokerFeeKrw: Number(customsBrokerFeeKrw),
      quantity: Number(orderedQty),
    });

    const newPo: BoutiquePurchaseOrder = {
      id: `PO-${Date.now().toString().slice(-6)}`,
      poNumber: `PO-2026-${Math.floor(1300 + Math.random() * 800)}`,
      supplierName,
      country,
      invoiceNumber,
      currency,
      fxRate: Number(fxRate),
      intlShippingFeeKrw: Number(intlShippingFeeKrw),
      customsDutyRatePct: Number(customsDutyRatePct),
      vatRatePct: Number(vatRatePct),
      customsBrokerFeeKrw: Number(customsBrokerFeeKrw),
      awbTrackingNo: awbTrackingNo || 'DHL-PENDING',
      status: 'ORDERED',
      orderedAt: new Date().toISOString(),
      items: [
        {
          skuId: sku.id,
          skuCode: sku.skuCode,
          productName: `${prod.brand} ${prod.nameKo}`,
          orderedQty: Number(orderedQty),
          receivedQty: 0,
          unitWholesalePrice: Number(unitWholesalePrice),
          unitLandedCostKrw: landed.unitLandedKrw,
        },
      ],
    };

    omsStore.state.purchaseOrders.unshift(newPo);
    sku.landedCostKrw = landed.unitLandedKrw;

    // Increment inboundExpectedQty on balance
    const bal = omsStore.state.balances.find((b) => b.skuId === sku.id);
    if (bal) {
      bal.inboundExpectedQty += Number(orderedQty);
      bal.updatedAt = new Date().toISOString();
    }

    omsStore.state.auditLogs.unshift({
      id: `AUD-${Date.now()}`,
      actorRole: 'MD_SOURCING',
      actorName,
      action: 'CREATE_PO',
      target: newPo.poNumber,
      detail: `${supplierName} · ${sku.skuCode} ${orderedQty}ea 발주 및 Landed Cost ₩${landed.unitLandedKrw.toLocaleString()} 반영`,
      createdAt: new Date().toISOString(),
    });

    omsStore.persist();
    res.json({ ok: true, po: newPo, landed, state: omsStore.state });
  });

  // ==========================================================================
  // 3. EXCEL AUTO-RECEIVING & SERIALIZED UNIT REGISTRATION
  // ==========================================================================
  app.post('/api/receiving/parse', (req, res) => {
    const { csvText, templateId } = req.body as { csvText: string; templateId: string };
    const template =
      omsStore.state.excelTemplates.find((t) => t.id === templateId) ??
      omsStore.state.excelTemplates[0];
    const rows = parseAndValidateExcelRows(
      csvText,
      template,
      omsStore.state.skus,
      omsStore.state.products
    );
    res.json({ template, rows });
  });

  app.post('/api/receiving/confirm', async (req, res) => {
    try {
      const {
        fileName,
        templateName,
        rows,
        qcNotes = '부티크 엑셀 입고 검수 통과',
        actorName = '박지훈 (물류/창고팀)',
      } = req.body as {
        fileName: string;
        templateName: string;
        rows: Array<{
          matchedSkuId: string | null;
          rawSku: string;
          qty: number;
          isValid: boolean;
          hasDustbag: boolean;
          hasOriginalBox: boolean;
          hasGuaranteeCard: boolean;
        }>;
        qcNotes?: string;
        actorName?: string;
      };

      const validRows = rows.filter((r) => r.isValid && r.matchedSkuId && r.qty > 0);
      if (validRows.length === 0) {
        res.status(400).json({ error: '입고 확정 가능한 유효 행이 없습니다.' });
        return;
      }

      const batchId = `BATCH-${Date.now().toString().slice(-5)}`;
      const createdUnits = [];

      for (const row of validRows) {
        const sku = omsStore.state.skus.find((s) => s.id === row.matchedSkuId)!;
        const prod = omsStore.state.products.find((p) => p.id === sku.productId)!;

        await omsStore.ledgerEngine.confirmInbound({
          skuId: sku.id,
          qty: row.qty,
          idempotencyKey: `${batchId}-${sku.id}-${row.qty}`,
          referenceType: 'EXCEL_BATCH',
          referenceId: batchId,
          actorName,
          memo: `${fileName} 엑셀 자동 입고 확정 (+${row.qty}ea)`,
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
          omsStore.state.units.unshift(unit);
          createdUnits.push(unit);
        }

        // Keep channel snapshots updated with new ledger available
        const bal = omsStore.state.balances.find((b) => b.skuId === sku.id);
        if (bal) {
          for (const snap of omsStore.state.channelSnapshots) {
            if (snap.skuId === sku.id) {
              snap.ledgerAvailableQty = bal.availableQty;
              snap.isMismatched = snap.reportedQty !== bal.availableQty;
            }
          }
        }
      }

      const batchRecord = {
        id: batchId,
        fileName: fileName || 'boutique_inbound.csv',
        templateName: templateName || '표준 템플릿',
        totalRows: rows.length,
        validRows: validRows.length,
        errorRows: rows.length - validRows.length,
        confirmedBy: actorName,
        confirmedAt: new Date().toISOString(),
      };
      omsStore.state.excelBatches.unshift(batchRecord);

      omsStore.state.auditLogs.unshift({
        id: `AUD-${Date.now()}`,
        actorRole: 'WAREHOUSE_LOGISTICS',
        actorName,
        action: 'EXCEL_INBOUND_CONFIRM',
        target: batchId,
        detail: `${validRows.length}개 행 입고 확정 및 개체 ${createdUnits.length}건 시리얼 생성`,
        createdAt: new Date().toISOString(),
      });

      omsStore.persist();
      res.json({ ok: true, batch: batchRecord, createdUnits, state: omsStore.state });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // ==========================================================================
  // 4. INVENTORY LEDGER, CYCLE COUNT & CONCURRENCY LOCK SIMULATION
  // ==========================================================================
  app.post('/api/ledger/concurrency-test', async (req, res) => {
    const { skuId, concurrentCount = 5 } = req.body as {
      skuId: string;
      concurrentCount?: number;
    };

    const sku = omsStore.state.skus.find((s) => s.id === skuId);
    const prod = sku ? omsStore.state.products.find((p) => p.id === sku.productId) : null;
    if (!sku || !prod) {
      res.status(400).json({ error: 'SKU를 찾을 수 없습니다.' });
      return;
    }

    const batchTag = Date.now().toString().slice(-5);
    const sharedDuplicateKey = `SIM-DUP-${batchTag}`;
    const requests = Array.from({ length: concurrentCount }).map((_, idx) => {
      // Make last request reuse the first idempotencyKey to verify idempotency protection
      const idempotencyKey =
        idx === concurrentCount - 1 ? sharedDuplicateKey : idx === 0 ? sharedDuplicateKey : `SIM-${batchTag}-${idx}`;
      const orderNo = `SIM-ORD-${batchTag}-${idx + 1}`;
      return omsStore.ledgerEngine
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

    // Create real order rows for succeeded reservations so everything stays 100% consistent
    for (const r of results) {
      if (r.ok) {
        const assignedUnit = omsStore.state.units.find(
          (u) => u.skuId === sku.id && u.state === 'IN_STOCK'
        );
        if (assignedUnit) assignedUnit.state = 'RESERVED';
        omsStore.state.orders.unshift({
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
          netMarginKrw: sku.baseRetailPriceKrw - sku.landedCostKrw - Math.round(sku.baseRetailPriceKrw * 0.085),
          status: 'RESERVED',
          courierName: null,
          trackingNumber: null,
          createdAt: new Date().toISOString(),
          shippedAt: null,
        });
      }
    }

    const bal = omsStore.state.balances.find((b) => b.skuId === sku.id);
    if (bal) {
      for (const snap of omsStore.state.channelSnapshots) {
        if (snap.skuId === sku.id) {
          snap.ledgerAvailableQty = bal.availableQty;
          snap.isMismatched = snap.reportedQty !== bal.availableQty;
        }
      }
    }

    omsStore.persist();
    res.json({ ok: true, results, state: omsStore.state });
  });

  app.post('/api/ledger/cycle-count', async (req, res) => {
    try {
      const { skuId, actualPhysicalQty, memo, actorName = '박지훈 (물류/창고팀)' } = req.body as {
        skuId: string;
        actualPhysicalQty: number;
        memo: string;
        actorName?: string;
      };
      const result = await omsStore.ledgerEngine.adjustCycleCount({
        skuId,
        actualPhysicalQty: Number(actualPhysicalQty),
        idempotencyKey: `CC-${skuId}-${Date.now()}`,
        actorName,
        memo: memo || '정기 재고 실사 조정',
      });

      omsStore.syncChannelSnapshotsForSku(skuId);
      omsStore.state.auditLogs.unshift({
        id: `AUD-${Date.now()}`,
        actorRole: 'WAREHOUSE_LOGISTICS',
        actorName,
        action: 'CYCLE_COUNT_ADJUST',
        target: skuId,
        detail: `실사 물리재고 ${actualPhysicalQty}ea 조정 및 채널 동기화 완료`,
        createdAt: new Date().toISOString(),
      });
      omsStore.persist();
      res.json({ ok: true, result, state: omsStore.state });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // ==========================================================================
  // 5. CLOUD R2/S3 MEDIA & DETAIL PAGE BUILDER
  // ==========================================================================
  app.post('/api/media/presigned-url', (req, res) => {
    const { productId, fileName, assetType, mimeType = 'image/webp', sizeBytes = 245000 } = req.body as {
      productId: string;
      fileName: string;
      assetType: 'STUDIO' | 'QC_INSPECTION' | 'COMPONENT' | 'DETAIL_BANNER';
      mimeType?: string;
      sizeBytes?: number;
    };
    const prod = omsStore.state.products.find((p) => p.id === productId);
    const brandSlug = (prod?.brand ?? 'luxury').toLowerCase().replace(/\s+/g, '-');
    const hash = Math.random().toString(36).slice(2, 8);
    const cleanName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const objectKey = `products/${brandSlug}/${productId}/${assetType.toLowerCase()}_${hash}_${cleanName}`;
    const presignedUploadUrl = `https://r2-upload.atelier-ops.internal/atelier-media/${objectKey}?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Expires=300&sig=${hash}`;
    const cdnUrl = prod?.heroImageUrl ?? IMG_QC_DUSTBAG;

    const asset = {
      id: `MED-${Date.now()}`,
      productId,
      objectKey,
      cdnUrl,
      assetType,
      mimeType,
      sizeBytes,
      uploadedAt: new Date().toISOString(),
    };
    omsStore.state.mediaAssets.unshift(asset);
    omsStore.persist();
    res.json({ ok: true, presignedUploadUrl, asset, state: omsStore.state });
  });

  app.post('/api/builder/save', (req, res) => {
    const { productId, blocks, isPublished } = req.body as {
      productId: string;
      blocks: DetailPageBlock[];
      isPublished: boolean;
    };

    const existing = omsStore.state.detailTemplates.find((t) => t.productId === productId);
    if (existing) {
      existing.blocks = blocks;
      existing.isPublished = isPublished;
      existing.updatedAt = new Date().toISOString();
    } else {
      const prod = omsStore.state.products.find((p) => p.id === productId);
      omsStore.state.detailTemplates.push({
        productId,
        categoryType: prod?.category ?? 'BAG',
        blocks,
        isPublished,
        updatedAt: new Date().toISOString(),
      });
    }
    omsStore.persist();
    res.json({ ok: true, state: omsStore.state });
  });

  // ==========================================================================
  // 6. MULTI-CHANNEL PRICING & REAL-TIME INVENTORY SYNC
  // ==========================================================================
  app.post('/api/channels/sync', (req, res) => {
    const { skuId } = req.body as { skuId?: string };
    const now = new Date().toISOString();
    let fixedCount = 0;

    for (const snap of omsStore.state.channelSnapshots) {
      if (!skuId || snap.skuId === skuId) {
        const bal = omsStore.state.balances.find((b) => b.skuId === snap.skuId);
        if (bal) {
          if (snap.reportedQty !== bal.availableQty) fixedCount += 1;
          snap.ledgerAvailableQty = bal.availableQty;
          snap.reportedQty = bal.availableQty;
          snap.isMismatched = false;
          snap.lastCheckedAt = now;
        }
      }
    }

    omsStore.state.auditLogs.unshift({
      id: `AUD-${Date.now()}`,
      actorRole: 'ONLINE_OPS',
      actorName: '강민혁 (온라인운영팀)',
      action: 'CHANNEL_STOCK_RESYNC',
      target: skuId ?? 'ALL_CHANNELS',
      detail: `원장 가용재고 기준 전 채널 동기화 완료 (${fixedCount}건 불일치 해소)`,
      createdAt: now,
    });

    omsStore.persist();
    res.json({ ok: true, fixedCount, state: omsStore.state });
  });

  app.post('/api/channels/update-rule', (req, res) => {
    const { channelCode, commissionRatePct, targetMarginPct, fxBufferPct } = req.body as {
      channelCode: SalesChannelCode;
      commissionRatePct: number;
      targetMarginPct: number;
      fxBufferPct: number;
    };

    const rule = omsStore.state.channelRules.find((r) => r.channelCode === channelCode);
    if (!rule) {
      res.status(404).json({ error: '채널을 찾을 수 없습니다.' });
      return;
    }

    rule.commissionRatePct = Number(commissionRatePct);
    rule.targetMarginPct = Number(targetMarginPct);
    rule.fxBufferPct = Number(fxBufferPct);

    const now = new Date().toISOString();
    for (const listing of omsStore.state.channelListings) {
      if (listing.channelCode === channelCode) {
        const sku = omsStore.state.skus.find((s) => s.id === listing.skuId);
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

    omsStore.persist();
    res.json({ ok: true, state: omsStore.state });
  });

  app.post('/api/products/toggle-preorder', (req, res) => {
    const { productId } = req.body as { productId: string };
    const prod = omsStore.state.products.find((p) => p.id === productId);
    if (prod) {
      prod.isPreOrder = !prod.isPreOrder;
      omsStore.persist();
    }
    res.json({ ok: true, state: omsStore.state });
  });

  // ==========================================================================
  // 7. UNIFIED ORDERS, D2C CHECKOUT & FULFILLMENT / SHIPMENT
  // ==========================================================================
  app.post('/api/storefront/checkout', async (req, res) => {
    try {
      const {
        skuId,
        qty = 1,
        customerName,
        customerPhone,
        shippingAddress,
        memberTier = 'STANDARD',
        channelCode = 'D2C',
      } = req.body as {
        skuId: string;
        qty?: number;
        customerName: string;
        customerPhone: string;
        shippingAddress: string;
        memberTier?: MemberTier;
        channelCode?: SalesChannelCode;
      };

      const sku = omsStore.state.skus.find((s) => s.id === skuId);
      const prod = sku ? omsStore.state.products.find((p) => p.id === sku.productId) : null;
      if (!sku || !prod) {
        res.status(400).json({ error: '상품 SKU 정보를 찾을 수 없습니다.' });
        return;
      }

      const orderNumber = `ORD-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 899)}`;
      const idempotencyKey = `WEB-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      const reserveRes = await omsStore.ledgerEngine.reserveForOrder({
        skuId: sku.id,
        qty,
        idempotencyKey,
        orderNumber,
        actorName: 'D2C_CHECKOUT_ENGINE',
        memo: `${channelCode} 결제 완료 -> 재고 선점 (${customerName})`,
      });

      if (!reserveRes.ok) {
        res.status(409).json({
          error: '가용 재고가 부족하여 주문을 진행할 수 없습니다.',
          reason: reserveRes.reason,
        });
        return;
      }

      const rule =
        omsStore.state.channelRules.find((r) => r.channelCode === channelCode) ??
        omsStore.state.channelRules[0];
      const pricing = calculateChannelPrice(sku.landedCostKrw, rule, memberTier);

      const unit = omsStore.state.units.find(
        (u) => u.skuId === sku.id && u.state === 'IN_STOCK'
      );
      if (unit) unit.state = 'RESERVED';

      const newOrder = {
        id: `ORD-${Date.now()}`,
        orderNumber,
        channelCode,
        externalOrderId: `${channelCode}-${Math.floor(10000 + Math.random() * 89999)}`,
        idempotencyKey,
        customerName,
        customerPhone,
        shippingAddress,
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

      omsStore.state.orders.unshift(newOrder);
      omsStore.syncChannelSnapshotsForSku(sku.id);

      // Dispatch Kakao Alimtalk log
      omsStore.state.alimtalkLogs.unshift({
        id: `ALM-${Date.now()}`,
        orderId: newOrder.id,
        orderNumber: newOrder.orderNumber,
        templateCode: 'ATELIER_ORDER_RESERVED',
        recipientPhone: customerPhone,
        messagePreview: `[ATELIER] ${customerName}님, 주문(${orderNumber})이 접수되어 정품 개체(${unit?.serialCode ?? '배정대기'})가 선점되었습니다.`,
        status: 'SENT',
        sentAt: new Date().toISOString(),
      });

      omsStore.persist();
      res.json({ ok: true, order: newOrder, state: omsStore.state });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/orders/:orderId/ship', async (req, res) => {
    try {
      const { orderId } = req.params;
      const {
        serialCode,
        courierName = 'CJ대한통운(안심특송)',
        trackingNumber,
        actorName = '박지훈 (물류/창고팀)',
      } = req.body as {
        serialCode: string;
        courierName?: string;
        trackingNumber?: string;
        actorName?: string;
      };

      const order = omsStore.state.orders.find((o) => o.id === orderId);
      if (!order) {
        res.status(404).json({ error: '주문을 찾을 수 없습니다.' });
        return;
      }
      if (order.status === 'SHIPPED' || order.status === 'DELIVERED') {
        res.status(400).json({ error: '이미 출고 완료된 주문입니다.' });
        return;
      }

      const finalTracking =
        trackingNumber?.trim() || `6849${Math.floor(10000000 + Math.random() * 89999999)}`;
      const finalSerial = serialCode || order.assignedUnitSerial || `AT-QC-${Date.now().toString().slice(-4)}`;

      await omsStore.ledgerEngine.confirmShipment({
        skuId: order.skuId,
        qty: order.qty,
        idempotencyKey: `SHIP-${order.id}`,
        orderNumber: order.orderNumber,
        actorName,
        serialCode: finalSerial,
      });

      const unit = omsStore.state.units.find(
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

      omsStore.syncChannelSnapshotsForSku(order.skuId);

      omsStore.state.alimtalkLogs.unshift({
        id: `ALM-${Date.now()}`,
        orderId: order.id,
        orderNumber: order.orderNumber,
        templateCode: 'ATELIER_SHIPPED_TRACKING',
        recipientPhone: order.customerPhone,
        messagePreview: `[ATELIER] ${order.customerName}님, 검수 완료된 상품(${finalSerial})이 ${courierName}(${finalTracking})으로 발송되었습니다.`,
        status: 'SENT',
        sentAt: new Date().toISOString(),
      });

      omsStore.state.auditLogs.unshift({
        id: `AUD-${Date.now()}`,
        actorRole: 'WAREHOUSE_LOGISTICS',
        actorName,
        action: 'SHIPMENT_DISPATCH',
        target: order.orderNumber,
        detail: `개체 ${finalSerial} 출고 검수 완료 및 송장(${finalTracking}) 전 채널 반영`,
        createdAt: new Date().toISOString(),
      });

      omsStore.persist();
      res.json({ ok: true, order, state: omsStore.state });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // ==========================================================================
  // 8. UNIFIED CS INBOX & RMA RETURN INSPECTION + RESTOCK
  // ==========================================================================
  app.post('/api/cs/tickets/:ticketId/reply', (req, res) => {
    const { ticketId } = req.params;
    const { text, resolve = false, actorName = '윤서아 (CS팀)' } = req.body as {
      text: string;
      resolve?: boolean;
      actorName?: string;
    };

    const ticket = omsStore.state.csTickets.find((t) => t.id === ticketId);
    if (!ticket) {
      res.status(404).json({ error: 'CS 티켓을 찾을 수 없습니다.' });
      return;
    }

    ticket.messages.push({
      id: `MSG-${Date.now()}`,
      sender: 'AGENT',
      authorName: actorName,
      text,
      timestamp: new Date().toISOString(),
    });
    ticket.status = resolve ? 'RESOLVED' : 'IN_PROGRESS';

    omsStore.persist();
    res.json({ ok: true, ticket, state: omsStore.state });
  });

  app.post('/api/rma', async (req, res) => {
    try {
      const { orderId, requestType = 'RETURN', reason } = req.body as {
        orderId: string;
        requestType?: 'RETURN' | 'EXCHANGE';
        reason: string;
      };
      const order = omsStore.state.orders.find((o) => o.id === orderId);
      if (!order) {
        res.status(404).json({ error: '주문을 찾을 수 없습니다.' });
        return;
      }

      const rmaNumber = `RMA-2026-${Math.floor(1100 + Math.random() * 800)}`;
      await omsStore.ledgerEngine.receiveRmaReturn({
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
        requestType,
        reason,
        inspectionGrade: 'PENDING' as const,
        inspectorNote: '',
        restockedToLedger: false,
        refundAmountKrw: order.unitPriceKrw * order.qty,
        createdAt: new Date().toISOString(),
        inspectedAt: null,
      };
      omsStore.state.rmaRequests.unshift(rma);
      order.status = 'RMA_REQUESTED';

      omsStore.state.alimtalkLogs.unshift({
        id: `ALM-${Date.now()}`,
        orderId: order.id,
        orderNumber: order.orderNumber,
        templateCode: 'ATELIER_RMA_RECEIVED',
        recipientPhone: order.customerPhone,
        messagePreview: `[ATELIER] ${order.customerName}님, ${rmaNumber} 회수 입고가 확인되어 QC 검수가 진행됩니다.`,
        status: 'SENT',
        sentAt: new Date().toISOString(),
      });

      omsStore.persist();
      res.json({ ok: true, rma, state: omsStore.state });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/rma/:rmaId/inspect', async (req, res) => {
    try {
      const { rmaId } = req.params;
      const {
        grade,
        inspectorNote = '',
        actorName = '최유리 (물류/QC팀)',
      } = req.body as {
        grade: Exclude<RmaInspectionGrade, 'PENDING'>;
        inspectorNote?: string;
        actorName?: string;
      };

      const rma = omsStore.state.rmaRequests.find((r) => r.id === rmaId);
      if (!rma) {
        res.status(404).json({ error: 'RMA 요청을 찾을 수 없습니다.' });
        return;
      }
      if (rma.inspectionGrade !== 'PENDING') {
        res.status(400).json({ error: '이미 검수 판정이 완료된 RMA 건입니다.' });
        return;
      }

      const result = await omsStore.ledgerEngine.completeRmaInspection({
        skuId: rma.skuId,
        qty: 1,
        grade,
        idempotencyKey: `RMA-INSP-${rma.id}`,
        rmaNumber: rma.rmaNumber,
        actorName,
        inspectorNote,
      });

      rma.inspectionGrade = grade;
      rma.inspectorNote = inspectorNote;
      rma.restockedToLedger = result.restocked;
      rma.inspectedAt = new Date().toISOString();

      const order = omsStore.state.orders.find((o) => o.id === rma.orderId);
      if (order) {
        order.status = 'RETURNED';
        omsStore.state.alimtalkLogs.unshift({
          id: `ALM-${Date.now()}`,
          orderId: order.id,
          orderNumber: order.orderNumber,
          templateCode:
            grade === 'RESALE_READY' ? 'ATELIER_RMA_REFUND_DONE' : 'ATELIER_RMA_HOLD_NOTICE',
          recipientPhone: order.customerPhone,
          messagePreview:
            grade === 'RESALE_READY'
              ? `[ATELIER] ${order.customerName}님, 반품 검수 정상 통과되어 ₩${rma.refundAmountKrw.toLocaleString()} 환불 처리가 완료되었습니다.`
              : `[ATELIER] ${order.customerName}님, 반품 검수 결과(${grade}) 확인되어 CS 담당자가 별도 안내드릴 예정입니다.`,
          status: 'SENT',
          sentAt: new Date().toISOString(),
        });
      }

      if (rma.unitSerialCode) {
        const unit = omsStore.state.units.find((u) => u.serialCode === rma.unitSerialCode);
        if (unit) {
          unit.state = grade === 'RESALE_READY' ? 'IN_STOCK' : grade;
          unit.qcNotes = `[RMA 검수] ${inspectorNote}`;
        }
      }

      if (result.restocked) {
        omsStore.syncChannelSnapshotsForSku(rma.skuId);
      }

      omsStore.state.auditLogs.unshift({
        id: `AUD-${Date.now()}`,
        actorRole: 'WAREHOUSE_LOGISTICS',
        actorName,
        action: 'RMA_INSPECTION_COMPLETE',
        target: rma.rmaNumber,
        detail: `${grade} 판정 -> ${result.restocked ? '가용재고 1ea 자동 복원 & 채널 동기화' : 'B급/수선 격리 (가용재고 미복원)'}`,
        createdAt: new Date().toISOString(),
      });

      omsStore.persist();
      res.json({ ok: true, rma, result, state: omsStore.state });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // ==========================================================================
  // VITE / STATIC SERVING
  // ==========================================================================
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ATELIER OPS server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
