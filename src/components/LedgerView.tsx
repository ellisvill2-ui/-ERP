import React, { useState } from 'react';
import { Lock, Play, SlidersHorizontal } from 'lucide-react';
import type { OmsStateSnapshot } from '../shared/types';
import {
  formatDateTime,
  formatKrw,
  LEDGER_EVENT_LABELS,
  UNIT_STATE_LABELS,
} from '../utils/format';
import { SlideOverDrawer } from './SlideOverDrawer';

interface LedgerViewProps {
  state: OmsStateSnapshot;
  onRunConcurrencyTest: (skuId: string) => Promise<{
    results: Array<{
      attempt: number;
      idempotencyKey: string;
      orderNo: string;
      ok: boolean;
      reason?: string;
    }>;
  }>;
  onCycleCountAdjust: (payload: {
    skuId: string;
    actualPhysicalQty: number;
    memo: string;
  }) => Promise<void>;
}

export const LedgerView: React.FC<LedgerViewProps> = ({
  state,
  onRunConcurrencyTest,
  onCycleCountAdjust,
}) => {
  const [simSkuId, setSimSkuId] = useState(state.skus[0]?.id ?? '');
  const [simRunning, setSimRunning] = useState(false);
  const [simResults, setSimResults] = useState<Array<{
    attempt: number;
    idempotencyKey: string;
    orderNo: string;
    ok: boolean;
    reason?: string;
  }> | null>(null);

  const [adjustSkuId, setAdjustSkuId] = useState<string | null>(null);
  const [actualQty, setActualQty] = useState(0);
  const [adjustMemo, setAdjustMemo] = useState('정기 창고 실사 확인 반영');
  const [filterSku, setFilterSku] = useState('ALL');
  const [drawerSkuId, setDrawerSkuId] = useState<string | null>(null);

  const handleRunSim = async () => {
    setSimRunning(true);
    try {
      const res = await onRunConcurrencyTest(simSkuId);
      setSimResults(res.results);
    } finally {
      setSimRunning(false);
    }
  };

  const handleOpenAdjust = (skuId: string, currentPhysical: number) => {
    setAdjustSkuId(skuId);
    setActualQty(currentPhysical);
    setAdjustMemo('정기 창고 실사 확인 반영');
  };

  const handleSubmitAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustSkuId) return;
    await onCycleCountAdjust({
      skuId: adjustSkuId,
      actualPhysicalQty: actualQty,
      memo: adjustMemo,
    });
    setAdjustSkuId(null);
  };

  const filteredLedger =
    filterSku === 'ALL'
      ? state.ledger
      : state.ledger.filter((entry) => entry.skuId === filterSku);

  const drawerSku = drawerSkuId
    ? state.skus.find((s) => s.id === drawerSkuId)
    : undefined;
  const drawerProd = drawerSku
    ? state.products.find((p) => p.id === drawerSku.productId)
    : undefined;
  const drawerBal = drawerSku
    ? state.balances.find((b) => b.skuId === drawerSku.id)
    : undefined;
  const drawerUnits = drawerSku
    ? state.units.filter((u) => u.skuId === drawerSku.id)
    : [];
  const drawerLedger = drawerSku
    ? state.ledger.filter((l) => l.skuId === drawerSku.id)
    : [];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-[#141414] tracking-tight">
          불변 재고 원장 (Immutable Inventory Ledger) & 동시 주문 선점 제어
        </h2>
        <p className="text-sm text-[#6B6861] mt-0.5">
          모든 재고 증감은 Append-Only 원장으로만 기록되며, 가용재고(물리−예약)는 행 잠금과 멱등성 키로 중복 판매를 0으로 차단합니다. 행 클릭 시 우측 원장 상세 패널이 열립니다.
        </p>
      </div>

      {/* Real-time SKU Balance Matrix */}
      <section className="bg-white border border-[#E8E6E1] rounded overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E8E6E1] flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#141414]">
            SKU별 실시간 재고 잔고 현황 (가용재고 = 물리재고 − 예약재고)
          </h3>
          <span className="text-xs font-mono text-[#8C7355]">
            INVARIANT: available = physical - reserved
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E8E6E1] bg-[#FAF9F6] text-[#6B6861] font-medium whitespace-nowrap">
                <th className="py-3 px-4">상품 / 브랜드 / SKU</th>
                <th className="py-3 px-4 text-right">물리재고</th>
                <th className="py-3 px-4 text-right">예약재고</th>
                <th className="py-3 px-4 text-right">가용재고</th>
                <th className="py-3 px-4 text-right">입고예정</th>
                <th className="py-3 px-4 text-right">반품검수</th>
                <th className="py-3 px-4 text-right">하자/격리</th>
                <th className="py-3 px-4 text-right">실사 조정</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E6E1]">
              {state.skus.map((sku) => {
                const prod = state.products.find((p) => p.id === sku.productId);
                const bal = state.balances.find((b) => b.skuId === sku.id);
                if (!bal) return null;
                return (
                  <tr
                    key={sku.id}
                    className="hover:bg-[#FAF9F6]/80 transition-colors"
                  >
                    <td className="py-3.5 px-4">
                      <button
                        type="button"
                        onClick={() => setDrawerSkuId(sku.id)}
                        className="flex items-center gap-3 text-left group"
                      >
                        <img
                          src={prod?.heroImageUrl}
                          alt={prod?.nameKo ?? sku.skuCode}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded object-cover border border-[#E8E6E1] shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] tracking-wider uppercase font-semibold text-[#8C7355]">
                              {prod?.brand}
                            </span>
                            <span className="text-[#D4CFC5]" aria-hidden="true">
                              ·
                            </span>
                            <span className="font-mono text-[11px] text-[#6B6861]">
                              {sku.skuCode}
                            </span>
                          </div>
                          <div className="text-[13px] font-medium text-[#141414] group-hover:underline max-w-[280px] truncate">
                            {prod?.nameKo}
                          </div>
                          <div className="text-[11px] text-[#8A867D] font-mono tabular-nums">
                            {sku.normalizedSize} · 원가 {formatKrw(sku.landedCostKrw)}
                          </div>
                        </div>
                      </button>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#141414]">
                      {bal.physicalQty}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#92400E] font-medium">
                      {bal.reservedQty}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                      <span
                        className={`inline-block px-2 py-0.5 rounded font-semibold ${
                          bal.availableQty === 0
                            ? 'bg-[#FEF2F2] text-[#991B1B]'
                            : bal.availableQty <= 1
                              ? 'bg-[#FEF3C7] text-[#92400E]'
                              : 'bg-[#ECFDF5] text-[#065F46]'
                        }`}
                      >
                        {bal.availableQty}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#6B6861]">
                      {bal.inboundExpectedQty}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#6B6861]">
                      {bal.returnInspectingQty}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#991B1B]">
                      {bal.damagedQty}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleOpenAdjust(sku.id, bal.physicalQty)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E8E6E1] rounded hover:border-[#141414] hover:bg-[#FAF9F6] text-[#141414]"
                      >
                        <SlidersHorizontal className="w-3 h-3 text-[#8C7355]" />
                        <span>실사(v{bal.version})</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Concurrency & Idempotency Lock Simulator */}
      <section className="bg-white border border-[#E8E6E1] rounded p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-[#8C7355] mt-0.5 shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-[#141414]">
                동시 주문 중복 판매 방지 시뮬레이터 (행 잠금 FOR UPDATE + 멱등성 키 검증)
              </h3>
              <p className="text-xs text-[#6B6861] mt-0.5">
                동시에 5건의 주문 요청(중복 멱등성 키 1건 포함)을 백엔드 원장 엔진에 동시 발사해 가용 재고 초과 판매가 원천 차단되는지 즉시 테스트합니다.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <select
              aria-label="테스트 대상 SKU"
              value={simSkuId}
              onChange={(e) => setSimSkuId(e.target.value)}
              className="text-xs border border-[#E8E6E1] rounded px-2.5 py-2 bg-[#FAF9F6] text-[#141414]"
            >
              {state.skus.map((s) => {
                const bal = state.balances.find((b) => b.skuId === s.id);
                return (
                  <option key={s.id} value={s.id}>
                    {s.skuCode} (가용 {bal?.availableQty ?? 0}ea)
                  </option>
                );
              })}
            </select>
            <button
              type="button"
              disabled={simRunning}
              onClick={handleRunSim}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#141414] text-white rounded hover:bg-[#8C7355] disabled:opacity-50 whitespace-nowrap transition-colors"
            >
              <Play className="w-3.5 h-3.5" />
              <span>동시 5건 주문 테스트</span>
            </button>
          </div>
        </div>

        {simResults && (
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 pt-2">
            {simResults.map((r) => (
              <div
                key={r.attempt}
                className={`p-3 rounded border text-xs ${
                  r.ok
                    ? 'border-[#A7F3D0] bg-[#ECFDF5]'
                    : r.reason === 'DUPLICATE_IDEMPOTENCY'
                      ? 'border-[#FDE68A] bg-[#FEF3C7]'
                      : 'border-[#FECACA] bg-[#FEF2F2]'
                }`}
              >
                <div className="font-mono font-semibold text-[#141414]">
                  요청 #{r.attempt}
                </div>
                <div className="font-mono text-[11px] text-[#6B6861] truncate mt-0.5">
                  key: {r.idempotencyKey}
                </div>
                <div
                  className={`mt-1.5 font-semibold ${
                    r.ok
                      ? 'text-[#065F46]'
                      : r.reason === 'DUPLICATE_IDEMPOTENCY'
                        ? 'text-[#92400E]'
                        : 'text-[#991B1B]'
                  }`}
                >
                  {r.ok
                    ? '선점 성공 (RESERVED)'
                    : r.reason === 'DUPLICATE_IDEMPOTENCY'
                      ? '차단 (중복 멱등키)'
                      : '차단 (가용재고 부족)'}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Append-Only Immutable Ledger Log */}
      <section className="bg-white border border-[#E8E6E1] rounded overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E8E6E1] flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-[#141414]">
            불변 재고 원장 이력 ({filteredLedger.length}건)
          </h3>
          <select
            aria-label="SKU 필터"
            value={filterSku}
            onChange={(e) => setFilterSku(e.target.value)}
            className="text-xs border border-[#E8E6E1] rounded px-2.5 py-1.5 bg-[#FAF9F6]"
          >
            <option value="ALL">전체 SKU 보기</option>
            {state.skus.map((s) => (
              <option key={s.id} value={s.id}>
                {s.skuCode}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E8E6E1] bg-[#FAF9F6] text-[#6B6861] font-medium whitespace-nowrap">
                <th className="py-3 px-4">일시</th>
                <th className="py-3 px-4">이벤트</th>
                <th className="py-3 px-4">SKU 코드</th>
                <th className="py-3 px-4 text-right">물리 증감</th>
                <th className="py-3 px-4 text-right">예약 증감</th>
                <th className="py-3 px-4 text-right">가용 변화</th>
                <th className="py-3 px-4">참조 / 멱등성 키</th>
                <th className="py-3 px-4">처리자 / 사유</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E6E1]">
              {filteredLedger.map((entry) => (
                <tr key={entry.id} className="hover:bg-[#FAF9F6]/70">
                  <td className="py-3 px-4 font-mono text-[#6B6861] tabular-nums whitespace-nowrap">
                    {formatDateTime(entry.createdAt)}
                  </td>
                  <td className="py-3 px-4 font-semibold text-[#141414] whitespace-nowrap">
                    {LEDGER_EVENT_LABELS[entry.eventType]}
                  </td>
                  <td className="py-3 px-4 font-mono text-[#8C7355] whitespace-nowrap">
                    {entry.skuCode}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {entry.deltaPhysical > 0
                      ? `+${entry.deltaPhysical}`
                      : entry.deltaPhysical}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {entry.deltaReserved > 0
                      ? `+${entry.deltaReserved}`
                      : entry.deltaReserved}
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                    {entry.beforeAvailable} → {entry.afterAvailable}
                  </td>
                  <td className="py-3 px-4 font-mono text-[11px] text-[#6B6861]">
                    <div>{entry.referenceId}</div>
                    <div className="text-[#8A867D]">{entry.idempotencyKey}</div>
                  </td>
                  <td className="py-3 px-4 text-[#6B6861]">
                    <div className="font-medium text-[#141414]">{entry.actorName}</div>
                    <div className="text-[11px] text-[#6B6861]">{entry.memo}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Right Slide-Over Drawer for SKU Ledger & Serialized Units */}
      <SlideOverDrawer
        open={Boolean(drawerSku)}
        onClose={() => setDrawerSkuId(null)}
        eyebrow={drawerProd ? `${drawerProd.brand} · ${drawerSku?.skuCode}` : undefined}
        title={drawerProd?.nameKo ?? ''}
        subtitle={
          drawerSku
            ? `${drawerSku.normalizedSize} · ${drawerSku.color} · 매입원가 ${formatKrw(drawerSku.landedCostKrw)}`
            : undefined
        }
        footer={
          drawerSku && drawerBal ? (
            <button
              type="button"
              onClick={() => {
                setDrawerSkuId(null);
                handleOpenAdjust(drawerSku.id, drawerBal.physicalQty);
              }}
              className="px-4 py-2 text-xs font-medium bg-[#141414] text-white rounded hover:bg-[#8C7355] transition-colors"
            >
              창고 실사 물리수량 조정
            </button>
          ) : undefined
        }
      >
        {drawerSku && drawerBal && (
          <>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="border border-[#E8E6E1] rounded p-3 bg-[#FAF9F6]">
                <div className="text-[11px] text-[#6B6861]">물리재고</div>
                <div className="text-lg font-mono font-semibold text-[#141414] tabular-nums mt-0.5">
                  {drawerBal.physicalQty}ea
                </div>
              </div>
              <div className="border border-[#E8E6E1] rounded p-3 bg-[#FEF3C7]/45">
                <div className="text-[11px] text-[#92400E]">예약재고</div>
                <div className="text-lg font-mono font-semibold text-[#92400E] tabular-nums mt-0.5">
                  {drawerBal.reservedQty}ea
                </div>
              </div>
              <div className="border border-[#E8E6E1] rounded p-3 bg-[#ECFDF5]/60">
                <div className="text-[11px] text-[#065F46]">가용재고</div>
                <div className="text-lg font-mono font-semibold text-[#065F46] tabular-nums mt-0.5">
                  {drawerBal.availableQty}ea
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <h4 className="text-xs font-semibold text-[#141414]">
                보유 개체 시리얼 ({drawerUnits.length}ea)
              </h4>
              {drawerUnits.length === 0 ? (
                <div className="text-xs text-[#6B6861] border border-[#E8E6E1] rounded p-4">
                  등록된 개체 시리얼이 없습니다.
                </div>
              ) : (
                <div className="divide-y divide-[#E8E6E1] border border-[#E8E6E1] rounded">
                  {drawerUnits.map((u) => (
                    <div key={u.id} className="p-3 flex items-center gap-3 text-xs">
                      <img
                        src={u.qcPhotoUrls[0]}
                        alt={u.serialCode}
                        referrerPolicy="no-referrer"
                        className="w-11 h-11 rounded object-cover border border-[#E8E6E1] shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-mono font-semibold text-[#141414]">
                          {u.serialCode} · {u.locationBin}
                        </div>
                        <div className="text-[11px] text-[#6B6861] truncate">{u.qcNotes}</div>
                      </div>
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-[#FAF9F6] border border-[#E8E6E1] text-[#141414] shrink-0">
                        {UNIT_STATE_LABELS[u.state]}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <h4 className="text-xs font-semibold text-[#141414]">
                해당 SKU 원장 변동 내역 ({drawerLedger.length}건)
              </h4>
              {drawerLedger.length === 0 ? (
                <div className="text-xs text-[#6B6861] border border-[#E8E6E1] rounded p-4">
                  원장 기록이 없습니다.
                </div>
              ) : (
                <div className="divide-y divide-[#E8E6E1] border border-[#E8E6E1] rounded">
                  {drawerLedger.map((entry) => (
                    <div key={entry.id} className="p-3 space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="font-semibold text-[#141414]">
                          {LEDGER_EVENT_LABELS[entry.eventType]}
                        </span>
                        <span className="font-mono text-[#8A867D] tabular-nums">
                          {formatDateTime(entry.createdAt)}
                        </span>
                      </div>
                      <div className="flex justify-between font-mono text-[11px] text-[#6B6861]">
                        <span>{entry.referenceId}</span>
                        <span className="font-semibold text-[#141414]">
                          가용 {entry.beforeAvailable} → {entry.afterAvailable}
                        </span>
                      </div>
                      <div className="text-[#6B6861]">{entry.memo}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </SlideOverDrawer>

      {/* Cycle Count Adjustment Modal */}
      {adjustSkuId && (
        <div className="fixed inset-0 z-50 bg-[#141414]/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitAdjust}
            className="bg-white border border-[#E8E6E1] rounded max-w-md w-full p-5 space-y-4"
          >
            <h3 className="text-sm font-semibold text-[#141414]">
              창고 재고 실사(Cycle Count) 물리수량 조정
            </h3>
            <div className="space-y-3 text-xs">
              <div>
                <label htmlFor="cc-qty" className="block font-medium text-[#141414] mb-1">
                  실물 확인 수량 (Physical Qty)
                </label>
                <input
                  id="cc-qty"
                  type="number"
                  min={0}
                  value={actualQty}
                  onChange={(e) => setActualQty(Number(e.target.value))}
                  className="w-full border border-[#E8E6E1] rounded px-3 py-2 font-mono tabular-nums focus:outline-none focus:border-[#A68A64]"
                />
              </div>
              <div>
                <label htmlFor="cc-memo" className="block font-medium text-[#141414] mb-1">
                  조정 사유 (감사 로그 기록)
                </label>
                <input
                  id="cc-memo"
                  value={adjustMemo}
                  onChange={(e) => setAdjustMemo(e.target.value)}
                  required
                  className="w-full border border-[#E8E6E1] rounded px-3 py-2 focus:outline-none focus:border-[#A68A64]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdjustSkuId(null)}
                className="px-3.5 py-1.5 text-xs border border-[#E8E6E1] rounded text-[#6B6861]"
              >
                취소
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-medium bg-[#141414] text-white rounded hover:bg-[#8C7355]"
              >
                원장 반영 및 동기화
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
