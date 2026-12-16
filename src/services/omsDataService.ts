import type {
  DetailPageBlock,
  MemberTier,
  OmsStateSnapshot,
  ParsedExcelRow,
  RmaInspectionGrade,
  SalesChannelCode,
} from '../shared/types';
import { LocalOmsEngine, type StorageLike } from './localOmsEngine';

export type DataLayerMode = 'auto' | 'remote' | 'local';

interface OmsServiceConfig {
  apiBaseUrl?: string;
  fetchImpl?: typeof fetch;
  storage?: StorageLike;
}

const FALLBACK_PRISMA_SCHEMA = `// ATELIER OPS — PostgreSQL Relational Schema Blueprint
// Full schema available at /schema.prisma

model Product { id String @id; brand String; nameKo String; category ProductCategory }
model ProductSku { id String @id; skuCode String @unique; landedCostKrw Int }
model InventoryBalance { skuId String @id; physicalQty Int; reservedQty Int; availableQty Int }
model InventoryLedger { id String @id; skuId String; eventType LedgerEventType; idempotencyKey String @unique }
model UnifiedOrder { id String @id; orderNumber String @unique; channelCode SalesChannelCode; status OrderStatus }
model RmaRequest { id String @id; rmaNumber String @unique; inspectionGrade RmaInspectionGrade; restockedToLedger Boolean }`;

export class OmsDataService {
  private apiBaseUrl: string;
  private fetchImpl: typeof fetch;
  private localEngine: LocalOmsEngine;
  private resolvedMode: 'pending' | 'remote' | 'local' = 'pending';

  constructor(config?: OmsServiceConfig) {
    const envBase =
      typeof import.meta !== 'undefined' &&
      (import.meta as unknown as { env?: Record<string, string | undefined> }).env
        ?.VITE_API_BASE_URL;

    const rawBase = config?.apiBaseUrl ?? (typeof envBase === 'string' ? envBase : '');
    this.apiBaseUrl = rawBase.trim().replace(/\/$/, '');
    this.fetchImpl = config?.fetchImpl ?? ((...args) => globalThis.fetch(...args));
    this.localEngine = new LocalOmsEngine(config?.storage);
  }

  public getActiveMode(): 'pending' | 'remote' | 'local' {
    return this.resolvedMode;
  }

  private buildUrl(path: string): string {
    if (!this.apiBaseUrl) return path;
    return `${this.apiBaseUrl}${path.startsWith('/') ? path : `/${path}`}`;
  }

  private async tryRemoteJson<T>(
    path: string,
    init?: RequestInit
  ): Promise<{ handled: true; data: T } | { handled: false }> {
    if (this.resolvedMode === 'local') {
      return { handled: false };
    }

    try {
      const res = await this.fetchImpl(this.buildUrl(path), init);
      const contentType = res.headers.get('content-type') ?? '';
      const isJson = contentType.includes('application/json');

      // Static/serverless environments (e.g. Vercel without Express) return 404 or SPA HTML fallback
      if (res.status === 404 || res.status >= 502 || !isJson) {
        this.resolvedMode = 'local';
        return { handled: false };
      }

      const data = (await res.json()) as T & { error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? `HTTP ${res.status}`);
      }

      this.resolvedMode = 'remote';
      return { handled: true, data };
    } catch (err) {
      // Distinguish explicit business errors thrown above from network / fetch / JSON parse errors
      if (err instanceof TypeError || (err instanceof Error && /fetch|network|json|unexpected token/i.test(err.message))) {
        this.resolvedMode = 'local';
        return { handled: false };
      }
      if (this.resolvedMode === 'pending') {
        this.resolvedMode = 'local';
        return { handled: false };
      }
      throw err;
    }
  }

  public async fetchState(): Promise<OmsStateSnapshot> {
    const remote = await this.tryRemoteJson<OmsStateSnapshot>('/api/state');
    if (remote.handled) {
      return remote.data;
    }
    return this.localEngine.getStateSnapshot();
  }

  public async fetchSchema(): Promise<string> {
    const remote = await this.tryRemoteJson<{ schema: string }>('/api/schema');
    if (remote.handled && remote.data.schema) {
      return remote.data.schema;
    }
    try {
      const staticRes = await this.fetchImpl('/schema.prisma');
      if (staticRes.ok) {
        const text = await staticRes.text();
        if (!text.trim().startsWith('<!doctype') && !text.trim().startsWith('<html')) {
          return text;
        }
      }
    } catch {
      // Fallback below
    }
    return FALLBACK_PRISMA_SCHEMA;
  }

  public async parseReceivingCsv(payload: { csvText: string; templateId: string }) {
    const remote = await this.tryRemoteJson<{ rows: ParsedExcelRow[] }>(
      '/api/receiving/parse',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );
    if (remote.handled) return remote.data;
    return this.localEngine.parseReceiving(payload);
  }

  public async postAction<T extends { state?: OmsStateSnapshot } = { state?: OmsStateSnapshot }>(
    path: string,
    body?: unknown
  ): Promise<T> {
    const remote = await this.tryRemoteJson<T>(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (remote.handled) {
      return remote.data;
    }
    return (await this.dispatchLocalAction(path, body)) as T;
  }

  private async dispatchLocalAction(path: string, body?: unknown): Promise<unknown> {
    const cleanPath = path.split('?')[0];

    if (cleanPath === '/api/reset-demo') {
      return this.localEngine.resetToSeed();
    }
    if (cleanPath === '/api/channels/sync') {
      return this.localEngine.syncChannels(body as { skuId?: string } | undefined);
    }
    if (cleanPath === '/api/sourcing/po') {
      return this.localEngine.createPo(
        body as Parameters<LocalOmsEngine['createPo']>[0]
      );
    }
    if (cleanPath === '/api/receiving/confirm') {
      return this.localEngine.confirmReceiving(
        body as {
          fileName: string;
          templateName: string;
          rows: ParsedExcelRow[];
          qcNotes?: string;
        }
      );
    }
    if (cleanPath === '/api/ledger/concurrency-test') {
      return this.localEngine.runConcurrencyTest(
        body as { skuId: string; concurrentCount?: number }
      );
    }
    if (cleanPath === '/api/ledger/cycle-count') {
      return this.localEngine.adjustCycleCount(
        body as { skuId: string; actualPhysicalQty: number; memo: string }
      );
    }
    if (cleanPath === '/api/media/presigned-url') {
      return this.localEngine.requestPresignedMedia(
        body as Parameters<LocalOmsEngine['requestPresignedMedia']>[0]
      );
    }
    if (cleanPath === '/api/builder/save') {
      return this.localEngine.saveBuilder(
        body as { productId: string; blocks: DetailPageBlock[]; isPublished: boolean }
      );
    }
    if (cleanPath === '/api/channels/update-rule') {
      return this.localEngine.updateChannelRule(
        body as {
          channelCode: SalesChannelCode;
          commissionRatePct: number;
          targetMarginPct: number;
          fxBufferPct: number;
        }
      );
    }
    if (cleanPath === '/api/products/toggle-preorder') {
      return this.localEngine.togglePreOrder(body as { productId: string });
    }
    if (cleanPath === '/api/storefront/checkout') {
      return this.localEngine.checkoutStorefront(
        body as {
          skuId: string;
          qty?: number;
          customerName: string;
          customerPhone: string;
          shippingAddress: string;
          memberTier?: MemberTier;
          channelCode?: SalesChannelCode;
        }
      );
    }
    if (cleanPath === '/api/rma') {
      return this.localEngine.createRma(
        body as { orderId: string; requestType?: 'RETURN' | 'EXCHANGE'; reason: string }
      );
    }

    const shipMatch = cleanPath.match(/^\/api\/orders\/([^/]+)\/ship$/);
    if (shipMatch) {
      return this.localEngine.shipOrder(
        decodeURIComponent(shipMatch[1]),
        body as { serialCode: string; courierName?: string; trackingNumber?: string }
      );
    }

    const csReplyMatch = cleanPath.match(/^\/api\/cs\/tickets\/([^/]+)\/reply$/);
    if (csReplyMatch) {
      return this.localEngine.replyCsTicket(
        decodeURIComponent(csReplyMatch[1]),
        body as { text: string; resolve?: boolean }
      );
    }

    const rmaInspectMatch = cleanPath.match(/^\/api\/rma\/([^/]+)\/inspect$/);
    if (rmaInspectMatch) {
      return this.localEngine.inspectRma(
        decodeURIComponent(rmaInspectMatch[1]),
        body as { grade: Exclude<RmaInspectionGrade, 'PENDING'>; inspectorNote?: string }
      );
    }

    throw new Error(`지원되지 않는 로컬 API 경로입니다: ${cleanPath}`);
  }
}

export const omsDataService = new OmsDataService();
