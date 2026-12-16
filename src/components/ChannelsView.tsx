import React, { useState } from 'react';
import { RefreshCw, Tag } from 'lucide-react';
import type { MemberTier, OmsStateSnapshot, SalesChannelCode } from '../shared/types';
import { formatKrw } from '../utils/format';

interface ChannelsViewProps {
  state: OmsStateSnapshot;
  onUpdateRule: (payload: {
    channelCode: SalesChannelCode;
    commissionRatePct: number;
    targetMarginPct: number;
    fxBufferPct: number;
  }) => Promise<void>;
  onSyncAll: () => Promise<void>;
  onTogglePreOrder: (productId: string) => Promise<void>;
}

export const ChannelsView: React.FC<ChannelsViewProps> = ({
  state,
  onUpdateRule,
  onSyncAll,
  onTogglePreOrder,
}) => {
  const [selectedChannel, setSelectedChannel] = useState<SalesChannelCode>('MUSTIT');
  const activeRule =
    state.channelRules.find((r) => r.channelCode === selectedChannel) ??
    state.channelRules[0];

  const [commission, setCommission] = useState(activeRule.commissionRatePct);
  const [margin, setMargin] = useState(activeRule.targetMarginPct);
  const [fxBuffer, setFxBuffer] = useState(activeRule.fxBufferPct);
  const [d2cTier, setD2cTier] = useState<MemberTier>('STANDARD');
  const [saving, setSaving] = useState(false);

  const handleSelectChannel = (code: SalesChannelCode) => {
    setSelectedChannel(code);
    const r = state.channelRules.find((rule) => rule.channelCode === code);
    if (r) {
      setCommission(r.commissionRatePct);
      setMargin(r.targetMarginPct);
      setFxBuffer(r.fxBufferPct);
    }
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onUpdateRule({
        channelCode: selectedChannel,
        commissionRatePct: commission,
        targetMarginPct: margin,
        fxBufferPct: fxBuffer,
      });
    } finally {
      setSaving(false);
    }
  };

  const tierDiscountFactor = d2cTier === 'VVIP' ? 0.92 : d2cTier === 'VIP' ? 0.95 : 1;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#141414] tracking-tight">
            멀티 플랫폼 · 자사몰(D2C) 통합 가격 정책 & 실시간 재고 동기화
          </h2>
          <p className="text-sm text-[#6B6861] mt-0.5">
            실제 매입원가(Landed Cost)에 채널별 수수료율 · 목표 마진율 · 환율 버퍼 · 자사몰 회원등급 할인을 반영해 판매가를 자동 산출합니다.
          </p>
        </div>

        <button
          type="button"
          onClick={onSyncAll}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#141414] text-white rounded hover:bg-[#8C7355] whitespace-nowrap shrink-0 transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>전 채널 판매가 · 재고 일괄 배포</span>
        </button>
      </div>

      {/* Channel Pricing Policy Editor */}
      <section className="bg-white border border-[#E8E6E1] rounded p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E8E6E1]">
          <div className="flex items-center gap-2">
            <Tag className="w-4 h-4 text-[#8C7355]" />
            <h3 className="text-sm font-semibold text-[#141414]">채널별 마진 · 수수료 규칙</h3>
          </div>
          <div className="flex flex-wrap gap-1 bg-[#EFECE5] p-1 rounded">
            {state.channelRules.map((rule) => (
              <button
                key={rule.channelCode}
                type="button"
                onClick={() => handleSelectChannel(rule.channelCode)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                  selectedChannel === rule.channelCode
                    ? 'bg-white text-[#141414]'
                    : 'text-[#6B6861] hover:text-[#141414]'
                }`}
              >
                {rule.channelName}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSaveRule} className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-end text-xs">
          <div>
            <label htmlFor="ch-comm" className="block font-medium text-[#141414] mb-1">
              플랫폼 수수료율 (%)
            </label>
            <input
              id="ch-comm"
              type="number"
              step={0.1}
              value={commission}
              onChange={(e) => setCommission(Number(e.target.value))}
              className="w-full border border-[#E8E6E1] rounded px-3 py-2 font-mono tabular-nums focus:outline-none focus:border-[#A68A64]"
            />
          </div>
          <div>
            <label htmlFor="ch-margin" className="block font-medium text-[#141414] mb-1">
              목표 순수익 마진율 (%)
            </label>
            <input
              id="ch-margin"
              type="number"
              step={0.5}
              value={margin}
              onChange={(e) => setMargin(Number(e.target.value))}
              className="w-full border border-[#E8E6E1] rounded px-3 py-2 font-mono tabular-nums focus:outline-none focus:border-[#A68A64]"
            />
          </div>
          <div>
            <label htmlFor="ch-fx" className="block font-medium text-[#141414] mb-1">
              환율 변동 버퍼 (%)
            </label>
            <input
              id="ch-fx"
              type="number"
              step={0.5}
              value={fxBuffer}
              onChange={(e) => setFxBuffer(Number(e.target.value))}
              className="w-full border border-[#E8E6E1] rounded px-3 py-2 font-mono tabular-nums focus:outline-none focus:border-[#A68A64]"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 bg-[#141414] text-white font-medium rounded hover:bg-[#8C7355] disabled:opacity-50 transition-colors"
          >
            {saving ? '재계산 중...' : '판매가 자동 재산출 적용'}
          </button>
        </form>
      </section>

      {/* Master SKU Multi-Channel Price Matrix */}
      <section className="bg-white border border-[#E8E6E1] rounded overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E8E6E1] flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-[#141414]">
            마스터 상품 · 채널별 자동 판매가 및 예약판매(Pre-order) 관리
          </h3>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-[#6B6861]">자사몰 회원등급 시뮬레이션:</span>
            {(['STANDARD', 'VIP', 'VVIP'] as MemberTier[]).map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => setD2cTier(tier)}
                className={`px-2.5 py-1 rounded border font-mono ${
                  d2cTier === tier
                    ? 'bg-[#141414] text-white border-[#141414]'
                    : 'bg-white text-[#6B6861] border-[#E8E6E1]'
                }`}
              >
                {tier}
                {tier === 'VIP' ? ' (-5%)' : tier === 'VVIP' ? ' (-8%)' : ''}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E8E6E1] bg-[#FAF9F6] text-[#6B6861] font-medium whitespace-nowrap">
                <th className="py-3 px-4">상품 / 브랜드 / SKU</th>
                <th className="py-3 px-4 text-right">가용 재고</th>
                <th className="py-3 px-4 text-right">실매입원가</th>
                <th className="py-3 px-4 text-right">자사몰 D2C ({d2cTier})</th>
                <th className="py-3 px-4 text-right">KREAM</th>
                <th className="py-3 px-4 text-right">머스트잇</th>
                <th className="py-3 px-4 text-right">트렌비</th>
                <th className="py-3 px-4 text-center">예약판매</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E6E1]">
              {state.skus.map((sku) => {
                const prod = state.products.find((p) => p.id === sku.productId)!;
                const bal = state.balances.find((b) => b.skuId === sku.id);
                const findListing = (ch: SalesChannelCode) =>
                  state.channelListings.find(
                    (l) => l.skuId === sku.id && l.channelCode === ch
                  );
                const d2c = findListing('D2C');
                const kream = findListing('KREAM');
                const mustit = findListing('MUSTIT');
                const trenbe = findListing('TRENBE');
                const d2cPrice = d2c
                  ? Math.round((d2c.listedPriceKrw * tierDiscountFactor) / 1000) * 1000
                  : 0;

                return (
                  <tr key={sku.id} className="hover:bg-[#FAF9F6]/80">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <img
                          src={prod.heroImageUrl}
                          alt={prod.nameKo}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded object-cover border border-[#E8E6E1] shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-[10px] tracking-wider uppercase font-semibold text-[#8C7355]">
                            {prod.brand} · <span className="font-mono text-[#6B6861]">{sku.skuCode}</span> · {sku.normalizedSize}
                          </div>
                          <div className="font-medium text-[#141414] max-w-[260px] truncate">
                            {prod.nameKo}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums">
                      <span
                        className={`inline-block px-2 py-0.5 rounded ${
                          (bal?.availableQty ?? 0) <= 1
                            ? 'bg-[#FEF3C7] text-[#92400E]'
                            : 'bg-[#ECFDF5] text-[#065F46]'
                        }`}
                      >
                        {bal?.availableQty ?? 0}ea
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#6B6861]">
                      {formatKrw(sku.landedCostKrw)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                      <div className="font-semibold text-[#141414]">{formatKrw(d2cPrice)}</div>
                      <div className="text-[11px] text-[#065F46]">
                        순익 +{formatKrw(d2c?.expectedNetMarginKrw ?? 0)}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#141414]">
                      {formatKrw(kream?.listedPriceKrw ?? 0)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#141414]">
                      {formatKrw(mustit?.listedPriceKrw ?? 0)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#141414]">
                      {formatKrw(trenbe?.listedPriceKrw ?? 0)}
                    </td>
                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onTogglePreOrder(prod.id)}
                        className={`px-2.5 py-1 rounded text-[11px] font-medium border transition-colors ${
                          prod.isPreOrder
                            ? 'bg-[#141414] text-white border-[#141414]'
                            : 'bg-white text-[#6B6861] border-[#E8E6E1] hover:border-[#A68A64]'
                        }`}
                      >
                        {prod.isPreOrder ? '예약판매 ON' : '일반판매'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
