import type {
  ChannelPricingRule,
  ExcelMappingTemplate,
  InventoryBalance,
  InventoryLedgerEntry,
  LandedCostBreakdown,
  LandedCostInput,
  MemberTier,
  ParsedExcelRow,
  Product,
  ProductCategory,
  ProductSku,
  RmaInspectionGrade,
} from '../../shared/types';

/**
 * 1. Landed Cost Calculator (해외 소싱 실제 매입원가 산정)
 * Calculates KRW total and per-unit landed cost combining FX, tariff, VAT, international shipping, and broker fee.
 */
export function calculateLandedCost(input: LandedCostInput): LandedCostBreakdown {
  const safeQty = Math.max(1, Math.floor(input.quantity));
  const foreignTotalKrw = Math.round(input.wholesalePriceForeign * safeQty * input.fxRate);
  const taxableBase = foreignTotalKrw + input.intlShippingFeeKrw;
  const dutyKrw = Math.round(taxableBase * (input.customsDutyRatePct / 100));
  const vatKrw = Math.round((taxableBase + dutyKrw) * (input.vatRatePct / 100));
  const shippingAndBrokerKrw = Math.round(input.intlShippingFeeKrw + input.customsBrokerFeeKrw);
  const totalLandedKrw = foreignTotalKrw + dutyKrw + vatKrw + shippingAndBrokerKrw;
  const unitLandedKrw = Math.round(totalLandedKrw / safeQty);

  return {
    foreignTotalKrw,
    dutyKrw,
    vatKrw,
    shippingAndBrokerKrw,
    totalLandedKrw,
    unitLandedKrw,
  };
}

/**
 * 2. Size Normalization Engine (EU / IT / US / CM -> Standard Internal Format)
 */
export function normalizeSize(
  rawSize: string,
  category: ProductCategory | 'UNKNOWN' = 'UNKNOWN'
): { normalized: string; system: 'EU' | 'IT' | 'US' | 'CM' | 'FREE'; warning?: string } {
  const cleaned = rawSize.trim().toUpperCase();
  if (!cleaned || cleaned === 'OS' || cleaned === 'ONE SIZE' || cleaned === 'FREE') {
    return { normalized: 'ONE SIZE', system: 'FREE' };
  }

  // Handle EU/IT shoe sizes like "EU 38.5", "38,5", "IT38"
  const commaNormalized = cleaned.replace(',', '.');
  const match = commaNormalized.match(/^(EU|IT|US|UK|KR|CM)?\s*([0-9]+(?:\.[05])?|[XSML]{1,3})$/);

  if (!match) {
    return {
      normalized: cleaned,
      system: 'FREE',
      warning: `비표준 사이즈 형식(${rawSize})`,
    };
  }

  const prefix = match[1] as 'EU' | 'IT' | 'US' | 'UK' | 'KR' | 'CM' | undefined;
  const value = match[2];

  if (['XS', 'S', 'M', 'L', 'XL', 'XXL'].includes(value)) {
    return { normalized: value, system: 'IT' };
  }

  const num = Number(value);
  if (prefix === 'CM' || prefix === 'KR' || (num >= 220 && num <= 300)) {
    // Convert KR mm/cm to EU approximation for shoes
    const approxEu = num >= 220 ? Math.round(((num - 220) / 5 + 35) * 2) / 2 : num;
    return { normalized: `EU ${approxEu}`, system: 'EU' };
  }

  if (prefix === 'US' && category === 'SHOES') {
    const euVal = Math.round((num + 31) * 2) / 2;
    return { normalized: `EU ${euVal}`, system: 'EU' };
  }

  if (prefix === 'IT' || (category === 'APPAREL' && num >= 36 && num <= 56)) {
    return { normalized: `IT ${value}`, system: 'IT' };
  }

  if (prefix === 'EU' || (num >= 34 && num <= 46)) {
    return { normalized: `EU ${value}`, system: 'EU' };
  }

  return { normalized: `${prefix ?? 'EU'} ${value}`, system: 'EU' };
}

/**
 * 3. Currency & Price Normalizer ("€1,450", "1.450,00 EUR", "$2,100")
 */
export function normalizeCurrencyPrice(rawPrice: string, defaultCurrency = 'EUR'): { amount: number; currency: string } {
  const trimmed = rawPrice.trim();
  let currency = defaultCurrency;
  if (trimmed.includes('€') || /EUR/i.test(trimmed)) currency = 'EUR';
  else if (trimmed.includes('$') || /USD/i.test(trimmed)) currency = 'USD';
  else if (trimmed.includes('£') || /GBP/i.test(trimmed)) currency = 'GBP';

  let numericPart = trimmed.replace(/[^0-9.,]/g, '');
  // European format e.g. 1.450,00 -> 1450.00
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(numericPart)) {
    numericPart = numericPart.replace(/\./g, '').replace(',', '.');
  } else {
    numericPart = numericPart.replace(/,/g, '');
  }

  const amount = Number.parseFloat(numericPart);
  return {
    amount: Number.isFinite(amount) ? amount : NaN,
    currency,
  };
}

/**
 * 4. CSV / Excel Row Parser & Validator using Boutique Mapping Template
 */
function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseAndValidateExcelRows(
  csvText: string,
  template: ExcelMappingTemplate,
  skus: ProductSku[],
  products: Product[]
): ParsedExcelRow[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) return [];

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const skuMap = new Map(skus.map((s) => [s.skuCode.toUpperCase(), s]));
  const productMap = new Map(products.map((p) => [p.id, p]));

  const idxOf = (colName?: string) => {
    if (!colName) return -1;
    return headers.findIndex((h) => h === colName.toLowerCase());
  };

  const skuIdx = idxOf(template.columnMapping.skuColumn);
  const sizeIdx = idxOf(template.columnMapping.sizeColumn);
  const qtyIdx = idxOf(template.columnMapping.qtyColumn);
  const priceIdx = idxOf(template.columnMapping.priceColumn);
  const currIdx = idxOf(template.columnMapping.currencyColumn);
  const compIdx = idxOf(template.columnMapping.componentsColumn);

  const rows: ParsedExcelRow[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cols = splitCsvLine(lines[i]);
    const rawSku = (skuIdx >= 0 ? cols[skuIdx] : cols[0] ?? '').trim();
    const rawSize = (sizeIdx >= 0 ? cols[sizeIdx] : cols[1] ?? '').trim();
    const rawQty = (qtyIdx >= 0 ? cols[qtyIdx] : cols[2] ?? '').trim();
    const rawPrice = (priceIdx >= 0 ? cols[priceIdx] : cols[3] ?? '').trim();
    const rawCurr = (currIdx >= 0 ? cols[currIdx] : 'EUR').trim() || 'EUR';
    const rawComp = (compIdx >= 0 ? cols[compIdx] : 'DUSTBAG,BOX,CARD').toUpperCase();

    const errors: string[] = [];
    const matchedSku = skuMap.get(rawSku.toUpperCase()) ?? null;
    const matchedProduct = matchedSku ? productMap.get(matchedSku.productId) ?? null : null;

    if (!rawSku) {
      errors.push('SKU 코드가 비어 있습니다');
    } else if (!matchedSku) {
      errors.push(`마스터 DB에 등록되지 않은 SKU(${rawSku})`);
    }

    const qty = Number.parseInt(rawQty, 10);
    if (!Number.isFinite(qty) || qty <= 0) {
      errors.push(`입고 수량 오류(${rawQty || '공란'}) — 1 이상의 정수 필요`);
    }

    const parsedPrice = normalizeCurrencyPrice(rawPrice, rawCurr);
    if (!Number.isFinite(parsedPrice.amount) || parsedPrice.amount <= 0) {
      errors.push(`매입 단가 형식 오류(${rawPrice || '공란'})`);
    }

    const sizeNorm = normalizeSize(rawSize, matchedProduct?.category ?? 'UNKNOWN');
    if (sizeNorm.warning) {
      errors.push(sizeNorm.warning);
    }

    rows.push({
      rowIndex: i + 1,
      rawSku,
      matchedSkuId: matchedSku?.id ?? null,
      matchedProductName: matchedProduct ? `${matchedProduct.brand} ${matchedProduct.nameKo}` : null,
      rawSize,
      normalizedSize: sizeNorm.normalized,
      qty: Number.isFinite(qty) ? qty : 0,
      rawPrice,
      normalizedPriceEur: Number.isFinite(parsedPrice.amount) ? parsedPrice.amount : 0,
      currency: parsedPrice.currency,
      hasDustbag: rawComp.includes('DUST') || rawComp.includes('더스트'),
      hasOriginalBox: rawComp.includes('BOX') || rawComp.includes('박스'),
      hasGuaranteeCard: rawComp.includes('CARD') || rawComp.includes('개런티') || rawComp.includes('AUTH'),
      isValid: errors.length === 0,
      errors,
    });
  }

  return rows;
}

/**
 * 5. Multi-Channel Automated Pricing Formula
 * Price = roundTo1000( (LandedCost * (1 + fxBuffer)) / (1 - targetMargin - commissionRate - pgFee) )
 */
export function calculateChannelPrice(
  landedCostKrw: number,
  rule: ChannelPricingRule,
  memberTier: MemberTier = 'STANDARD'
): {
  listedPriceKrw: number;
  channelFeeKrw: number;
  pgFeeKrw: number;
  expectedNetMarginKrw: number;
  expectedNetMarginPct: number;
} {
  const bufferedCost = landedCostKrw * (1 + rule.fxBufferPct / 100);
  const totalDeductionRatio =
    (rule.targetMarginPct + rule.commissionRatePct + rule.pgFeeRatePct) / 100;
  const safeDenominator = Math.max(0.15, 1 - totalDeductionRatio);
  const rawPrice = bufferedCost / safeDenominator;

  let tierMultiplier = 1;
  if (rule.channelCode === 'D2C') {
    if (memberTier === 'VIP') tierMultiplier = 0.95;
    if (memberTier === 'VVIP') tierMultiplier = 0.92;
  }

  const listedPriceKrw = Math.round((rawPrice * tierMultiplier) / 1000) * 1000;
  const channelFeeKrw = Math.round(listedPriceKrw * (rule.commissionRatePct / 100));
  const pgFeeKrw = Math.round(listedPriceKrw * (rule.pgFeeRatePct / 100));
  const expectedNetMarginKrw = listedPriceKrw - landedCostKrw - channelFeeKrw - pgFeeKrw;
  const expectedNetMarginPct =
    listedPriceKrw > 0 ? Math.round((expectedNetMarginKrw / listedPriceKrw) * 1000) / 10 : 0;

  return {
    listedPriceKrw,
    channelFeeKrw,
    pgFeeKrw,
    expectedNetMarginKrw,
    expectedNetMarginPct,
  };
}

/**
 * 6. Immutable Inventory Ledger Engine with Per-SKU Async Mutex Lock & Idempotency
 * Guarantees physical - reserved === available and zero overselling under concurrent requests.
 */
export class InventoryLedgerEngine {
  private locks = new Map<string, Promise<void>>();
  private idempotencyRegistry = new Set<string>();

  constructor(
    private balances: Map<string, InventoryBalance>,
    private ledger: InventoryLedgerEntry[],
    private skus: Map<string, ProductSku>
  ) {
    for (const entry of ledger) {
      this.idempotencyRegistry.add(entry.idempotencyKey);
    }
  }

  /**
   * Simulates PostgreSQL `SELECT ... FROM inventory_balance WHERE sku_id = $1 FOR UPDATE`
   */
  async withSkuLock<T>(skuId: string, fn: () => Promise<T> | T): Promise<T> {
    const prev = this.locks.get(skuId) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chained = prev.then(() => next);
    this.locks.set(skuId, chained);

    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (this.locks.get(skuId) === chained) {
        this.locks.delete(skuId);
      }
    }
  }

  private getBalanceOrThrow(skuId: string): InventoryBalance {
    const bal = this.balances.get(skuId);
    if (!bal) throw new Error(`SKU_NOT_FOUND: ${skuId}`);
    return bal;
  }

  private assertInvariant(bal: InventoryBalance) {
    if (bal.availableQty !== bal.physicalQty - bal.reservedQty) {
      throw new Error(`LEDGER_INVARIANT_VIOLATION: ${bal.skuId}`);
    }
    if (bal.availableQty < 0 || bal.physicalQty < 0 || bal.reservedQty < 0) {
      throw new Error(`NEGATIVE_STOCK_FORBIDDEN: ${bal.skuId}`);
    }
  }

  private appendEntry(entry: Omit<InventoryLedgerEntry, 'id' | 'createdAt'>): InventoryLedgerEntry {
    const fullEntry: InventoryLedgerEntry = {
      ...entry,
      id: `LED-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      createdAt: new Date().toISOString(),
    };
    this.ledger.unshift(fullEntry);
    this.idempotencyRegistry.add(entry.idempotencyKey);
    return fullEntry;
  }

  async confirmInbound(params: {
    skuId: string;
    qty: number;
    idempotencyKey: string;
    referenceType: 'PO' | 'EXCEL_BATCH';
    referenceId: string;
    actorName: string;
    memo: string;
  }): Promise<{ balance: InventoryBalance; entry: InventoryLedgerEntry; duplicate: boolean }> {
    if (params.qty <= 0) throw new Error('INBOUND_QTY_MUST_BE_POSITIVE');

    return this.withSkuLock(params.skuId, () => {
      const bal = this.getBalanceOrThrow(params.skuId);
      if (this.idempotencyRegistry.has(params.idempotencyKey)) {
        const existing = this.ledger.find((l) => l.idempotencyKey === params.idempotencyKey)!;
        return { balance: { ...bal }, entry: existing, duplicate: true };
      }

      const beforeAvailable = bal.availableQty;
      bal.physicalQty += params.qty;
      bal.availableQty = bal.physicalQty - bal.reservedQty;
      bal.inboundExpectedQty = Math.max(0, bal.inboundExpectedQty - params.qty);
      bal.version += 1;
      bal.updatedAt = new Date().toISOString();
      this.assertInvariant(bal);

      const sku = this.skus.get(params.skuId);
      const entry = this.appendEntry({
        skuId: params.skuId,
        skuCode: sku?.skuCode ?? params.skuId,
        eventType: 'INBOUND_CONFIRM',
        idempotencyKey: params.idempotencyKey,
        deltaPhysical: params.qty,
        deltaReserved: 0,
        deltaAvailable: params.qty,
        beforeAvailable,
        afterAvailable: bal.availableQty,
        referenceType: params.referenceType,
        referenceId: params.referenceId,
        actorName: params.actorName,
        memo: params.memo,
      });

      return { balance: { ...bal }, entry, duplicate: false };
    });
  }

  async reserveForOrder(params: {
    skuId: string;
    qty: number;
    idempotencyKey: string;
    orderNumber: string;
    actorName: string;
    memo?: string;
  }): Promise<{
    ok: boolean;
    reason?: 'INSUFFICIENT_STOCK' | 'DUPLICATE_IDEMPOTENCY';
    balance: InventoryBalance;
    entry?: InventoryLedgerEntry;
  }> {
    if (params.qty <= 0) throw new Error('RESERVE_QTY_MUST_BE_POSITIVE');

    return this.withSkuLock(params.skuId, () => {
      const bal = this.getBalanceOrThrow(params.skuId);
      if (this.idempotencyRegistry.has(params.idempotencyKey)) {
        const existing = this.ledger.find((l) => l.idempotencyKey === params.idempotencyKey);
        return {
          ok: false,
          reason: 'DUPLICATE_IDEMPOTENCY' as const,
          balance: { ...bal },
          entry: existing,
        };
      }

      if (bal.availableQty < params.qty) {
        return {
          ok: false,
          reason: 'INSUFFICIENT_STOCK' as const,
          balance: { ...bal },
        };
      }

      const beforeAvailable = bal.availableQty;
      bal.reservedQty += params.qty;
      bal.availableQty = bal.physicalQty - bal.reservedQty;
      bal.version += 1;
      bal.updatedAt = new Date().toISOString();
      this.assertInvariant(bal);

      const sku = this.skus.get(params.skuId);
      const entry = this.appendEntry({
        skuId: params.skuId,
        skuCode: sku?.skuCode ?? params.skuId,
        eventType: 'ORDER_RESERVE',
        idempotencyKey: params.idempotencyKey,
        deltaPhysical: 0,
        deltaReserved: params.qty,
        deltaAvailable: -params.qty,
        beforeAvailable,
        afterAvailable: bal.availableQty,
        referenceType: 'ORDER',
        referenceId: params.orderNumber,
        actorName: params.actorName,
        memo: params.memo ?? `주문 접수 재고 선점 (${params.orderNumber})`,
      });

      return { ok: true, balance: { ...bal }, entry };
    });
  }

  async confirmShipment(params: {
    skuId: string;
    qty: number;
    idempotencyKey: string;
    orderNumber: string;
    actorName: string;
    serialCode: string;
  }): Promise<{ balance: InventoryBalance; entry: InventoryLedgerEntry }> {
    return this.withSkuLock(params.skuId, () => {
      const bal = this.getBalanceOrThrow(params.skuId);
      if (this.idempotencyRegistry.has(params.idempotencyKey)) {
        const existing = this.ledger.find((l) => l.idempotencyKey === params.idempotencyKey)!;
        return { balance: { ...bal }, entry: existing };
      }

      if (bal.reservedQty < params.qty || bal.physicalQty < params.qty) {
        throw new Error('SHIPMENT_EXCEEDS_RESERVED_OR_PHYSICAL');
      }

      const beforeAvailable = bal.availableQty;
      bal.physicalQty -= params.qty;
      bal.reservedQty -= params.qty;
      bal.availableQty = bal.physicalQty - bal.reservedQty;
      bal.version += 1;
      bal.updatedAt = new Date().toISOString();
      this.assertInvariant(bal);

      const sku = this.skus.get(params.skuId);
      const entry = this.appendEntry({
        skuId: params.skuId,
        skuCode: sku?.skuCode ?? params.skuId,
        eventType: 'SHIPMENT_DEDUCT',
        idempotencyKey: params.idempotencyKey,
        deltaPhysical: -params.qty,
        deltaReserved: -params.qty,
        deltaAvailable: 0,
        beforeAvailable,
        afterAvailable: bal.availableQty,
        referenceType: 'ORDER',
        referenceId: params.orderNumber,
        actorName: params.actorName,
        memo: `출고 검수 및 송장 발행 (개체 ${params.serialCode})`,
      });

      return { balance: { ...bal }, entry };
    });
  }

  async receiveRmaReturn(params: {
    skuId: string;
    qty: number;
    idempotencyKey: string;
    rmaNumber: string;
    actorName: string;
  }): Promise<{ balance: InventoryBalance; entry: InventoryLedgerEntry }> {
    return this.withSkuLock(params.skuId, () => {
      const bal = this.getBalanceOrThrow(params.skuId);
      if (this.idempotencyRegistry.has(params.idempotencyKey)) {
        const existing = this.ledger.find((l) => l.idempotencyKey === params.idempotencyKey)!;
        return { balance: { ...bal }, entry: existing };
      }

      const beforeAvailable = bal.availableQty;
      bal.returnInspectingQty += params.qty;
      bal.version += 1;
      bal.updatedAt = new Date().toISOString();
      this.assertInvariant(bal);

      const sku = this.skus.get(params.skuId);
      const entry = this.appendEntry({
        skuId: params.skuId,
        skuCode: sku?.skuCode ?? params.skuId,
        eventType: 'RMA_RETURN_RECEIVE',
        idempotencyKey: params.idempotencyKey,
        deltaPhysical: 0,
        deltaReserved: 0,
        deltaAvailable: 0,
        beforeAvailable,
        afterAvailable: bal.availableQty,
        referenceType: 'RMA',
        referenceId: params.rmaNumber,
        actorName: params.actorName,
        memo: `반품 물류센터 회수 입고 (검수 대기 ${params.qty}ea)`,
      });

      return { balance: { ...bal }, entry };
    });
  }

  async completeRmaInspection(params: {
    skuId: string;
    qty: number;
    grade: Exclude<RmaInspectionGrade, 'PENDING'>;
    idempotencyKey: string;
    rmaNumber: string;
    actorName: string;
    inspectorNote: string;
  }): Promise<{ balance: InventoryBalance; entry: InventoryLedgerEntry; restocked: boolean }> {
    return this.withSkuLock(params.skuId, () => {
      const bal = this.getBalanceOrThrow(params.skuId);
      if (this.idempotencyRegistry.has(params.idempotencyKey)) {
        const existing = this.ledger.find((l) => l.idempotencyKey === params.idempotencyKey)!;
        return {
          balance: { ...bal },
          entry: existing,
          restocked: params.grade === 'RESALE_READY',
        };
      }

      const beforeAvailable = bal.availableQty;
      bal.returnInspectingQty = Math.max(0, bal.returnInspectingQty - params.qty);

      let eventType: 'RMA_RESTOCK_AVAILABLE' | 'RMA_DEFECT_QUARANTINE' = 'RMA_DEFECT_QUARANTINE';
      let deltaPhysical = 0;
      let deltaAvailable = 0;

      if (params.grade === 'RESALE_READY') {
        eventType = 'RMA_RESTOCK_AVAILABLE';
        deltaPhysical = params.qty;
        deltaAvailable = params.qty;
        bal.physicalQty += params.qty;
        bal.availableQty = bal.physicalQty - bal.reservedQty;
      } else {
        bal.damagedQty += params.qty;
      }

      bal.version += 1;
      bal.updatedAt = new Date().toISOString();
      this.assertInvariant(bal);

      const sku = this.skus.get(params.skuId);
      const entry = this.appendEntry({
        skuId: params.skuId,
        skuCode: sku?.skuCode ?? params.skuId,
        eventType,
        idempotencyKey: params.idempotencyKey,
        deltaPhysical,
        deltaReserved: 0,
        deltaAvailable,
        beforeAvailable,
        afterAvailable: bal.availableQty,
        referenceType: 'RMA',
        referenceId: params.rmaNumber,
        actorName: params.actorName,
        memo:
          params.grade === 'RESALE_READY'
            ? `RMA 검수 정상 판정 -> 가용 재고 자동 복원 (${params.inspectorNote})`
            : `RMA 검수 ${params.grade} 판정 -> 가용 재고 복원 제외 (${params.inspectorNote})`,
      });

      return {
        balance: { ...bal },
        entry,
        restocked: params.grade === 'RESALE_READY',
      };
    });
  }

  async adjustCycleCount(params: {
    skuId: string;
    actualPhysicalQty: number;
    idempotencyKey: string;
    actorName: string;
    memo: string;
  }): Promise<{ balance: InventoryBalance; entry: InventoryLedgerEntry }> {
    return this.withSkuLock(params.skuId, () => {
      const bal = this.getBalanceOrThrow(params.skuId);
      if (params.actualPhysicalQty < bal.reservedQty) {
        throw new Error('PHYSICAL_CANNOT_BE_LESS_THAN_RESERVED');
      }
      const beforeAvailable = bal.availableQty;
      const deltaPhysical = params.actualPhysicalQty - bal.physicalQty;
      bal.physicalQty = params.actualPhysicalQty;
      bal.availableQty = bal.physicalQty - bal.reservedQty;
      bal.version += 1;
      bal.updatedAt = new Date().toISOString();
      this.assertInvariant(bal);

      const sku = this.skus.get(params.skuId);
      const entry = this.appendEntry({
        skuId: params.skuId,
        skuCode: sku?.skuCode ?? params.skuId,
        eventType: 'CYCLE_COUNT_ADJUST',
        idempotencyKey: params.idempotencyKey,
        deltaPhysical,
        deltaReserved: 0,
        deltaAvailable: deltaPhysical,
        beforeAvailable,
        afterAvailable: bal.availableQty,
        referenceType: 'CYCLE_COUNT',
        referenceId: `CC-${new Date().toISOString().slice(0, 10)}`,
        actorName: params.actorName,
        memo: params.memo,
      });

      return { balance: { ...bal }, entry };
    });
  }
}
