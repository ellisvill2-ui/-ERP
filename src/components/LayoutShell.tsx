import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Boxes,
  FileSpreadsheet,
  Globe,
  Headphones,
  LayoutDashboard,
  Layers,
  Menu,
  PackageCheck,
  PlaneLanding,
  RotateCcw,
  Search,
  ShoppingBag,
  TrendingUp,
  X,
} from 'lucide-react';
import type { DepartmentRole, OmsStateSnapshot } from '../shared/types';
import { formatKrw, ORDER_STATUS_LABELS, ROLE_LABELS } from '../utils/format';

export type NavTabId =
  | 'dashboard'
  | 'sourcing'
  | 'receiving'
  | 'ledger'
  | 'builder'
  | 'channels'
  | 'orders'
  | 'cs-rma'
  | 'storefront';

export type QuickInspectTarget =
  | { type: 'SKU'; skuId: string }
  | { type: 'ORDER'; orderId: string };

interface LayoutShellProps {
  state: OmsStateSnapshot;
  activeTab: NavTabId;
  onSelectTab: (tab: NavTabId) => void;
  activeRole: DepartmentRole;
  onChangeRole: (role: DepartmentRole) => void;
  mismatchCount: number;
  pendingRmaCount: number;
  pendingOrdersCount: number;
  onResetDemo: () => void;
  onQuickInspect: (target: QuickInspectTarget) => void;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{
  id: NavTabId;
  label: string;
  section: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: '통합 대시보드', section: '현황 & 정산', icon: LayoutDashboard },
  { id: 'sourcing', label: '소싱 · 통관 · 원가', section: '입고 & 원장', icon: PlaneLanding },
  { id: 'receiving', label: '엑셀 입고 · 개체등록', section: '입고 & 원장', icon: FileSpreadsheet },
  { id: 'ledger', label: '불변 재고 원장', section: '입고 & 원장', icon: Boxes },
  { id: 'builder', label: '이미지서버 · 상세빌더', section: '상품 & 채널', icon: Layers },
  { id: 'channels', label: '채널 가격 · 상품 동기화', section: '상품 & 채널', icon: Globe },
  { id: 'orders', label: '통합 주문 · 출고 검수', section: '주문 & CS', icon: PackageCheck },
  { id: 'cs-rma', label: '통합 CS · 반품(RMA)', section: '주문 & CS', icon: Headphones },
];

export const LayoutShell: React.FC<LayoutShellProps> = ({
  state,
  activeTab,
  onSelectTab,
  activeRole,
  onChangeRole,
  mismatchCount,
  pendingRmaCount,
  pendingOrdersCount,
  onResetDemo,
  onQuickInspect,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [fxOpen, setFxOpen] = useState(false);

  const currentItem =
    NAV_ITEMS.find((i) => i.id === activeTab) ??
    ({ label: '자사몰(D2C) 라이브 스토어', section: '자사몰' } as const);

  const totalAlerts = mismatchCount + pendingOrdersCount + pendingRmaCount;

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return { skus: [], orders: [] };

    const skus = state.skus
      .map((sku) => ({
        sku,
        prod: state.products.find((p) => p.id === sku.productId),
        bal: state.balances.find((b) => b.skuId === sku.id),
      }))
      .filter(({ sku, prod }) => {
        return (
          sku.skuCode.toLowerCase().includes(q) ||
          sku.barcode.toLowerCase().includes(q) ||
          (prod?.brand.toLowerCase().includes(q) ?? false) ||
          (prod?.nameKo.toLowerCase().includes(q) ?? false)
        );
      })
      .slice(0, 4);

    const orders = state.orders
      .filter(
        (o) =>
          o.orderNumber.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.skuCode.toLowerCase().includes(q) ||
          (o.assignedUnitSerial?.toLowerCase().includes(q) ?? false)
      )
      .slice(0, 4);

    return { skus, orders };
  }, [searchQuery, state.skus, state.products, state.balances, state.orders]);

  if (activeTab === 'storefront') {
    return (
      <div className="min-h-screen bg-[#FAF9F6] text-[#141414]">
        <div className="sticky top-0 z-40 border-b border-[#E8E6E1] bg-white/95 backdrop-blur px-4 sm:px-6 h-12 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-xs font-semibold tracking-wider text-[#8C7355] whitespace-nowrap shrink-0">
              ATELIER D2C PREVIEW
            </span>
            <span className="text-[#D4CFC5] hidden sm:inline" aria-hidden="true">
              ·
            </span>
            <span className="text-xs text-[#6B6861] truncate hidden sm:inline">
              결제 시 사내 불변 재고 원장에 실시간 선점 및 통합 주문이 생성됩니다
            </span>
          </div>
          <button
            type="button"
            onClick={() => onSelectTab('dashboard')}
            className="px-3.5 py-1.5 text-xs font-medium bg-[#141414] text-white rounded hover:bg-[#2A2825] transition-colors whitespace-nowrap shrink-0"
          >
            OMS 어드민으로 복귀
          </button>
        </div>
        {children}
      </div>
    );
  }

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#141414] text-[#F5F4F0] border-r border-[#262420]">
      <div className="h-14 px-5 flex items-center justify-between border-b border-[#262420]">
        <button
          type="button"
          onClick={() => {
            onSelectTab('dashboard');
            setMobileMenuOpen(false);
          }}
          className="text-left focus-visible:outline-none flex items-baseline gap-2"
        >
          <span className="font-serif text-xl font-semibold tracking-[0.14em] text-[#FAF9F6] whitespace-nowrap">
            ATELIER
          </span>
          <span className="text-[10px] font-mono tracking-widest text-[#A68A64]">
            OMS
          </span>
        </button>
        <button
          type="button"
          aria-label="사이드바 닫기"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-[#A39E93] hover:text-white"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav aria-label="사내 운영 메뉴" className="flex-1 overflow-y-auto px-3 py-5 space-y-5">
        {['현황 & 정산', '입고 & 원장', '상품 & 채널', '주문 & CS'].map((section) => (
          <div key={section}>
            <div className="px-2.5 mb-1.5 text-[11px] font-medium text-[#78746C] tracking-wide">
              {section}
            </div>
            <div className="space-y-0.5">
              {NAV_ITEMS.filter((item) => item.section === section).map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                let countLabel: string | null = null;
                if (item.id === 'dashboard' && mismatchCount > 0) {
                  countLabel = `불일치 ${mismatchCount}`;
                } else if (item.id === 'orders' && pendingOrdersCount > 0) {
                  countLabel = `${pendingOrdersCount}건`;
                } else if (item.id === 'cs-rma' && pendingRmaCount > 0) {
                  countLabel = `검수 ${pendingRmaCount}`;
                }

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-2 text-[13px] font-medium rounded transition-colors ${
                      isActive
                        ? 'bg-[#22201D] text-[#FAF9F6] border border-[#38342E]'
                        : 'text-[#B5B0A6] hover:bg-[#1C1B18] hover:text-[#FAF9F6] border border-transparent'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? 'text-[#A68A64]' : 'text-[#858077]'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {countLabel && (
                      <span
                        className={`text-[11px] font-mono tabular-nums shrink-0 ${
                          isActive
                            ? 'text-[#A68A64]'
                            : item.id === 'dashboard' && mismatchCount > 0
                              ? 'text-[#E5A95E]'
                              : 'text-[#858077]'
                        }`}
                      >
                        {countLabel}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}

        <div className="pt-3 border-t border-[#262420]">
          <button
            type="button"
            onClick={() => {
              onSelectTab('storefront');
              setMobileMenuOpen(false);
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 text-[13px] font-medium text-[#FAF9F6] bg-[#1E1C19] hover:bg-[#2A2722] border border-[#38342E] rounded transition-colors"
          >
            <ShoppingBag className="w-4 h-4 shrink-0 text-[#A68A64]" />
            <span className="truncate">자사몰(D2C) 미리보기</span>
          </button>
        </div>
      </nav>

      <div className="p-3 border-t border-[#262420] space-y-2.5">
        <div>
          <label
            htmlFor="role-selector"
            className="block text-[11px] font-medium text-[#858077] mb-1"
          >
            부서 권한 (RBAC)
          </label>
          <select
            id="role-selector"
            value={activeRole}
            onChange={(e) => onChangeRole(e.target.value as DepartmentRole)}
            className="w-full text-xs bg-[#1E1C19] border border-[#33302A] rounded px-2.5 py-1.5 text-[#F5F4F0] focus:outline-none focus:border-[#A68A64]"
          >
            {(Object.keys(ROLE_LABELS) as DepartmentRole[]).map((role) => (
              <option key={role} value={role}>
                {ROLE_LABELS[role]}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={onResetDemo}
          className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#B5B0A6] hover:text-white border border-[#2C2924] rounded hover:bg-[#1E1C19] transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>샘플 데이터 초기화</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#FAF9F6] text-[#141414]">
      {/* Fixed 240px Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#141414]/45"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-60 max-w-[80vw] h-full z-10">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-[#E8E6E1] px-4 sm:px-6 flex items-center justify-between gap-4">
          {/* Left: Mobile Trigger + Breadcrumb */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="메뉴 열기"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-[#6B6861] hover:text-[#141414] border border-[#E8E6E1] rounded"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-[#8A867D] hidden sm:inline whitespace-nowrap">
                {currentItem.section}
              </span>
              <span className="text-[#D4CFC5] hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-semibold text-[#141414] truncate">{currentItem.label}</h1>
            </div>
          </div>

          {/* Right: Live FX Ticker + Global Search + Notification Bell + D2C CTA */}
          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            {/* Live FX Ticker */}
            <div className="relative hidden xl:block">
              <button
                type="button"
                onClick={() => {
                  setFxOpen((p) => !p);
                  setNotifOpen(false);
                }}
                className="inline-flex items-center gap-2 px-3 py-1.5 text-[11px] font-mono tabular-nums text-[#6B6861] bg-[#FAF9F6] border border-[#E8E6E1] rounded hover:border-[#A68A64] transition-colors whitespace-nowrap"
              >
                <TrendingUp className="w-3.5 h-3.5 text-[#8C7355]" />
                <span>EUR/KRW 1,502</span>
                <span className="text-[#D4CFC5]" aria-hidden="true">
                  ·
                </span>
                <span>USD/KRW 1,384</span>
              </button>
              {fxOpen && (
                <div className="absolute right-0 mt-1.5 w-72 bg-white border border-[#E8E6E1] rounded p-3.5 z-50 text-xs space-y-2">
                  <div className="flex items-center justify-between border-b border-[#E8E6E1] pb-2">
                    <span className="font-semibold text-[#141414]">실시간 매입·판매 환율 기준</span>
                    <button
                      type="button"
                      onClick={() => setFxOpen(false)}
                      className="text-[#8A867D] hover:text-[#141414]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="space-y-1.5 font-mono tabular-nums">
                    <div className="flex justify-between">
                      <span className="text-[#6B6861]">EUR / KRW (유럽 부티크)</span>
                      <span className="font-semibold text-[#141414]">₩1,502.40</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#6B6861]">USD / KRW (미국 직바잉)</span>
                      <span className="font-semibold text-[#141414]">₩1,384.10</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#6B6861]">GBP / KRW (영국 부티크)</span>
                      <span className="font-semibold text-[#141414]">₩1,760.80</span>
                    </div>
                  </div>
                  <p className="text-[11px] text-[#6B6861] pt-1 border-t border-[#E8E6E1]">
                    채널 가격 산출 시 기본 환율 버퍼 +1.5%~2.0%가 자동 반영됩니다.
                  </p>
                </div>
              )}
            </div>

            {/* Global Quick Search */}
            <div className="relative hidden md:block">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#8A867D] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  aria-label="SKU, 상품, 주문번호 빠른 검색"
                  value={searchQuery}
                  onFocus={() => {
                    setSearchOpen(true);
                    setNotifOpen(false);
                    setFxOpen(false);
                  }}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  placeholder="SKU · 브랜드 · 주문번호 검색"
                  className="w-52 lg:w-64 pl-8 pr-3 py-1.5 text-xs bg-[#FAF9F6] border border-[#E8E6E1] rounded text-[#141414] placeholder:text-[#8A867D] focus:outline-none focus:bg-white focus:border-[#A68A64]"
                />
              </div>

              {searchOpen && searchQuery.trim().length > 0 && (
                <div className="absolute right-0 mt-1.5 w-96 bg-white border border-[#E8E6E1] rounded overflow-hidden z-50">
                  <div className="px-3 py-2 border-b border-[#E8E6E1] bg-[#FAF9F6] flex items-center justify-between text-[11px] text-[#6B6861]">
                    <span>빠른 검색 결과 (클릭 시 우측 패널 열림)</span>
                    <button
                      type="button"
                      onClick={() => setSearchOpen(false)}
                      className="text-[#8A867D] hover:text-[#141414]"
                    >
                      닫기
                    </button>
                  </div>
                  {searchResults.skus.length === 0 && searchResults.orders.length === 0 ? (
                    <div className="p-4 text-xs text-[#6B6861] text-center">
                      일치하는 SKU 또는 주문이 없습니다.
                    </div>
                  ) : (
                    <div className="max-h-80 overflow-y-auto divide-y divide-[#E8E6E1]">
                      {searchResults.skus.map(({ sku, prod, bal }) => (
                        <button
                          key={sku.id}
                          type="button"
                          onClick={() => {
                            onQuickInspect({ type: 'SKU', skuId: sku.id });
                            setSearchOpen(false);
                          }}
                          className="w-full text-left px-3.5 py-2.5 hover:bg-[#FAF9F6] flex items-center gap-3"
                        >
                          <img
                            src={prod?.heroImageUrl}
                            alt={prod?.nameKo ?? sku.skuCode}
                            referrerPolicy="no-referrer"
                            className="w-9 h-9 rounded object-cover border border-[#E8E6E1] shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-[10px] tracking-wider uppercase text-[#8C7355] font-semibold">
                              {prod?.brand} · {sku.skuCode}
                            </div>
                            <div className="text-xs font-medium text-[#141414] truncate">
                              {prod?.nameKo}
                            </div>
                          </div>
                          <div className="text-right font-mono tabular-nums text-[11px] shrink-0">
                            <div className="font-semibold text-[#141414]">
                              가용 {bal?.availableQty ?? 0}ea
                            </div>
                            <div className="text-[#6B6861]">{formatKrw(sku.landedCostKrw)}</div>
                          </div>
                        </button>
                      ))}
                      {searchResults.orders.map((order) => (
                        <button
                          key={order.id}
                          type="button"
                          onClick={() => {
                            onQuickInspect({ type: 'ORDER', orderId: order.id });
                            setSearchOpen(false);
                          }}
                          className="w-full text-left px-3.5 py-2.5 hover:bg-[#FAF9F6] flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="font-mono text-[11px] font-semibold text-[#141414]">
                              {order.orderNumber} · {order.customerName}
                            </div>
                            <div className="text-xs text-[#6B6861] truncate">
                              {order.productName}
                            </div>
                          </div>
                          <span className="text-[11px] font-medium text-[#8C7355] shrink-0">
                            {ORDER_STATUS_LABELS[order.status]}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Notification Bell */}
            <div className="relative">
              <button
                type="button"
                aria-label={`운영 알림 ${totalAlerts}건`}
                onClick={() => {
                  setNotifOpen((p) => !p);
                  setFxOpen(false);
                  setSearchOpen(false);
                }}
                className="relative p-2 text-[#6B6861] hover:text-[#141414] border border-[#E8E6E1] rounded bg-[#FAF9F6] hover:bg-white transition-colors"
              >
                <Bell className="w-4 h-4" />
                {totalAlerts > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded bg-[#A68A64] text-white text-[10px] font-mono tabular-nums flex items-center justify-center">
                    {totalAlerts}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-1.5 w-80 bg-white border border-[#E8E6E1] rounded overflow-hidden z-50 text-xs">
                  <div className="px-4 py-2.5 border-b border-[#E8E6E1] bg-[#FAF9F6] flex items-center justify-between font-semibold text-[#141414]">
                    <span>실시간 운영 알림</span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-[#8A867D] hover:text-[#141414]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="divide-y divide-[#E8E6E1]">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectTab('dashboard');
                        setNotifOpen(false);
                      }}
                      className="w-full text-left px-4 py-3 hover:bg-[#FAF9F6] flex items-start gap-2.5"
                    >
                      <AlertTriangle className="w-4 h-4 text-[#92400E] shrink-0 mt-0.5" />
                      <div>
                        <div className="font-semibold text-[#141414]">
                          채널 재고 불일치 {mismatchCount}건
                        </div>
                        <div className="text-[#6B6861] mt-0.5">
                          사내 불변 원장과 외부 플랫폼 수량 차이 확인
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectTab('orders');
                        setNotifOpen(false);
                      }}
                      className="w-full text-left px-4 py-3 hover:bg-[#FAF9F6] flex items-start gap-2.5"
                    >
                      <PackageCheck className="w-4 h-4 text-[#8C7355] shrink-0 mt-0.5" />
                      <div>
                        <div className="font-semibold text-[#141414]">
                          미발송 출고 대기 주문 {pendingOrdersCount}건
                        </div>
                        <div className="text-[#6B6861] mt-0.5">
                          개체 시리얼 검수 및 송장 발행 필요
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectTab('cs-rma');
                        setNotifOpen(false);
                      }}
                      className="w-full text-left px-4 py-3 hover:bg-[#FAF9F6] flex items-start gap-2.5"
                    >
                      <Headphones className="w-4 h-4 text-[#141414] shrink-0 mt-0.5" />
                      <div>
                        <div className="font-semibold text-[#141414]">
                          반품(RMA) 검수 대기 {pendingRmaCount}건
                        </div>
                        <div className="text-[#6B6861] mt-0.5">
                          정상 판정 시 가용 재고 자동 복원 진행
                        </div>
                      </div>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => onSelectTab('storefront')}
              className="px-3.5 py-1.5 text-xs font-medium bg-[#141414] text-white rounded hover:bg-[#8C7355] transition-colors whitespace-nowrap shrink-0"
            >
              자사몰(D2C) 열기
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};
