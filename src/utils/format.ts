import type {
  DepartmentRole,
  LedgerEventType,
  OrderStatus,
  PoStatus,
  RmaInspectionGrade,
  SalesChannelCode,
  UnitLifecycleState,
} from '../shared/types';

export function formatKrw(amount: number): string {
  return `₩${Math.round(amount).toLocaleString('ko-KR')}`;
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${mm}-${dd} ${hh}:${min}`;
}

export const ROLE_LABELS: Record<DepartmentRole, string> = {
  ADMIN_EXEC: '경영 총괄 (Admin)',
  MD_SOURCING: 'MD / 해외소싱팀',
  WAREHOUSE_LOGISTICS: '물류 / 검수창고팀',
  ONLINE_OPS: '온라인운영 / MD팀',
  CS_MANAGER: '통합 CS / RMA팀',
  FINANCE_SETTLEMENT: '재무 / 정산팀',
};

export const CHANNEL_LABELS: Record<SalesChannelCode, string> = {
  D2C: '자사몰 D2C',
  KREAM: 'KREAM',
  MUSTIT: '머스트잇',
  TRENBE: '트렌비',
  BALAAN: '발란',
};

export const PO_STATUS_LABELS: Record<PoStatus, string> = {
  ORDERED: '발주 완료',
  IN_TRANSIT: '국제 운송중',
  CUSTOMS_CLEARING: '세관 통관중',
  RECEIVED: '입고 완료',
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  RESERVED: '재고선점 · 출고대기',
  PICKING: '피킹 · 검수중',
  SHIPPED: '발송완료',
  DELIVERED: '배송완료',
  CANCELLED: '주문취소',
  RMA_REQUESTED: '반품/교환 접수',
  RETURNED: '반품처리 완료',
};

export const LEDGER_EVENT_LABELS: Record<LedgerEventType, string> = {
  INBOUND_CONFIRM: '입고 확정',
  ORDER_RESERVE: '주문 선점',
  ORDER_CANCEL_RELEASE: '취소 선점해제',
  SHIPMENT_DEDUCT: '출고 차감',
  RMA_RETURN_RECEIVE: '반품 회수입고',
  RMA_RESTOCK_AVAILABLE: 'RMA 정상복원',
  RMA_DEFECT_QUARANTINE: 'RMA 하자격리',
  CYCLE_COUNT_ADJUST: '재고 실사조정',
};

export const UNIT_STATE_LABELS: Record<UnitLifecycleState, string> = {
  IN_STOCK: '가용재고',
  RESERVED: '주문선점',
  SHIPPED: '출고완료',
  RETURN_INSPECTING: '반품검수중',
  RESALE_READY: '재판매가능',
  DEFECTIVE_B_GRADE: '하자/B급격리',
  REPAIR_OR_DISCARD: '수선/폐기',
};

export const RMA_GRADE_LABELS: Record<RmaInspectionGrade, string> = {
  PENDING: '검수 대기',
  RESALE_READY: '정상 재판매 (재고 복원)',
  DEFECTIVE_B_GRADE: '하자 · B급 (복원 제외)',
  REPAIR_OR_DISCARD: '수선 · 폐기 (복원 제외)',
};
