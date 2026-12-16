import React, { useCallback, useEffect, useState } from 'react';
import { BuilderView } from './components/BuilderView';
import { ChannelsView } from './components/ChannelsView';
import { CsRmaView } from './components/CsRmaView';
import { D2CStorefrontView } from './components/D2CStorefrontView';
import { DashboardView } from './components/DashboardView';
import { LayoutShell, type NavTabId, type QuickInspectTarget } from './components/LayoutShell';
import { LedgerView } from './components/LedgerView';
import { OrdersView } from './components/OrdersView';
import { ReceivingView } from './components/ReceivingView';
import { SlideOverDrawer } from './components/SlideOverDrawer';
import { SourcingView } from './components/SourcingView';
import type {
  DepartmentRole,
  DetailPageBlock,
  MemberTier,
  OmsStateSnapshot,
  ParsedExcelRow,
  RmaInspectionGrade,
  SalesChannelCode,
} from './shared/types';
import {
  CHANNEL_LABELS,
  formatDateTime,
  formatKrw,
  LEDGER_EVENT_LABELS,
  ORDER_STATUS_LABELS,
} from './utils/format';

export default function App() {
  const [state, setState] = useState<OmsStateSnapshot | null>(null);
  const [activeTab, setActiveTab] = useState<NavTabId>('dashboard');
  const [activeRole, setActiveRole] = useState<DepartmentRole>('ADMIN_EXEC');
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [inspectTarget, setInspectTarget] = useState<QuickInspectTarget | null>(null);

  const showToast = useCallback((type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 3500);
  }, []);

  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchState = useCallback(async () => {
    try {
      setLoadError(null);
      const res = await fetch('/api/state');
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as OmsStateSnapshot;
      setState(data);
    } catch (err) {
      setLoadError((err as Error).message || '운영 데이터를 불러오지 못했습니다.');
    }
  }, []);

  useEffect(() => {
    fetchState();
  }, [fetchState]);

  const postJson = async <T = { state?: OmsStateSnapshot; error?: string }>(
    url: string,
    body?: unknown
  ): Promise<T> => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = (await res.json()) as T & { state?: OmsStateSnapshot; error?: string };
    if (!res.ok) {
      const msg = data.error ?? '요청 처리 중 오류가 발생했습니다.';
      showToast('err', msg);
      throw new Error(msg);
    }
    if (data.state) {
      setState(data.state);
    }
    return data;
  };

  if (loadError && !state) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-slate-50 text-sm text-slate-600">
        <p>운영 데이터를 불러오는 중 문제가 발생했습니다. ({loadError})</p>
        <button
          type="button"
          onClick={fetchState}
          className="px-4 py-2 rounded-md bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
        >
          다시 연결하기
        </button>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
        ATELIER OPS 운영 데이터를 불러오는 중...
      </div>
    );
  }

  const mismatchCount = state.channelSnapshots.filter((s) => s.isMismatched).length;
  const pendingRmaCount = state.rmaRequests.filter(
    (r) => r.inspectionGrade === 'PENDING'
  ).length;
  const pendingOrdersCount = state.orders.filter(
    (o) => o.status === 'RESERVED' || o.status === 'PICKING'
  ).length;

  return (
    <>
      <LayoutShell
        state={state}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        activeRole={activeRole}
        onChangeRole={(role) => {
          setActiveRole(role);
          showToast('ok', `부서 권한이 변경되었습니다.`);
        }}
        mismatchCount={mismatchCount}
        pendingRmaCount={pendingRmaCount}
        pendingOrdersCount={pendingOrdersCount}
        onQuickInspect={setInspectTarget}
        onResetDemo={async () => {
          await postJson('/api/reset-demo');
          showToast('ok', '초기 샘플 데이터로 복원되었습니다.');
        }}
      >
        {activeTab === 'dashboard' && (
          <DashboardView
            state={state}
            onNavigate={setActiveTab}
            onQuickInspect={setInspectTarget}
            onSyncChannels={async (skuId) => {
              const res = await postJson<{ fixedCount: number }>('/api/channels/sync', {
                skuId,
              });
              showToast(
                'ok',
                `원장 가용재고 기준 채널 동기화 완료 (${res.fixedCount}건 불일치 해소)`
              );
            }}
          />
        )}

        {activeTab === 'sourcing' && (
          <SourcingView
            state={state}
            onCreatePo={async (payload) => {
              await postJson('/api/sourcing/po', payload);
              showToast('ok', '신규 해외 부티크 PO 및 실제 매입원가가 등록되었습니다.');
            }}
          />
        )}

        {activeTab === 'receiving' && (
          <ReceivingView
            state={state}
            onConfirmReceiving={async (payload: {
              fileName: string;
              templateName: string;
              rows: ParsedExcelRow[];
              qcNotes: string;
            }) => {
              const res = await postJson<{ createdUnits: unknown[] }>(
                '/api/receiving/confirm',
                payload
              );
              showToast(
                'ok',
                `입고 확정 완료 · 가용 재고 반영 및 개체 시리얼 ${res.createdUnits.length}건 생성`
              );
            }}
          />
        )}

        {activeTab === 'ledger' && (
          <LedgerView
            state={state}
            onRunConcurrencyTest={async (skuId) => {
              const res = await postJson<{
                results: Array<{
                  attempt: number;
                  idempotencyKey: string;
                  orderNo: string;
                  ok: boolean;
                  reason?: string;
                }>;
              }>('/api/ledger/concurrency-test', { skuId, concurrentCount: 5 });
              showToast('ok', '동시 5건 주문 선점 · 멱등성 테스트가 완료되었습니다.');
              return res;
            }}
            onCycleCountAdjust={async (payload) => {
              await postJson('/api/ledger/cycle-count', payload);
              showToast('ok', '재고 실사 물리수량 조정 및 채널 재동기화가 완료되었습니다.');
            }}
          />
        )}

        {activeTab === 'builder' && (
          <BuilderView
            state={state}
            onUploadMedia={async (payload) => {
              const res = await postJson<{ presignedUploadUrl: string }>(
                '/api/media/presigned-url',
                payload
              );
              showToast('ok', '외부 R2 스토리지 Presigned URL 업로드가 완료되었습니다.');
              return res;
            }}
            onSaveTemplate={async (payload: {
              productId: string;
              blocks: DetailPageBlock[];
              isPublished: boolean;
            }) => {
              await postJson('/api/builder/save', payload);
              showToast('ok', '상세페이지 블록 구성이 저장 및 자사몰에 발행되었습니다.');
            }}
          />
        )}

        {activeTab === 'channels' && (
          <ChannelsView
            state={state}
            onUpdateRule={async (payload: {
              channelCode: SalesChannelCode;
              commissionRatePct: number;
              targetMarginPct: number;
              fxBufferPct: number;
            }) => {
              await postJson('/api/channels/update-rule', payload);
              showToast('ok', `${payload.channelCode} 채널 판매가가 자동 재산출되었습니다.`);
            }}
            onSyncAll={async () => {
              await postJson('/api/channels/sync');
              showToast('ok', '전 채널 판매가 및 가용 재고가 동기화되었습니다.');
            }}
            onTogglePreOrder={async (productId) => {
              await postJson('/api/products/toggle-preorder', { productId });
              showToast('ok', '예약판매(Pre-order) 설정이 변경되었습니다.');
            }}
          />
        )}

        {activeTab === 'orders' && (
          <OrdersView
            state={state}
            onShipOrder={async (orderId, payload) => {
              await postJson(`/api/orders/${orderId}/ship`, payload);
              showToast('ok', '출고 검수 완료 및 송장 전송/알림톡 발송이 완료되었습니다.');
            }}
            onCreateRma={async (payload) => {
              await postJson('/api/rma', payload);
              showToast('ok', '반품(RMA) 회수 입고가 접수되었습니다.');
            }}
          />
        )}

        {activeTab === 'cs-rma' && (
          <CsRmaView
            state={state}
            onReplyTicket={async (ticketId, payload) => {
              await postJson(`/api/cs/tickets/${ticketId}/reply`, payload);
              showToast('ok', '통합 CS 답변이 고객 채널로 전송되었습니다.');
            }}
            onInspectRma={async (
              rmaId,
              payload: {
                grade: Exclude<RmaInspectionGrade, 'PENDING'>;
                inspectorNote: string;
              }
            ) => {
              const res = await postJson<{ result: { restocked: boolean } }>(
                `/api/rma/${rmaId}/inspect`,
                payload
              );
              showToast(
                'ok',
                res.result.restocked
                  ? 'RMA 정상 판정 -> 가용 재고 자동 복원 및 환불 알림톡 발송 완료'
                  : 'RMA 하자/폐기 격리 완료 -> 가용 재고 복원 제외 처리'
              );
            }}
          />
        )}

        {activeTab === 'storefront' && (
          <D2CStorefrontView
            state={state}
            onPlaceD2COrder={async (payload: {
              skuId: string;
              qty: number;
              customerName: string;
              customerPhone: string;
              shippingAddress: string;
              memberTier: MemberTier;
            }) => {
              const res = await postJson<{ order: { orderNumber: string } }>(
                '/api/storefront/checkout',
                payload
              );
              showToast(
                'ok',
                `자사몰 주문(${res.order.orderNumber}) 완료 — 원장 재고 선점됨`
              );
              return { orderNumber: res.order.orderNumber };
            }}
          />
        )}
      </LayoutShell>

      {/* Global Quick-Search & Cross-Module Slide-Over Inspector */}
      {inspectTarget?.type === 'SKU' && (() => {
        const sku = state.skus.find((s) => s.id === inspectTarget.skuId);
        const prod = sku ? state.products.find((p) => p.id === sku.productId) : undefined;
        const bal = sku ? state.balances.find((b) => b.skuId === sku.id) : undefined;
        const entries = sku ? state.ledger.filter((l) => l.skuId === sku.id) : [];
        const units = sku ? state.units.filter((u) => u.skuId === sku.id) : [];
        return (
          <SlideOverDrawer
            open={Boolean(sku)}
            onClose={() => setInspectTarget(null)}
            eyebrow={prod ? `${prod.brand} · ${sku?.skuCode}` : undefined}
            title={prod?.nameKo ?? ''}
            subtitle={sku ? `${sku.normalizedSize} · 매입원가 ${formatKrw(sku.landedCostKrw)}` : undefined}
            footer={
              <button
                type="button"
                onClick={() => {
                  setInspectTarget(null);
                  setActiveTab('ledger');
                }}
                className="px-4 py-2 text-xs font-medium bg-[#141414] text-white rounded hover:bg-[#8C7355]"
              >
                불변 재고 원장에서 관리
              </button>
            }
          >
            {sku && bal && (
              <>
                <div className="flex items-center gap-4 border border-[#E8E6E1] rounded p-3.5 bg-[#FAF9F6]">
                  <img
                    src={prod?.heroImageUrl}
                    alt={prod?.nameKo ?? sku.skuCode}
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 rounded object-cover border border-[#E8E6E1] shrink-0"
                  />
                  <div className="text-xs space-y-1">
                    <div className="font-mono text-[#8C7355]">{sku.skuCode}</div>
                    <div className="font-semibold text-[#141414] tabular-nums">
                      물리 {bal.physicalQty} · 예약 {bal.reservedQty} · 가용 {bal.availableQty}ea
                    </div>
                    <div className="text-[#6B6861] tabular-nums">
                      입고예정 {bal.inboundExpectedQty}ea · 반품검수 {bal.returnInspectingQty}ea
                    </div>
                  </div>
                </div>
                {units.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold text-[#141414]">
                      개체 시리얼 & 검수 ({units.length}건)
                    </h4>
                    <div className="divide-y divide-[#E8E6E1] border border-[#E8E6E1] rounded text-xs">
                      {units.map((u) => (
                        <div key={u.id} className="p-3 space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-semibold text-[#141414]">
                              {u.serialCode}
                            </span>
                            <span className="font-mono text-[11px] text-[#8C7355]">
                              {u.locationBin} · {u.state}
                            </span>
                          </div>
                          <div className="text-[#6B6861]">{u.qcNotes}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-[#141414]">최근 원장 이력</h4>
                  <div className="divide-y divide-[#E8E6E1] border border-[#E8E6E1] rounded text-xs">
                    {entries.length === 0 ? (
                      <div className="p-4 text-[#6B6861]">최근 원장 변동 이력이 없습니다.</div>
                    ) : (
                      entries.slice(0, 6).map((e) => (
                        <div key={e.id} className="p-3 space-y-1">
                          <div className="flex justify-between">
                            <span className="font-semibold text-[#141414]">
                              {LEDGER_EVENT_LABELS[e.eventType]}
                            </span>
                            <span className="font-mono text-[#8A867D] tabular-nums">
                              {formatDateTime(e.createdAt)}
                            </span>
                          </div>
                          <div className="text-[#6B6861]">{e.memo}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}
          </SlideOverDrawer>
        );
      })()}

      {inspectTarget?.type === 'ORDER' && (() => {
        const order = state.orders.find((o) => o.id === inspectTarget.orderId);
        return (
          <SlideOverDrawer
            open={Boolean(order)}
            onClose={() => setInspectTarget(null)}
            eyebrow={order ? `${CHANNEL_LABELS[order.channelCode]} · ${order.orderNumber}` : undefined}
            title={order?.productName ?? ''}
            subtitle={order ? `${order.customerName} · ${ORDER_STATUS_LABELS[order.status]}` : undefined}
            footer={
              <button
                type="button"
                onClick={() => {
                  setInspectTarget(null);
                  setActiveTab('orders');
                }}
                className="px-4 py-2 text-xs font-medium bg-[#141414] text-white rounded hover:bg-[#8C7355]"
              >
                통합 주문 화면으로 이동
              </button>
            }
          >
            {order && (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  {order.qcPhotoUrls.map((url, idx) => (
                    <img
                      key={`${url}-${idx}`}
                      src={url}
                      alt={`검수 사진 ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-36 object-cover rounded border border-[#E8E6E1]"
                    />
                  ))}
                </div>
                <div className="border border-[#E8E6E1] rounded p-4 bg-[#FAF9F6] space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-[#6B6861]">결제 금액</span>
                    <span className="font-mono font-semibold text-[#141414]">
                      {formatKrw(order.unitPriceKrw * order.qty)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#6B6861]">배정 시리얼</span>
                    <span className="font-mono text-[#141414]">
                      {order.assignedUnitSerial ?? '미배정'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#6B6861]">배송지</span>
                    <span className="text-[#141414] text-right">{order.shippingAddress}</span>
                  </div>
                </div>
              </div>
            )}
          </SlideOverDrawer>
        );
      })()}

      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded border text-xs font-medium ${
            toast.type === 'ok'
              ? 'bg-[#141414] text-[#FAF9F6] border-[#262420]'
              : 'bg-[#991B1B] text-white border-[#7F1D1D]'
          }`}
        >
          {toast.text}
        </div>
      )}
    </>
  );
}
