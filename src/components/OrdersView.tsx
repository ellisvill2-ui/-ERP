import React, { useState } from 'react';
import { Barcode, CheckCircle2, Eye, PackageCheck, RotateCcw, Truck, X } from 'lucide-react';
import type { OmsStateSnapshot, OrderStatus, UnifiedOrder } from '../shared/types';
import {
  CHANNEL_LABELS,
  formatDateTime,
  formatKrw,
  ORDER_STATUS_LABELS,
} from '../utils/format';
import { SlideOverDrawer } from './SlideOverDrawer';

interface OrdersViewProps {
  state: OmsStateSnapshot;
  onShipOrder: (
    orderId: string,
    payload: { serialCode: string; courierName: string; trackingNumber: string }
  ) => Promise<void>;
  onCreateRma: (payload: {
    orderId: string;
    requestType: 'RETURN' | 'EXCHANGE';
    reason: string;
  }) => Promise<void>;
}

export const OrdersView: React.FC<OrdersViewProps> = ({
  state,
  onShipOrder,
  onCreateRma,
}) => {
  const [statusFilter, setStatusFilter] = useState<'ALL' | OrderStatus>('ALL');
  const [drawerOrderId, setDrawerOrderId] = useState<string | null>(null);
  const [shippingOrder, setShippingOrder] = useState<UnifiedOrder | null>(null);
  const [serialCode, setSerialCode] = useState('');
  const [courierName, setCourierName] = useState('CJ대한통운(안심특송)');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [rmaModalOrder, setRmaModalOrder] = useState<UnifiedOrder | null>(null);
  const [rmaReason, setRmaReason] = useState('단순 변심 (보안 실링태그 미제거)');

  const filteredOrders =
    statusFilter === 'ALL'
      ? state.orders
      : state.orders.filter((o) => o.status === statusFilter);

  const drawerOrder = drawerOrderId
    ? state.orders.find((o) => o.id === drawerOrderId)
    : undefined;
  const drawerUnit = drawerOrder?.assignedUnitSerial
    ? state.units.find((u) => u.serialCode === drawerOrder.assignedUnitSerial)
    : undefined;

  const openShipModal = (order: UnifiedOrder) => {
    const candidateUnit = state.units.find(
      (u) => u.skuId === order.skuId && (u.state === 'RESERVED' || u.state === 'IN_STOCK')
    );
    setShippingOrder(order);
    setSerialCode(order.assignedUnitSerial ?? candidateUnit?.serialCode ?? '');
    setTrackingNumber(`6849${Math.floor(10000000 + Math.random() * 89999999)}`);
  };

  const handleConfirmShip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shippingOrder) return;
    setSubmitting(true);
    try {
      await onShipOrder(shippingOrder.id, {
        serialCode,
        courierName,
        trackingNumber,
      });
      setShippingOrder(null);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmRma = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rmaModalOrder) return;
    setSubmitting(true);
    try {
      await onCreateRma({
        orderId: rmaModalOrder.id,
        requestType: 'RETURN',
        reason: rmaReason,
      });
      setRmaModalOrder(null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#141414] tracking-tight">
            실시간 통합 주문 · 개체 바코드 출고 검수 · 송장 발행
          </h2>
          <p className="text-sm text-[#6B6861] mt-0.5">
            자사몰(D2C) 결제 및 외부 플랫폼 수집 주문을 단일 파이프라인으로 처리하며, 주문 클릭 시 우측 상세 패널에서 검수 사진과 송장 정보를 확인할 수 있습니다.
          </p>
        </div>

        <div className="flex flex-wrap gap-1 bg-[#EFECE5] p-1 rounded text-xs">
          {(
            [
              { id: 'ALL', label: '전체' },
              { id: 'RESERVED', label: '출고대기' },
              { id: 'PICKING', label: '검수중' },
              { id: 'SHIPPED', label: '발송완료' },
              { id: 'RMA_REQUESTED', label: '반품접수' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded font-medium transition-colors whitespace-nowrap ${
                statusFilter === tab.id
                  ? 'bg-white text-[#141414]'
                  : 'text-[#6B6861] hover:text-[#141414]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <section className="bg-white border border-[#E8E6E1] rounded overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E8E6E1] bg-[#FAF9F6] text-[#6B6861] font-medium whitespace-nowrap">
                <th className="py-3 px-4">주문번호 / 채널</th>
                <th className="py-3 px-4">주문자 / 배송지</th>
                <th className="py-3 px-4">상품 / 브랜드 / 시리얼</th>
                <th className="py-3 px-4 text-right">결제액 / 순이익</th>
                <th className="py-3 px-4">상태</th>
                <th className="py-3 px-4">택배 / 송장번호</th>
                <th className="py-3 px-4 text-right">출고 / 상세</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E6E1]">
              {filteredOrders.map((order) => {
                const sku = state.skus.find((s) => s.id === order.skuId);
                const prod = sku
                  ? state.products.find((p) => p.id === sku.productId)
                  : undefined;
                return (
                  <tr key={order.id} className="hover:bg-[#FAF9F6]/80">
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setDrawerOrderId(order.id)}
                        className="text-left group"
                      >
                        <div className="font-mono font-semibold text-[#141414] group-hover:underline">
                          {order.orderNumber}
                        </div>
                        <div className="text-[11px] text-[#6B6861]">
                          {CHANNEL_LABELS[order.channelCode]} · {formatDateTime(order.createdAt)}
                        </div>
                      </button>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-[#141414]">
                        {order.customerName}{' '}
                        <span className="font-mono text-[11px] text-[#8C7355]">
                          ({order.memberTier})
                        </span>
                      </div>
                      <div className="text-[11px] text-[#6B6861] max-w-[200px] truncate">
                        {order.shippingAddress}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <img
                          src={order.productImageUrl}
                          alt={order.productName}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded object-cover border border-[#E8E6E1] shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-[10px] tracking-wider uppercase font-semibold text-[#8C7355]">
                            {prod?.brand ?? 'LUXURY'} ·{' '}
                            <span className="font-mono text-[#6B6861]">{order.skuCode}</span>
                          </div>
                          <div className="font-medium text-[#141414] max-w-[220px] truncate">
                            {prod?.nameKo ?? order.productName}
                          </div>
                          <div className="font-mono text-[11px] text-[#8A867D]">
                            시리얼 {order.assignedUnitSerial ?? '미배정'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      <div className="font-semibold text-[#141414]">
                        {formatKrw(order.unitPriceKrw * order.qty)}
                      </div>
                      <div className="text-[11px] text-[#065F46]">
                        순익 +{formatKrw(order.netMarginKrw)}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap font-medium">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium ${
                          order.status === 'SHIPPED' || order.status === 'DELIVERED'
                            ? 'bg-[#ECFDF5] text-[#065F46]'
                            : order.status === 'RMA_REQUESTED' || order.status === 'RETURNED'
                              ? 'bg-[#FEF2F2] text-[#991B1B]'
                              : 'bg-[#FEF3C7] text-[#92400E]'
                        }`}
                      >
                        {ORDER_STATUS_LABELS[order.status]}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[11px] text-[#6B6861] whitespace-nowrap">
                      {order.trackingNumber ? (
                        <div>
                          <div className="text-[#141414] font-medium">{order.courierName}</div>
                          <div>{order.trackingNumber}</div>
                        </div>
                      ) : (
                        <span className="text-[#8A867D]">미발급</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={`${order.orderNumber} 상세 보기`}
                          onClick={() => setDrawerOrderId(order.id)}
                          className="p-1.5 border border-[#E8E6E1] rounded hover:border-[#141414] text-[#6B6861] hover:text-[#141414]"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {(order.status === 'RESERVED' || order.status === 'PICKING') && (
                          <button
                            type="button"
                            onClick={() => openShipModal(order)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#141414] text-white rounded hover:bg-[#8C7355] font-medium transition-colors"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            <span>출고검수 · 송장</span>
                          </button>
                        )}
                        {(order.status === 'SHIPPED' || order.status === 'DELIVERED') && (
                          <button
                            type="button"
                            onClick={() => setRmaModalOrder(order)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#E8E6E1] rounded hover:bg-[#FAF9F6] text-[#141414]"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>반품접수</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Right Slide-Over Drawer for Order Detail & QC Photos */}
      <SlideOverDrawer
        open={Boolean(drawerOrder)}
        onClose={() => setDrawerOrderId(null)}
        eyebrow={
          drawerOrder
            ? `${CHANNEL_LABELS[drawerOrder.channelCode]} · ${drawerOrder.orderNumber}`
            : undefined
        }
        title={drawerOrder?.productName ?? ''}
        subtitle={
          drawerOrder
            ? `${drawerOrder.customerName} (${drawerOrder.memberTier}) · ${formatDateTime(drawerOrder.createdAt)}`
            : undefined
        }
        footer={
          drawerOrder && (drawerOrder.status === 'RESERVED' || drawerOrder.status === 'PICKING') ? (
            <button
              type="button"
              onClick={() => {
                setDrawerOrderId(null);
                openShipModal(drawerOrder);
              }}
              className="px-4 py-2 text-xs font-medium bg-[#141414] text-white rounded hover:bg-[#8C7355]"
            >
              출고 검수 및 송장 발행
            </button>
          ) : undefined
        }
      >
        {drawerOrder && (
          <>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded border border-[#E8E6E1] bg-[#FAF9F6] space-y-1">
                <div className="text-[#6B6861]">결제 금액</div>
                <div className="text-base font-mono font-semibold text-[#141414] tabular-nums">
                  {formatKrw(drawerOrder.unitPriceKrw * drawerOrder.qty)}
                </div>
              </div>
              <div className="p-3.5 rounded border border-[#E8E6E1] bg-[#ECFDF5]/60 space-y-1">
                <div className="text-[#065F46]">실질 순이익</div>
                <div className="text-base font-mono font-semibold text-[#065F46] tabular-nums">
                  +{formatKrw(drawerOrder.netMarginKrw)}
                </div>
              </div>
            </div>

            <div className="border border-[#E8E6E1] rounded p-4 space-y-2 text-xs">
              <div className="font-semibold text-[#141414]">주문자 및 배송 정보</div>
              <div className="flex justify-between text-[#6B6861]">
                <span>주문자</span>
                <span className="text-[#141414] font-medium">
                  {drawerOrder.customerName} ({drawerOrder.customerPhone})
                </span>
              </div>
              <div className="flex justify-between text-[#6B6861] gap-4">
                <span className="shrink-0">배송지</span>
                <span className="text-[#141414] text-right">{drawerOrder.shippingAddress}</span>
              </div>
              <div className="flex justify-between text-[#6B6861]">
                <span>송장 정보</span>
                <span className="font-mono text-[#141414]">
                  {drawerOrder.trackingNumber
                    ? `${drawerOrder.courierName} ${drawerOrder.trackingNumber}`
                    : '미발급 (출고 대기)'}
                </span>
              </div>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="font-semibold text-[#141414]">
                배정 개체 시리얼 및 출고 전 검수 사진 ({drawerOrder.assignedUnitSerial ?? '미배정'})
              </div>
              <div className="grid grid-cols-2 gap-3">
                {drawerOrder.qcPhotoUrls.map((url, idx) => (
                  <img
                    key={`${url}-${idx}`}
                    src={url}
                    alt={`검수 사진 ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-36 object-cover rounded border border-[#E8E6E1]"
                  />
                ))}
              </div>
              {drawerUnit && (
                <div className="p-3 rounded border border-[#E8E6E1] bg-[#FAF9F6] text-[#6B6861] space-y-1">
                  <div>
                    구성품:{' '}
                    <span className="text-[#141414] font-medium">
                      {[
                        drawerUnit.hasDustbag && '더스트백',
                        drawerUnit.hasOriginalBox && '오리지널 박스',
                        drawerUnit.hasGuaranteeCard && '개런티카드',
                        drawerUnit.hasExtraTag && '여분택',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </div>
                  <div>창고 로케이션: {drawerUnit.locationBin}</div>
                  <div>검수 메모: {drawerUnit.qcNotes}</div>
                </div>
              )}
            </div>
          </>
        )}
      </SlideOverDrawer>

      {/* Serialized Picking & Waybill Issuance Modal */}
      {shippingOrder && (
        <div className="fixed inset-0 z-50 bg-[#141414]/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmShip}
            className="bg-white border border-[#E8E6E1] rounded max-w-lg w-full overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[#E8E6E1] bg-[#FAF9F6] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <PackageCheck className="w-4 h-4 text-[#8C7355]" />
                <h3 className="text-sm font-semibold text-[#141414]">
                  바코드 · 개체 시리얼 출고 검수 및 송장 발행
                </h3>
              </div>
              <button
                type="button"
                aria-label="닫기"
                onClick={() => setShippingOrder(null)}
                className="p-1 text-[#6B6861] hover:text-[#141414]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="flex items-center gap-3 p-3 bg-[#FAF9F6] border border-[#E8E6E1] rounded">
                <img
                  src={shippingOrder.qcPhotoUrls[0] ?? shippingOrder.productImageUrl}
                  alt="출고 전 검수 사진"
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 rounded object-cover border border-[#E8E6E1] shrink-0"
                />
                <div className="space-y-0.5 min-w-0">
                  <div className="font-mono font-semibold text-[#141414]">
                    {shippingOrder.orderNumber} ({CHANNEL_LABELS[shippingOrder.channelCode]})
                  </div>
                  <div className="text-[#6B6861] truncate">{shippingOrder.productName}</div>
                  <div className="text-[#065F46] inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>출고 전 QC 실물 사진 & 구성품 확인됨</span>
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="ship-serial" className="block font-medium text-[#141414] mb-1">
                  출고 개체 시리얼 스캔 / 입력
                </label>
                <div className="relative">
                  <Barcode className="w-4 h-4 text-[#8A867D] absolute left-2.5 top-2" />
                  <input
                    id="ship-serial"
                    value={serialCode}
                    onChange={(e) => setSerialCode(e.target.value)}
                    required
                    className="w-full border border-[#E8E6E1] rounded pl-8 pr-3 py-2 font-mono focus:outline-none focus:border-[#A68A64]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ship-courier" className="block font-medium text-[#141414] mb-1">
                    택배사
                  </label>
                  <select
                    id="ship-courier"
                    value={courierName}
                    onChange={(e) => setCourierName(e.target.value)}
                    className="w-full border border-[#E8E6E1] rounded px-2.5 py-2 bg-white"
                  >
                    <option value="CJ대한통운(안심특송)">CJ대한통운(안심특송)</option>
                    <option value="우체국택배">우체국택배</option>
                    <option value="발렉스(프리미엄)">발렉스(프리미엄)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="ship-tracking" className="block font-medium text-[#141414] mb-1">
                    운송장 번호
                  </label>
                  <input
                    id="ship-tracking"
                    value={trackingNumber}
                    onChange={(e) => setTrackingNumber(e.target.value)}
                    required
                    className="w-full border border-[#E8E6E1] rounded px-2.5 py-2 font-mono focus:outline-none focus:border-[#A68A64]"
                  />
                </div>
              </div>

              <div className="text-[11px] text-[#6B6861]">
                확정 시 불변 원장에서 물리재고·예약재고가 차감되고 고객에게 카카오 알림톡 송장 안내가 자동 발송됩니다.
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[#E8E6E1] bg-[#FAF9F6] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShippingOrder(null)}
                className="px-3.5 py-1.5 text-xs border border-[#E8E6E1] rounded bg-white text-[#6B6861]"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-1.5 text-xs font-medium bg-[#141414] text-white rounded hover:bg-[#8C7355] disabled:opacity-50"
              >
                {submitting ? '처리 중...' : '출고 완료 & 송장 전 채널 전송'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* RMA Return Intake Modal */}
      {rmaModalOrder && (
        <div className="fixed inset-0 z-50 bg-[#141414]/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmRma}
            className="bg-white border border-[#E8E6E1] rounded max-w-md w-full p-5 space-y-4 text-xs"
          >
            <h3 className="text-sm font-semibold text-[#141414]">
              반품(RMA) 회수 입고 접수 — {rmaModalOrder.orderNumber}
            </h3>
            <div>
              <label htmlFor="rma-reason" className="block font-medium text-[#141414] mb-1">
                반품 사유
              </label>
              <input
                id="rma-reason"
                value={rmaReason}
                onChange={(e) => setRmaReason(e.target.value)}
                required
                className="w-full border border-[#E8E6E1] rounded px-3 py-2 focus:outline-none focus:border-[#A68A64]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRmaModalOrder(null)}
                className="px-3 py-1.5 border border-[#E8E6E1] rounded text-[#6B6861]"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-1.5 bg-[#141414] text-white rounded font-medium hover:bg-[#8C7355]"
              >
                반품 회수 등록
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
