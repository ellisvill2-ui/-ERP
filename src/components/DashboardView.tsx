import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react';
import { omsDataService } from '../services/omsDataService';
import type { OmsStateSnapshot, SalesChannelCode } from '../shared/types';
import {
  CHANNEL_LABELS,
  formatDateTime,
  formatKrw,
  LEDGER_EVENT_LABELS,
  ROLE_LABELS,
} from '../utils/format';
import type { NavTabId, QuickInspectTarget } from './LayoutShell';

interface DashboardViewProps {
  state: OmsStateSnapshot;
  onSyncChannels: (skuId?: string) => Promise<void>;
  onNavigate: (tab: NavTabId) => void;
  onQuickInspect: (target: QuickInspectTarget) => void;
  onResetDemo?: () => Promise<void>;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  state,
  onSyncChannels,
  onNavigate,
  onQuickInspect,
  onResetDemo,
}) => {
  const [syncing, setSyncing] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [schemaOpen, setSchemaOpen] = useState(false);
  const [schemaText, setSchemaText] = useState<string>('');
  const [loadingSchema, setLoadingSchema] = useState(false);
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number>(6);

  const activeOrders = state.orders.filter((o) => o.status !== 'CANCELLED');
  const pendingShipOrders = state.orders.filter(
    (o) => o.status === 'RESERVED' || o.status === 'PICKING'
  );
  const lowStockSkus = state.balances.filter((b) => b.availableQty <= 1);
  const mismatchedSnapshots = state.channelSnapshots.filter((s) => s.isMismatched);

  const grossRevenue = activeOrders.reduce((sum, o) => sum + o.unitPriceKrw * o.qty, 0);
  const totalLanded = activeOrders.reduce((sum, o) => sum + o.unitLandedCostKrw * o.qty, 0);
  const totalFees = activeOrders.reduce((sum, o) => sum + o.channelFeeKrw + o.pgFeeKrw, 0);
  const totalNetMargin = activeOrders.reduce((sum, o) => sum + o.netMarginKrw, 0);
  const netMarginRate =
    grossRevenue > 0 ? ((totalNetMargin / grossRevenue) * 100).toFixed(1) : '0.0';

  // Build 7-day Net Margin & Revenue trend anchored to live activeOrders total on today's point
  const trendData = useMemo(() => {
    const basePoints = [
      { label: 'D-6', date: '12/10', revRatio: 0.56, marginRate: 15.8 },
      { label: 'D-5', date: '12/11', revRatio: 0.72, marginRate: 16.4 },
      { label: 'D-4', date: '12/12', revRatio: 0.64, marginRate: 17.1 },
      { label: 'D-3', date: '12/13', revRatio: 0.88, marginRate: 16.2 },
      { label: 'D-2', date: '12/14', revRatio: 0.79, marginRate: 17.5 },
      { label: 'D-1', date: '12/15', revRatio: 0.94, marginRate: 16.9 },
      {
        label: '오늘',
        date: '12/16',
        revRatio: 1.0,
        marginRate: Number(netMarginRate) || 16.8,
      },
    ];
    const anchorRev = Math.max(grossRevenue, 12000000);
    return basePoints.map((pt, idx) => {
      const revenue = idx === 6 ? grossRevenue : Math.round(anchorRev * pt.revRatio);
      const netMargin =
        idx === 6 ? totalNetMargin : Math.round(revenue * (pt.marginRate / 100));
      return {
        ...pt,
        revenue,
        netMargin,
      };
    });
  }, [grossRevenue, totalNetMargin, netMarginRate]);

  const maxRev = Math.max(...trendData.map((d) => d.revenue), 1);
  const activeTrend = trendData[hoveredDayIdx] ?? trendData[6];

  const channels: SalesChannelCode[] = ['D2C', 'KREAM', 'MUSTIT', 'TRENBE', 'BALAAN'];
  const channelSummary = channels.map((code) => {
    const chOrders = activeOrders.filter((o) => o.channelCode === code);
    const rev = chOrders.reduce((s, o) => s + o.unitPriceKrw * o.qty, 0);
    const fees = chOrders.reduce((s, o) => s + o.channelFeeKrw + o.pgFeeKrw, 0);
    const margin = chOrders.reduce((s, o) => s + o.netMarginKrw, 0);
    return {
      code,
      name: CHANNEL_LABELS[code],
      orderCount: chOrders.length,
      revenue: rev,
      fees,
      netMargin: margin,
      marginPct: rev > 0 ? ((margin / rev) * 100).toFixed(1) : '0.0',
    };
  });

  const handleSyncAll = async (skuId?: string) => {
    setSyncing(true);
    try {
      await onSyncChannels(skuId);
    } finally {
      setSyncing(false);
    }
  };

  const handleOpenSchema = async () => {
    setSchemaOpen(true);
    if (!schemaText) {
      setLoadingSchema(true);
      try {
        const schema = await omsDataService.fetchSchema();
        setSchemaText(schema);
      } catch {
        setSchemaText('// 스키마를 불러오지 못했습니다.');
      } finally {
        setLoadingSchema(false);
      }
    }
  };

  const handleResetClick = async () => {
    if (!onResetDemo) return;
    setResetting(true);
    try {
      await onResetDemo();
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Action Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#141414] tracking-tight">
            전사 운영 현황 및 재고 정합성 대시보드
          </h2>
          <p className="text-sm text-[#6B6861] mt-0.5">
            해외 소싱 · 엑셀 입고 · 불변 재고 원장 · 멀티채널 · 통합 CS/RMA 실시간 연결
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {onResetDemo && (
            <button
              type="button"
              disabled={resetting}
              onClick={handleResetClick}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#E8E6E1] text-[#6B6861] rounded hover:border-[#A68A64] hover:text-[#141414] disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <RotateCcw className={`w-3.5 h-3.5 text-[#8C7355] ${resetting ? 'animate-spin' : ''}`} />
              <span>샘플 데이터 초기화</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleOpenSchema}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#E8E6E1] text-[#141414] rounded hover:border-[#A68A64] transition-colors whitespace-nowrap"
          >
            <Database className="w-3.5 h-3.5 text-[#8C7355]" />
            <span>아키텍처 · Prisma 스키마</span>
          </button>
          <button
            type="button"
            disabled={syncing}
            onClick={() => handleSyncAll()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#141414] text-white rounded hover:bg-[#8C7355] disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>전 채널 재고 원클릭 재동기화</span>
          </button>
        </div>
      </div>

      {/* Top 4 KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E8E6E1] rounded p-5">
          <div className="text-xs font-medium text-[#6B6861]">누적 주문 · 출고 대기</div>
          <div className="mt-2.5 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-semibold text-[#141414] tabular-nums">
              {activeOrders.length}건
            </span>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="px-2 py-0.5 rounded text-[11px] font-medium bg-[#FEF3C7] text-[#92400E] hover:opacity-85 tabular-nums whitespace-nowrap"
            >
              미발송 {pendingShipOrders.length}건
            </button>
          </div>
          <div className="mt-2 text-xs text-[#6B6861] tabular-nums">
            총 결제액 {formatKrw(grossRevenue)}
          </div>
        </div>

        <div className="bg-white border border-[#E8E6E1] rounded p-5">
          <div className="text-xs font-medium text-[#6B6861]">실질 순이익 (Net Margin)</div>
          <div className="mt-2.5 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-semibold text-[#065F46] tabular-nums">
              {formatKrw(totalNetMargin)}
            </span>
            <span className="px-2 py-0.5 rounded text-[11px] font-mono font-semibold bg-[#ECFDF5] text-[#065F46] tabular-nums">
              {netMarginRate}%
            </span>
          </div>
          <div className="mt-2 text-xs text-[#6B6861] tabular-nums">
            매입원가 {formatKrw(totalLanded)} · 수수료 {formatKrw(totalFees)}
          </div>
        </div>

        <div className="bg-white border border-[#E8E6E1] rounded p-5">
          <div className="text-xs font-medium text-[#6B6861]">품절 임박 SKU (가용 1개 이하)</div>
          <div className="mt-2.5 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-semibold text-[#141414] tabular-nums">
              {lowStockSkus.length}종
            </span>
            <button
              type="button"
              onClick={() => onNavigate('ledger')}
              className="text-xs font-medium text-[#8C7355] hover:text-[#141414] underline-offset-4 hover:underline"
            >
              재고 원장 확인
            </button>
          </div>
          <div className="mt-2 text-xs text-[#6B6861] tabular-nums">
            총 SKU {state.skus.length}종 · 개체 {state.units.length}ea 관리중
          </div>
        </div>

        <div className="bg-white border border-[#E8E6E1] rounded p-5">
          <div className="text-xs font-medium text-[#6B6861]">원장 vs 플랫폼 재고 정합성</div>
          <div className="mt-2.5 flex items-baseline justify-between gap-2">
            <span
              className={`px-2 py-0.5 rounded text-sm font-semibold tabular-nums ${
                mismatchedSnapshots.length > 0
                  ? 'bg-[#FEF2F2] text-[#991B1B]'
                  : 'bg-[#ECFDF5] text-[#065F46]'
              }`}
            >
              {mismatchedSnapshots.length > 0
                ? `불일치 ${mismatchedSnapshots.length}건`
                : '100% 일치'}
            </span>
            <span className="text-xs text-[#6B6861] tabular-nums">
              모니터링 {state.channelSnapshots.length}건
            </span>
          </div>
          <div className="mt-2 text-xs text-[#6B6861]">
            {mismatchedSnapshots.length > 0
              ? '중복 판매 방지를 위해 즉시 동기화 필요'
              : '모든 외부 플랫폼 가용 수량이 원장과 동일함'}
          </div>
        </div>
      </div>

      {/* Net Margin Trend Chart + Channel Summary Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Net Margin Trend Chart (SVG) */}
        <section className="xl:col-span-5 bg-white border border-[#E8E6E1] rounded p-5 flex flex-col justify-between space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#141414]">
                실질 순이익(Net Margin) 7일 추이
              </h3>
              <p className="text-xs text-[#6B6861] mt-0.5">
                일별 결제 매출 대비 관부가세·수수료 차감 순수익 추이
              </p>
            </div>
            <div className="text-right font-mono tabular-nums">
              <div className="text-[11px] text-[#8C7355]">{activeTrend.date} ({activeTrend.label})</div>
              <div className="text-sm font-semibold text-[#141414]">
                +{formatKrw(activeTrend.netMargin)}
              </div>
            </div>
          </div>

          {/* Interactive SVG Chart */}
          <div className="pt-2">
            <svg
              viewBox="0 0 420 180"
              className="w-full h-44 overflow-visible"
              role="img"
              aria-label="실질 순이익 7일 추이 차트"
            >
              {[0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = 148 - ratio * 124;
                return (
                  <line
                    key={ratio}
                    x1="12"
                    y1={y}
                    x2="408"
                    y2={y}
                    stroke="#E8E6E1"
                    strokeDasharray="3 3"
                  />
                );
              })}

              {/* Revenue bars + Net margin trend points */}
              {trendData.map((d, idx) => {
                const xCenter = 36 + idx * 58;
                const barH = Math.max(8, (d.revenue / maxRev) * 116);
                const barY = 148 - barH;
                const isSelected = idx === hoveredDayIdx;
                return (
                  <g
                    key={d.date}
                    onMouseEnter={() => setHoveredDayIdx(idx)}
                    onClick={() => setHoveredDayIdx(idx)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={xCenter - 14}
                      y={barY}
                      width="28"
                      height={barH}
                      rx="2"
                      fill={isSelected ? '#141414' : '#ECE9E2'}
                    />
                    <text
                      x={xCenter}
                      y="168"
                      textAnchor="middle"
                      className="fill-[#6B6861] text-[10px] font-mono"
                    >
                      {d.date}
                    </text>
                  </g>
                );
              })}

              {/* Net Margin Trend Polyline in Champagne Bronze */}
              <polyline
                fill="none"
                stroke="#A68A64"
                strokeWidth="2.5"
                points={trendData
                  .map((d, idx) => {
                    const xCenter = 36 + idx * 58;
                    const y = 148 - Math.max(10, (d.netMargin / maxRev) * 320);
                    return `${xCenter},${y}`;
                  })
                  .join(' ')}
              />
              {trendData.map((d, idx) => {
                const xCenter = 36 + idx * 58;
                const y = 148 - Math.max(10, (d.netMargin / maxRev) * 320);
                const isSelected = idx === hoveredDayIdx;
                return (
                  <circle
                    key={`pt-${d.date}`}
                    cx={xCenter}
                    cy={y}
                    r={isSelected ? 5 : 3.5}
                    fill={isSelected ? '#A68A64' : '#FFFFFF'}
                    stroke="#A68A64"
                    strokeWidth="2"
                    onMouseEnter={() => setHoveredDayIdx(idx)}
                    className="cursor-pointer"
                  />
                );
              })}
            </svg>
          </div>

          <div className="pt-3 border-t border-[#E8E6E1] flex items-center justify-between text-xs tabular-nums">
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5 text-[#6B6861]">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#141414] inline-block" />
                매출액 {formatKrw(activeTrend.revenue)}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#6B6861]">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#A68A64] inline-block" />
                순이익률 {activeTrend.marginRate}%
              </span>
            </div>
            <span className="font-mono text-[11px] text-[#8C7355]">일별 실시간 집계</span>
          </div>
        </section>

        {/* Channel Net Margin Table */}
        <section className="xl:col-span-7 bg-white border border-[#E8E6E1] rounded overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E8E6E1] flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#141414]">
              채널별 실질 매출 · 수수료 · 순이익(Net Margin) 정산 현황
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('channels')}
              className="text-xs font-medium text-[#8C7355] hover:text-[#141414] inline-flex items-center gap-1"
            >
              <span>가격 정책 수정</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E8E6E1] bg-[#FAF9F6] text-[12px] font-medium text-[#6B6861] whitespace-nowrap">
                  <th className="py-3 px-4">판매 채널</th>
                  <th className="py-3 px-4 text-right">주문수</th>
                  <th className="py-3 px-4 text-right">매출액</th>
                  <th className="py-3 px-4 text-right">플랫폼/PG 수수료</th>
                  <th className="py-3 px-4 text-right">실질 순이익</th>
                  <th className="py-3 px-4 text-right">순이익률</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E6E1] text-[13px]">
                {channelSummary.map((ch) => (
                  <tr key={ch.code} className="hover:bg-[#FAF9F6]/80">
                    <td className="py-3.5 px-4 font-medium text-[#141414] whitespace-nowrap">
                      {ch.name}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#6B6861]">
                      {ch.orderCount}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#141414]">
                      {formatKrw(ch.revenue)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#6B6861]">
                      -{formatKrw(ch.fees)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums text-[#065F46]">
                      {formatKrw(ch.netMargin)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#141414]">
                      {ch.marginPct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Inventory Discrepancy Alert + Recent Ledger Split */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="xl:col-span-2 bg-white border border-[#E8E6E1] rounded overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E8E6E1] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {mismatchedSnapshots.length > 0 ? (
                <AlertTriangle className="w-4 h-4 text-[#92400E] shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-[#065F46] shrink-0" />
              )}
              <div>
                <h3 className="text-sm font-semibold text-[#141414]">
                  사내 불변 원장 vs 외부 명품 플랫폼 재고 불일치 감시
                </h3>
                <p className="text-xs text-[#6B6861]">
                  외부 채널 수량이 원장 가용재고(available)보다 높으면 초과 판매 위험이 발생합니다.
                </p>
              </div>
            </div>
            {mismatchedSnapshots.length > 0 && (
              <button
                type="button"
                disabled={syncing}
                onClick={() => handleSyncAll()}
                className="px-3.5 py-1.5 text-xs font-medium bg-[#A68A64] text-white rounded hover:bg-[#8C7355] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                불일치 {mismatchedSnapshots.length}건 일괄 재동기화
              </button>
            )}
          </div>

          {mismatchedSnapshots.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-[#6B6861]">
              현재 모든 외부 플랫폼(KREAM, 머스트잇, 트렌비)과 자사몰 재고가 불변 재고 원장과 100% 일치합니다.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E8E6E1] bg-[#FAF9F6] text-[11px] font-medium text-[#6B6861] whitespace-nowrap">
                    <th className="py-2.5 px-3">상품 / SKU</th>
                    <th className="py-2.5 px-2.5">채널</th>
                    <th className="py-2.5 px-2.5 text-right">원장</th>
                    <th className="py-2.5 px-2.5 text-right">노출</th>
                    <th className="py-2.5 px-2.5">위험 진단</th>
                    <th className="py-2.5 px-3 text-right">조치</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E6E1] text-[13px]">
                  {mismatchedSnapshots.map((snap) => {
                    const isOverReported = snap.reportedQty > snap.ledgerAvailableQty;
                    const skuObj = state.skus.find((s) => s.id === snap.skuId);
                    const prod = skuObj
                      ? state.products.find((p) => p.id === skuObj.productId)
                      : undefined;
                    return (
                      <tr key={snap.id} className="hover:bg-[#FAF9F6]/80">
                        <td className="py-3 px-3">
                          <button
                            type="button"
                            onClick={() => onQuickInspect({ type: 'SKU', skuId: snap.skuId })}
                            className="flex items-center gap-2.5 text-left group"
                          >
                            <img
                              src={prod?.heroImageUrl}
                              alt={snap.productName}
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 rounded object-cover border border-[#E8E6E1] shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="text-[10px] tracking-wider uppercase font-semibold text-[#8C7355] truncate max-w-[180px]">
                                {prod?.brand ?? 'LUXURY'} · <span className="font-mono">{snap.skuCode}</span>
                              </div>
                              <div className="text-xs font-medium text-[#141414] group-hover:underline max-w-[180px] truncate">
                                {prod?.nameKo ?? snap.productName}
                              </div>
                            </div>
                          </button>
                        </td>
                        <td className="py-3 px-2.5 font-medium text-xs text-[#141414] whitespace-nowrap">
                          {CHANNEL_LABELS[snap.channelCode]}
                        </td>
                        <td className="py-3 px-2.5 text-right font-mono font-semibold text-[#141414] tabular-nums">
                          {snap.ledgerAvailableQty}
                        </td>
                        <td className="py-3 px-2.5 text-right font-mono font-semibold text-[#92400E] tabular-nums">
                          {snap.reportedQty}
                        </td>
                        <td className="py-3 px-2.5 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium ${
                              isOverReported
                                ? 'bg-[#FEF2F2] text-[#991B1B]'
                                : 'bg-[#FEF3C7] text-[#92400E]'
                            }`}
                          >
                            {isOverReported ? '초과 노출 (중복판매 위험)' : '과소 노출 (매출 손실)'}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleSyncAll(snap.skuId)}
                            className="px-2.5 py-1 text-[11px] font-medium border border-[#E8E6E1] rounded text-[#141414] hover:bg-[#141414] hover:text-white hover:border-[#141414] transition-colors whitespace-nowrap"
                          >
                            원클릭 재동기화
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Recent Immutable Ledger & Audit Feed */}
        <section className="bg-white border border-[#E8E6E1] rounded overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-[#E8E6E1] flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#141414]">최근 재고 원장 및 감사 로그</h3>
            <button
              type="button"
              onClick={() => onNavigate('ledger')}
              className="text-xs font-medium text-[#8C7355] hover:text-[#141414]"
            >
              전체 보기
            </button>
          </div>
          <div className="divide-y divide-[#E8E6E1] flex-1 overflow-y-auto max-h-[360px]">
            {state.ledger.slice(0, 6).map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => onQuickInspect({ type: 'SKU', skuId: entry.skuId })}
                className="w-full text-left px-4 py-3 space-y-1 hover:bg-[#FAF9F6] transition-colors"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#141414]">
                    {LEDGER_EVENT_LABELS[entry.eventType]}
                  </span>
                  <span className="font-mono text-[#8A867D] tabular-nums">
                    {formatDateTime(entry.createdAt)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-[#8C7355]">{entry.skuCode}</span>
                  <span className="font-mono font-semibold tabular-nums text-[#141414]">
                    가용 {entry.beforeAvailable} → {entry.afterAvailable}
                  </span>
                </div>
                <p className="text-xs text-[#6B6861] truncate">{entry.memo}</p>
              </button>
            ))}
            {state.auditLogs.slice(0, 3).map((log) => (
              <div key={log.id} className="px-4 py-2.5 bg-[#FAF9F6]/70 space-y-0.5">
                <div className="flex items-center justify-between text-[11px] text-[#6B6861]">
                  <span>{ROLE_LABELS[log.actorRole]}</span>
                  <span className="font-mono tabular-nums">{formatDateTime(log.createdAt)}</span>
                </div>
                <div className="text-xs text-[#141414] truncate">{log.detail}</div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Architecture & Prisma Schema Modal */}
      {schemaOpen && (
        <div className="fixed inset-0 z-50 bg-[#141414]/45 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E8E6E1] rounded max-w-4xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E8E6E1] flex items-center justify-between bg-[#FAF9F6]">
              <div>
                <h3 className="text-base font-semibold text-[#141414]">
                  End-to-End 부서별 데이터 흐름 & 통합 DB 스키마 (schema.prisma)
                </h3>
                <p className="text-xs text-[#6B6861]">
                  MD/소싱 → 물류/창고(불변 원장) → 온라인운영(R2/채널) → 통합 CS/RMA → 정산
                </p>
              </div>
              <button
                type="button"
                aria-label="모달 닫기"
                onClick={() => setSchemaOpen(false)}
                className="p-1.5 text-[#6B6861] hover:text-[#141414] rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-5 gap-2 text-xs">
                {[
                  { team: '01. MD / 소싱팀', desc: '부티크 PO · 환율/관부가세 Landed Cost 확정' },
                  { team: '02. 물류 / 창고팀', desc: '엑셀 자동입고 · 시리얼/검수사진 · 원장 반영' },
                  { team: '03. 온라인운영팀', desc: 'R2 미디어 · 상세빌더 · 채널별 가격/재고 동기화' },
                  { team: '04. 통합 CS / RMA', desc: '검수사진 즉시조회 · 반품 등급판정 · 정상건 복원' },
                  { team: '05. 경영 / 정산팀', desc: '채널 수수료·원가 차감 실질 순이익 · 재고 실사' },
                ].map((step) => (
                  <div
                    key={step.team}
                    className="border border-[#E8E6E1] rounded p-2.5 bg-[#FAF9F6]"
                  >
                    <div className="font-semibold text-[#141414]">{step.team}</div>
                    <div className="text-[#6B6861] mt-1 leading-relaxed">{step.desc}</div>
                  </div>
                ))}
              </div>
              <pre className="text-xs font-mono bg-[#141414] text-[#FAF9F6] p-4 rounded overflow-x-auto max-h-[420px]">
                {loadingSchema ? '스키마 로딩중...' : schemaText}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
