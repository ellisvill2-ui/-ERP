import React, { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  MessageSquare,
  RotateCcw,
  Send,
  ShieldAlert,
} from 'lucide-react';
import type { OmsStateSnapshot, RmaInspectionGrade } from '../shared/types';
import {
  CHANNEL_LABELS,
  formatDateTime,
  formatKrw,
  ORDER_STATUS_LABELS,
  RMA_GRADE_LABELS,
} from '../utils/format';
import { SlideOverDrawer } from './SlideOverDrawer';

interface CsRmaViewProps {
  state: OmsStateSnapshot;
  onReplyTicket: (
    ticketId: string,
    payload: { text: string; resolve: boolean }
  ) => Promise<void>;
  onInspectRma: (
    rmaId: string,
    payload: { grade: Exclude<RmaInspectionGrade, 'PENDING'>; inspectorNote: string }
  ) => Promise<void>;
}

export const CsRmaView: React.FC<CsRmaViewProps> = ({
  state,
  onReplyTicket,
  onInspectRma,
}) => {
  const [selectedTicketId, setSelectedTicketId] = useState(
    state.csTickets[0]?.id ?? ''
  );
  const [replyText, setReplyText] = useState('');
  const [resolveOnSend, setResolveOnSend] = useState(true);
  const [showQcDrawer, setShowQcDrawer] = useState(false);

  const [rmaNotes, setRmaNotes] = useState<Record<string, string>>({});
  const [inspectingId, setInspectingId] = useState<string | null>(null);

  const activeTicket =
    state.csTickets.find((t) => t.id === selectedTicketId) ?? state.csTickets[0];
  const linkedOrder = activeTicket
    ? state.orders.find((o) => o.id === activeTicket.orderId)
    : undefined;
  const linkedUnit = linkedOrder?.assignedUnitSerial
    ? state.units.find((u) => u.serialCode === linkedOrder.assignedUnitSerial)
    : undefined;

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !replyText.trim()) return;
    await onReplyTicket(activeTicket.id, {
      text: replyText.trim(),
      resolve: resolveOnSend,
    });
    setReplyText('');
  };

  const handleRmaDecision = async (
    rmaId: string,
    grade: Exclude<RmaInspectionGrade, 'PENDING'>
  ) => {
    setInspectingId(rmaId);
    try {
      const note =
        rmaNotes[rmaId]?.trim() ||
        (grade === 'RESALE_READY'
          ? '실링태그 미제거 · 구성품 완비 · 정상 재판매 판정'
          : grade === 'DEFECTIVE_B_GRADE'
            ? '사용 흔적/미세 스크래치 확인 -> B급 격리 처리'
            : '수선 또는 폐기 판정 -> 가용재고 복원 제외');
      await onInspectRma(rmaId, { grade, inspectorNote: note });
    } finally {
      setInspectingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-[#141414] tracking-tight">
          명품 특화 통합 CS 인박스 · 반품 검수(RMA) · 카카오 알림톡
        </h2>
        <p className="text-sm text-[#6B6861] mt-0.5">
          외부 플랫폼과 자사몰 고객 문의를 한 화면에서 처리하고 우측 슬라이드 패널로 출고 전 검수 사진을 즉시 조회하며, 반품 정상 판정 시에만 가용 재고를 자동 복원합니다.
        </p>
      </div>

      {/* Unified CS Inbox + Linked Order & QC Photo Viewer */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Ticket List */}
        <section className="xl:col-span-4 bg-white border border-[#E8E6E1] rounded overflow-hidden flex flex-col">
          <div className="px-4 py-3.5 border-b border-[#E8E6E1] bg-[#FAF9F6] flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#141414]">
              통합 CS 인박스 ({state.csTickets.length})
            </h3>
          </div>
          <div className="divide-y divide-[#E8E6E1]">
            {state.csTickets.map((ticket) => {
              const isSelected = activeTicket?.id === ticket.id;
              return (
                <button
                  key={ticket.id}
                  type="button"
                  onClick={() => {
                    setSelectedTicketId(ticket.id);
                    setShowQcDrawer(false);
                  }}
                  className={`w-full text-left p-4 transition-colors ${
                    isSelected ? 'bg-[#141414] text-[#FAF9F6]' : 'hover:bg-[#FAF9F6]'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] font-mono">
                    <span className={isSelected ? 'text-[#A68A64]' : 'text-[#8C7355]'}>
                      {CHANNEL_LABELS[ticket.channelCode]} · {ticket.ticketNumber}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded font-sans font-medium ${
                        ticket.status === 'RESOLVED'
                          ? 'bg-[#ECFDF5] text-[#065F46]'
                          : 'bg-[#FEF3C7] text-[#92400E]'
                      }`}
                    >
                      {ticket.status === 'RESOLVED'
                        ? '처리완료'
                        : ticket.status === 'IN_PROGRESS'
                          ? '응대중'
                          : '미답변'}
                    </span>
                  </div>
                  <div className="font-semibold text-xs mt-1.5 line-clamp-1">
                    {ticket.subject}
                  </div>
                  <div
                    className={`text-[11px] mt-1 ${
                      isSelected ? 'text-[#B5B0A6]' : 'text-[#6B6861]'
                    }`}
                  >
                    {ticket.customerName} 고객님 · 주문 {ticket.orderNumber}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Conversation Thread + One-Click Order & Pre-Shipment QC Photo Drawer Trigger */}
        <section className="xl:col-span-8 bg-white border border-[#E8E6E1] rounded overflow-hidden flex flex-col">
          {activeTicket && (
            <>
              <div className="px-5 py-4 border-b border-[#E8E6E1] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-mono text-[#8C7355]">
                    {CHANNEL_LABELS[activeTicket.channelCode]} · {activeTicket.orderNumber}
                  </div>
                  <h3 className="text-sm font-semibold text-[#141414] mt-0.5">
                    {activeTicket.subject}
                  </h3>
                </div>
                {linkedOrder && (
                  <button
                    type="button"
                    onClick={() => setShowQcDrawer(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-[#FAF9F6] border border-[#E8E6E1] hover:border-[#A68A64] text-[#141414] rounded whitespace-nowrap transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#8C7355]" />
                    <span>주문 · 출고 전 검수 사진 원클릭 조회</span>
                  </button>
                )}
              </div>

              {/* Linked Order Quick Strip */}
              {linkedOrder && (
                <div className="px-5 py-3 bg-[#FAF9F6] border-b border-[#E8E6E1] text-xs flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <img
                      src={linkedOrder.qcPhotoUrls[0] ?? linkedOrder.productImageUrl}
                      alt={linkedOrder.productName}
                      referrerPolicy="no-referrer"
                      className="w-8 h-8 rounded object-cover border border-[#E8E6E1] shrink-0"
                    />
                    <span className="font-semibold text-[#141414]">
                      {linkedOrder.productName}
                    </span>
                    <span className="font-mono text-[#6B6861]">
                      시리얼 {linkedOrder.assignedUnitSerial ?? '미배정'}
                    </span>
                  </div>
                  <div className="font-mono text-[#6B6861]">
                    {ORDER_STATUS_LABELS[linkedOrder.status]}
                    {linkedOrder.trackingNumber
                      ? ` · ${linkedOrder.courierName} ${linkedOrder.trackingNumber}`
                      : ''}
                  </div>
                </div>
              )}

              {/* Messages */}
              <div className="p-5 space-y-3 flex-1 overflow-y-auto max-h-[280px]">
                {activeTicket.messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`p-3.5 rounded text-xs max-w-[85%] ${
                      msg.sender === 'AGENT'
                        ? 'ml-auto bg-[#141414] text-[#FAF9F6]'
                        : 'bg-[#FAF9F6] border border-[#E8E6E1] text-[#141414]'
                    }`}
                  >
                    <div
                      className={`text-[11px] mb-1 flex justify-between gap-4 ${
                        msg.sender === 'AGENT' ? 'text-[#A68A64]' : 'text-[#6B6861]'
                      }`}
                    >
                      <span className="font-medium">{msg.authorName}</span>
                      <span className="font-mono tabular-nums">
                        {formatDateTime(msg.timestamp)}
                      </span>
                    </div>
                    <p className="leading-relaxed">{msg.text}</p>
                  </div>
                ))}
              </div>

              {/* Reply Input */}
              <form
                onSubmit={handleSendReply}
                className="p-4 border-t border-[#E8E6E1] bg-[#FAF9F6] space-y-2.5"
              >
                <div className="flex gap-2">
                  <input
                    aria-label="CS 답변 내용"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="검수 사진 확인 결과 또는 채널 통합 답변을 입력하세요..."
                    className="flex-1 text-xs bg-white border border-[#E8E6E1] rounded px-3 py-2 focus:outline-none focus:border-[#A68A64]"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#141414] text-white rounded hover:bg-[#8C7355] whitespace-nowrap transition-colors"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>채널 답변 전송</span>
                  </button>
                </div>
                <label className="inline-flex items-center gap-1.5 text-xs text-[#6B6861] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={resolveOnSend}
                    onChange={(e) => setResolveOnSend(e.target.checked)}
                    className="rounded border-[#D4CFC5]"
                  />
                  <span>전송 시 상담 완료(RESOLVED)로 상태 변경</span>
                </label>
              </form>
            </>
          )}
        </section>
      </div>

      {/* Right Slide-Over Drawer for Pre-Shipment QC Photos & Order Lookup */}
      <SlideOverDrawer
        open={showQcDrawer && Boolean(linkedOrder)}
        onClose={() => setShowQcDrawer(false)}
        eyebrow={
          linkedOrder
            ? `${CHANNEL_LABELS[linkedOrder.channelCode]} · ${linkedOrder.orderNumber}`
            : undefined
        }
        title="출고 전 QC 실물 사진 및 구성품 검수 기록"
        subtitle={linkedOrder?.productName}
      >
        {linkedOrder && (
          <>
            <div className="grid grid-cols-2 gap-3">
              {linkedOrder.qcPhotoUrls.map((url, idx) => (
                <div key={`${url}-${idx}`} className="border border-[#E8E6E1] rounded overflow-hidden">
                  <img
                    src={url}
                    alt={`출고 전 검수 사진 ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-44 object-cover bg-[#FAF9F6]"
                  />
                  <div className="px-3 py-1.5 text-[11px] font-mono text-[#6B6861] bg-[#FAF9F6] border-t border-[#E8E6E1]">
                    QC PHOTO #{idx + 1}
                  </div>
                </div>
              ))}
            </div>

            <div className="border border-[#E8E6E1] rounded p-4 space-y-2 text-xs bg-[#FAF9F6]">
              <div className="font-semibold text-[#141414]">창고 검수 기록 & 구성품 체크</div>
              <div className="flex justify-between">
                <span className="text-[#6B6861]">배정 개체 시리얼</span>
                <span className="font-mono font-semibold text-[#141414]">
                  {linkedOrder.assignedUnitSerial ?? '미배정'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6B6861]">포함 구성품</span>
                <span className="font-medium text-[#141414]">
                  {linkedUnit
                    ? [
                        linkedUnit.hasDustbag && '더스트백',
                        linkedUnit.hasOriginalBox && '오리지널 박스',
                        linkedUnit.hasGuaranteeCard && '개런티카드',
                        linkedUnit.hasExtraTag && '여분택',
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    : '더스트백 · 오리지널 박스 · 개런티카드'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6B6861]">창고 로케이션</span>
                <span className="font-mono text-[#141414]">{linkedUnit?.locationBin ?? '-'}</span>
              </div>
              <div className="pt-2 border-t border-[#E8E6E1] text-[#6B6861]">
                검수 소견: <span className="text-[#141414]">{linkedUnit?.qcNotes ?? '특이사항 없음'}</span>
              </div>
            </div>
          </>
        )}
      </SlideOverDrawer>

      {/* RMA Inspection & Auto-Restock Workflow */}
      <section className="bg-white border border-[#E8E6E1] rounded overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E8E6E1] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <RotateCcw className="w-4 h-4 text-[#8C7355]" />
            <h3 className="text-sm font-semibold text-[#141414]">
              반품/교환(RMA) 물류센터 상태 검수 — 정상 판정 시 가용 재고 자동 복원
            </h3>
          </div>
          <span className="text-xs text-[#6B6861]">
            하자·B급 및 수선·폐기 판정은 가용 재고에 합산되지 않습니다.
          </span>
        </div>

        <div className="divide-y divide-[#E8E6E1]">
          {state.rmaRequests.map((rma) => (
            <div
              key={rma.id}
              className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-semibold text-sm text-[#141414]">
                    {rma.rmaNumber}
                  </span>
                  <span className="text-[#D4CFC5]" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono text-[#6B6861]">주문 {rma.orderNumber}</span>
                  <span className="text-[#D4CFC5]" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono text-[#6B6861]">
                    개체 {rma.unitSerialCode ?? '-'}
                  </span>
                </div>
                <div className="font-medium text-[#141414]">
                  {rma.productName} ({rma.skuCode})
                </div>
                <div className="text-[#6B6861]">
                  반품 사유: {rma.reason} · 환불 예정액{' '}
                  <span className="font-mono font-semibold tabular-nums text-[#141414]">
                    {formatKrw(rma.refundAmountKrw)}
                  </span>
                </div>
                {rma.inspectorNote && (
                  <div className="text-[#141414] font-medium">
                    검수 소견: {rma.inspectorNote}
                  </div>
                )}
              </div>

              {rma.inspectionGrade === 'PENDING' ? (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                  <input
                    aria-label={`${rma.rmaNumber} 검수 메모`}
                    placeholder="검수 결과 메모 (예: 실링태그 온전)"
                    value={rmaNotes[rma.id] ?? ''}
                    onChange={(e) =>
                      setRmaNotes((prev) => ({ ...prev, [rma.id]: e.target.value }))
                    }
                    className="border border-[#E8E6E1] rounded px-3 py-2 w-full sm:w-56 focus:outline-none focus:border-[#A68A64]"
                  />
                  <button
                    type="button"
                    disabled={inspectingId === rma.id}
                    onClick={() => handleRmaDecision(rma.id, 'RESALE_READY')}
                    className="inline-flex items-center justify-center gap-1 px-3 py-2 bg-[#065F46] text-white font-medium rounded hover:bg-[#047857] whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>정상 재판매 (재고복원)</span>
                  </button>
                  <button
                    type="button"
                    disabled={inspectingId === rma.id}
                    onClick={() => handleRmaDecision(rma.id, 'DEFECTIVE_B_GRADE')}
                    className="inline-flex items-center justify-center gap-1 px-3 py-2 bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A] font-medium rounded hover:opacity-90 whitespace-nowrap"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>하자·B급 (격리)</span>
                  </button>
                  <button
                    type="button"
                    disabled={inspectingId === rma.id}
                    onClick={() => handleRmaDecision(rma.id, 'REPAIR_OR_DISCARD')}
                    className="px-3 py-2 bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] font-medium rounded hover:opacity-90 whitespace-nowrap"
                  >
                    수선·폐기
                  </button>
                </div>
              ) : (
                <div className="text-right shrink-0 space-y-0.5">
                  <span
                    className={`inline-block px-2 py-0.5 rounded font-semibold ${
                      rma.restockedToLedger
                        ? 'bg-[#ECFDF5] text-[#065F46]'
                        : 'bg-[#FEF2F2] text-[#991B1B]'
                    }`}
                  >
                    {RMA_GRADE_LABELS[rma.inspectionGrade]}
                  </span>
                  <div className="font-mono text-[11px] text-[#6B6861]">
                    판정 완료 {formatDateTime(rma.inspectedAt)}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Kakao Alimtalk Dispatch Log */}
      <section className="bg-white border border-[#E8E6E1] rounded overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E8E6E1] flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-[#8C7355]" />
          <h3 className="text-sm font-semibold text-[#141414]">
            카카오 알림톡 자동 발송 이력 ({state.alimtalkLogs.length}건)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E8E6E1] bg-[#FAF9F6] text-[#6B6861] font-medium whitespace-nowrap">
                <th className="py-2.5 px-4">발송일시</th>
                <th className="py-2.5 px-4">템플릿 코드</th>
                <th className="py-2.5 px-4">주문번호</th>
                <th className="py-2.5 px-4">수신번호</th>
                <th className="py-2.5 px-4">발송 메시지</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E6E1]">
              {state.alimtalkLogs.slice(0, 8).map((log) => (
                <tr key={log.id} className="hover:bg-[#FAF9F6]/60">
                  <td className="py-2.5 px-4 font-mono text-[#6B6861] tabular-nums whitespace-nowrap">
                    {formatDateTime(log.sentAt)}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[#8C7355] whitespace-nowrap">
                    {log.templateCode}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[#141414] whitespace-nowrap">
                    {log.orderNumber}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[#6B6861] whitespace-nowrap">
                    {log.recipientPhone}
                  </td>
                  <td className="py-2.5 px-4 text-[#141414]">{log.messagePreview}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
