import React, { useMemo, useState } from 'react';
import { Calculator, Plus } from 'lucide-react';
import type { OmsStateSnapshot } from '../shared/types';
import { formatDateTime, formatKrw, PO_STATUS_LABELS } from '../utils/format';

interface SourcingViewProps {
  state: OmsStateSnapshot;
  onCreatePo: (payload: Record<string, unknown>) => Promise<void>;
}

export const SourcingView: React.FC<SourcingViewProps> = ({ state, onCreatePo }) => {
  const [selectedSkuId, setSelectedSkuId] = useState(state.skus[0]?.id ?? '');
  const [supplierName, setSupplierName] = useState('Antonia Milano');
  const [country, setCountry] = useState('Italy');
  const [invoiceNumber, setInvoiceNumber] = useState('INV-ANT-2026-991');
  const [currency, setCurrency] = useState<'EUR' | 'USD' | 'GBP'>('EUR');
  const [fxRate, setFxRate] = useState(1505);
  const [unitWholesalePrice, setUnitWholesalePrice] = useState(1180);
  const [orderedQty, setOrderedQty] = useState(2);
  const [intlShippingFeeKrw, setIntlShippingFeeKrw] = useState(260000);
  const [customsDutyRatePct, setCustomsDutyRatePct] = useState(8);
  const [vatRatePct, setVatRatePct] = useState(10);
  const [customsBrokerFeeKrw, setCustomsBrokerFeeKrw] = useState(45000);
  const [awbTrackingNo, setAwbTrackingNo] = useState('DHL-8829104411');
  const [submitting, setSubmitting] = useState(false);

  const calc = useMemo(() => {
    const qty = Math.max(1, orderedQty);
    const foreignTotalKrw = Math.round(unitWholesalePrice * qty * fxRate);
    const taxable = foreignTotalKrw + intlShippingFeeKrw;
    const dutyKrw = Math.round(taxable * (customsDutyRatePct / 100));
    const vatKrw = Math.round((taxable + dutyKrw) * (vatRatePct / 100));
    const totalLandedKrw =
      foreignTotalKrw + dutyKrw + vatKrw + intlShippingFeeKrw + customsBrokerFeeKrw;
    const unitLandedKrw = Math.round(totalLandedKrw / qty);
    return { foreignTotalKrw, dutyKrw, vatKrw, totalLandedKrw, unitLandedKrw };
  }, [
    unitWholesalePrice,
    orderedQty,
    fxRate,
    intlShippingFeeKrw,
    customsDutyRatePct,
    vatRatePct,
    customsBrokerFeeKrw,
  ]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onCreatePo({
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
        skuId: selectedSkuId,
        orderedQty,
        unitWholesalePrice,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-[#141414] tracking-tight">
          해외 부티크 소싱 · 통관 · 실제 매입원가(Landed Cost) 관리
        </h2>
        <p className="text-sm text-[#6B6861] mt-0.5">
          인보이스 외화 단가에 결제 환율 · 해외 운송비 · 관세 · 부가세 · 관세사 수수료를 합산해 개체별 실원가를 산출합니다.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Landed Cost Calculator & PO Creation Form */}
        <form
          onSubmit={handleSubmit}
          className="xl:col-span-5 bg-white border border-[#E8E6E1] rounded p-5 space-y-4"
        >
          <div className="flex items-center gap-2 pb-3 border-b border-[#E8E6E1]">
            <Calculator className="w-4 h-4 text-[#8C7355]" />
            <h3 className="text-sm font-semibold text-[#141414]">
              실제 매입원가 계산기 & 신규 PO 등록
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="sm:col-span-2">
              <label htmlFor="po-sku" className="block font-medium text-[#141414] mb-1">
                대상 SKU 선택
              </label>
              <select
                id="po-sku"
                value={selectedSkuId}
                onChange={(e) => setSelectedSkuId(e.target.value)}
                className="w-full border border-[#E8E6E1] rounded px-2.5 py-2 text-[#141414] bg-[#FAF9F6] focus:outline-none focus:border-[#A68A64]"
              >
                {state.skus.map((sku) => {
                  const p = state.products.find((pr) => pr.id === sku.productId);
                  return (
                    <option key={sku.id} value={sku.id}>
                      {sku.skuCode} · {p?.brand} {p?.nameKo} ({sku.normalizedSize})
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label htmlFor="po-supplier" className="block font-medium text-[#141414] mb-1">
                해외 부티크 (공급처)
              </label>
              <input
                id="po-supplier"
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                required
                className="w-full border border-[#E8E6E1] rounded px-2.5 py-1.5 focus:outline-none focus:border-[#A68A64]"
              />
            </div>

            <div>
              <label htmlFor="po-country" className="block font-medium text-[#141414] mb-1">
                발송 국가
              </label>
              <input
                id="po-country"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                required
                className="w-full border border-[#E8E6E1] rounded px-2.5 py-1.5 focus:outline-none focus:border-[#A68A64]"
              />
            </div>

            <div>
              <label htmlFor="po-inv" className="block font-medium text-[#141414] mb-1">
                인보이스 번호
              </label>
              <input
                id="po-inv"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                required
                className="w-full border border-[#E8E6E1] rounded px-2.5 py-1.5 font-mono focus:outline-none focus:border-[#A68A64]"
              />
            </div>

            <div>
              <label htmlFor="po-awb" className="block font-medium text-[#141414] mb-1">
                해외 운송장 (AWB)
              </label>
              <input
                id="po-awb"
                value={awbTrackingNo}
                onChange={(e) => setAwbTrackingNo(e.target.value)}
                className="w-full border border-[#E8E6E1] rounded px-2.5 py-1.5 font-mono focus:outline-none focus:border-[#A68A64]"
              />
            </div>

            <div>
              <label htmlFor="po-curr" className="block font-medium text-[#141414] mb-1">
                결제 통화
              </label>
              <select
                id="po-curr"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as 'EUR' | 'USD' | 'GBP')}
                className="w-full border border-[#E8E6E1] rounded px-2.5 py-1.5 bg-[#FAF9F6]"
              >
                <option value="EUR">EUR (€)</option>
                <option value="USD">USD ($)</option>
                <option value="GBP">GBP (£)</option>
              </select>
            </div>

            <div>
              <label htmlFor="po-fx" className="block font-medium text-[#141414] mb-1">
                결제 환율 (KRW)
              </label>
              <input
                id="po-fx"
                type="number"
                value={fxRate}
                onChange={(e) => setFxRate(Number(e.target.value))}
                min={1}
                className="w-full border border-[#E8E6E1] rounded px-2.5 py-1.5 font-mono tabular-nums focus:outline-none focus:border-[#A68A64]"
              />
            </div>

            <div>
              <label htmlFor="po-price" className="block font-medium text-[#141414] mb-1">
                인보이스 개당 단가 ({currency})
              </label>
              <input
                id="po-price"
                type="number"
                value={unitWholesalePrice}
                onChange={(e) => setUnitWholesalePrice(Number(e.target.value))}
                min={1}
                className="w-full border border-[#E8E6E1] rounded px-2.5 py-1.5 font-mono tabular-nums focus:outline-none focus:border-[#A68A64]"
              />
            </div>

            <div>
              <label htmlFor="po-qty" className="block font-medium text-[#141414] mb-1">
                발주 수량 (EA)
              </label>
              <input
                id="po-qty"
                type="number"
                value={orderedQty}
                onChange={(e) => setOrderedQty(Number(e.target.value))}
                min={1}
                className="w-full border border-[#E8E6E1] rounded px-2.5 py-1.5 font-mono tabular-nums focus:outline-none focus:border-[#A68A64]"
              />
            </div>

            <div>
              <label htmlFor="po-ship" className="block font-medium text-[#141414] mb-1">
                해외 항공운송비 (KRW)
              </label>
              <input
                id="po-ship"
                type="number"
                value={intlShippingFeeKrw}
                onChange={(e) => setIntlShippingFeeKrw(Number(e.target.value))}
                min={0}
                className="w-full border border-[#E8E6E1] rounded px-2.5 py-1.5 font-mono tabular-nums focus:outline-none focus:border-[#A68A64]"
              />
            </div>

            <div>
              <label htmlFor="po-duty" className="block font-medium text-[#141414] mb-1">
                관세율 (%) / 부가세 (%)
              </label>
              <div className="flex gap-2">
                <input
                  id="po-duty"
                  type="number"
                  value={customsDutyRatePct}
                  onChange={(e) => setCustomsDutyRatePct(Number(e.target.value))}
                  min={0}
                  step={0.5}
                  className="w-1/2 border border-[#E8E6E1] rounded px-2 py-1.5 font-mono tabular-nums focus:outline-none focus:border-[#A68A64]"
                />
                <input
                  aria-label="부가세율"
                  type="number"
                  value={vatRatePct}
                  onChange={(e) => setVatRatePct(Number(e.target.value))}
                  min={0}
                  className="w-1/2 border border-[#E8E6E1] rounded px-2 py-1.5 font-mono tabular-nums focus:outline-none focus:border-[#A68A64]"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="po-broker" className="block font-medium text-[#141414] mb-1">
                관세사 통관 수수료 (KRW)
              </label>
              <input
                id="po-broker"
                type="number"
                value={customsBrokerFeeKrw}
                onChange={(e) => setCustomsBrokerFeeKrw(Number(e.target.value))}
                min={0}
                className="w-full border border-[#E8E6E1] rounded px-2.5 py-1.5 font-mono tabular-nums focus:outline-none focus:border-[#A68A64]"
              />
            </div>
          </div>

          {/* Live Breakdown Summary */}
          <div className="bg-[#FAF9F6] border border-[#E8E6E1] rounded p-3.5 space-y-1.5 text-xs">
            <div className="flex justify-between text-[#6B6861]">
              <span>외화 물품대금 환산</span>
              <span className="font-mono tabular-nums">{formatKrw(calc.foreignTotalKrw)}</span>
            </div>
            <div className="flex justify-between text-[#6B6861]">
              <span>관세 ({customsDutyRatePct}%) + 부가세 ({vatRatePct}%)</span>
              <span className="font-mono tabular-nums">
                {formatKrw(calc.dutyKrw + calc.vatKrw)}
              </span>
            </div>
            <div className="flex justify-between text-[#6B6861]">
              <span>항공운송비 + 관세사 수수료</span>
              <span className="font-mono tabular-nums">
                {formatKrw(intlShippingFeeKrw + customsBrokerFeeKrw)}
              </span>
            </div>
            <div className="pt-2 border-t border-[#E8E6E1] flex justify-between items-baseline font-semibold text-[#141414]">
              <span>개당 최종 매입원가 (Landed Cost)</span>
              <span className="text-base font-mono tabular-nums text-[#8C7355]">
                {formatKrw(calc.unitLandedKrw)}
              </span>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium bg-[#141414] text-white rounded hover:bg-[#8C7355] disabled:opacity-50 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>PO 등록 및 입고예정 재고(+{orderedQty}ea) 반영</span>
          </button>
        </form>

        {/* Purchase Orders List */}
        <section className="xl:col-span-7 bg-white border border-[#E8E6E1] rounded overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E8E6E1] flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#141414]">
              해외 부티크 발주(PO) 및 세관 통관 현황 ({state.purchaseOrders.length}건)
            </h3>
          </div>

          <div className="divide-y divide-[#E8E6E1]">
            {state.purchaseOrders.map((po) => (
              <div key={po.id} className="p-4 space-y-3 hover:bg-[#FAF9F6]/60">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 text-sm font-semibold text-[#141414]">
                      <span className="font-mono">{po.poNumber}</span>
                      <span className="text-[#D4CFC5]" aria-hidden="true">
                        ·
                      </span>
                      <span>{po.supplierName}</span>
                      <span className="text-xs font-normal text-[#6B6861]">({po.country})</span>
                    </div>
                    <div className="text-xs text-[#6B6861] font-mono mt-0.5 tabular-nums">
                      INV {po.invoiceNumber} · AWB {po.awbTrackingNo} · 환율 {po.currency}{' '}
                      {po.fxRate.toLocaleString()} · {formatDateTime(po.orderedAt)}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                      po.status === 'RECEIVED'
                        ? 'bg-[#ECFDF5] text-[#065F46]'
                        : po.status === 'CUSTOMS_CLEARING'
                          ? 'bg-[#FEF3C7] text-[#92400E]'
                          : 'bg-[#FAF9F6] border border-[#E8E6E1] text-[#141414]'
                    }`}
                  >
                    {PO_STATUS_LABELS[po.status]}
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[#E8E6E1] text-[#6B6861] whitespace-nowrap">
                        <th className="py-2 pr-3 font-medium">SKU</th>
                        <th className="py-2 pr-3 font-medium">상품명</th>
                        <th className="py-2 px-2 text-right font-medium">발주/입고</th>
                        <th className="py-2 px-2 text-right font-medium">인보이스 단가</th>
                        <th className="py-2 pl-2 text-right font-medium">실제 매입원가</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8E6E1]">
                      {po.items.map((item) => (
                        <tr key={`${po.id}-${item.skuId}`}>
                          <td className="py-2.5 pr-3 font-mono text-[#8C7355] whitespace-nowrap">
                            {item.skuCode}
                          </td>
                          <td className="py-2.5 pr-3 text-[#141414]">{item.productName}</td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                            {item.orderedQty} / {item.receivedQty}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap text-[#6B6861]">
                            {po.currency} {item.unitWholesalePrice.toLocaleString()}
                          </td>
                          <td className="py-2.5 pl-2 text-right font-mono font-semibold tabular-nums whitespace-nowrap text-[#141414]">
                            {formatKrw(item.unitLandedCostKrw)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
