import React, { useState } from 'react';
import { CheckCircle2, ShoppingBag, X } from 'lucide-react';
import { IMG_STOREFRONT_HERO } from '../server/seedData';
import type { MemberTier, OmsStateSnapshot, Product } from '../shared/types';
import { formatKrw } from '../utils/format';

interface D2CStorefrontViewProps {
  state: OmsStateSnapshot;
  onPlaceD2COrder: (payload: {
    skuId: string;
    qty: number;
    customerName: string;
    customerPhone: string;
    shippingAddress: string;
    memberTier: MemberTier;
  }) => Promise<{ orderNumber: string }>;
}

export const D2CStorefrontView: React.FC<D2CStorefrontViewProps> = ({
  state,
  onPlaceD2COrder,
}) => {
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedSkuId, setSelectedSkuId] = useState<string>('');
  const [memberTier, setMemberTier] = useState<MemberTier>('VIP');
  const [bagOpen, setBagOpen] = useState(false);
  const [bagSkuId, setBagSkuId] = useState<string | null>(null);
  const [customerName, setCustomerName] = useState('박소윤');
  const [customerPhone, setCustomerPhone] = useState('010-3349-1920');
  const [shippingAddress, setShippingAddress] = useState('서울특별시 강남구 청담동 88-12');
  const [placingOrder, setPlacingOrder] = useState(false);
  const [confirmedOrderNo, setConfirmedOrderNo] = useState<string | null>(null);

  const tierDiscount = memberTier === 'VVIP' ? 0.92 : memberTier === 'VIP' ? 0.95 : 1;

  const getD2CPrice = (skuId: string) => {
    const listing = state.channelListings.find(
      (l) => l.skuId === skuId && l.channelCode === 'D2C'
    );
    const raw = listing?.listedPriceKrw ?? 0;
    return Math.round((raw * tierDiscount) / 1000) * 1000;
  };

  const openProductDetail = (prod: Product) => {
    const skus = state.skus.filter((s) => s.productId === prod.id);
    setSelectedProduct(prod);
    setSelectedSkuId(skus[0]?.id ?? '');
    setConfirmedOrderNo(null);
  };

  const handleAddToBag = (skuId: string) => {
    setBagSkuId(skuId);
    setBagOpen(true);
    setConfirmedOrderNo(null);
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bagSkuId) return;
    setPlacingOrder(true);
    try {
      const res = await onPlaceD2COrder({
        skuId: bagSkuId,
        qty: 1,
        customerName,
        customerPhone,
        shippingAddress,
        memberTier,
      });
      setConfirmedOrderNo(res.orderNumber);
    } finally {
      setPlacingOrder(false);
    }
  };

  const bagSku = state.skus.find((s) => s.id === bagSkuId);
  const bagProduct = bagSku
    ? state.products.find((p) => p.id === bagSku.productId)
    : undefined;

  return (
    <div className="bg-[#FAF9F7] text-stone-900 min-h-screen">
      {/* 3-Zone Top Bar Contract */}
      <header className="border-b border-stone-200 bg-white">
        <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setSelectedProduct(null)}
            className="font-serif text-2xl font-semibold tracking-tight text-stone-900 whitespace-nowrap shrink-0"
          >
            ATELIER MILANO
          </button>

          <nav className="hidden md:flex items-center gap-6 text-xs font-medium tracking-wide text-stone-600">
            <button
              type="button"
              onClick={() => setSelectedProduct(null)}
              className="hover:text-stone-900 whitespace-nowrap shrink-0"
            >
              Curated Archive
            </button>
            <button
              type="button"
              onClick={() => openProductDetail(state.products[0])}
              className="hover:text-stone-900 whitespace-nowrap shrink-0"
            >
              Leather Goods
            </button>
            <button
              type="button"
              onClick={() => openProductDetail(state.products[2])}
              className="hover:text-stone-900 whitespace-nowrap shrink-0"
            >
              Footwear
            </button>
            <button
              type="button"
              onClick={() => openProductDetail(state.products[3])}
              className="hover:text-stone-900 whitespace-nowrap shrink-0"
            >
              Pre-Order
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setBagOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-stone-900 text-white hover:bg-stone-800 transition-colors whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Shopping Bag ({bagSkuId ? 1 : 0})</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Storefront Content */}
      <div className="max-w-[1280px] mx-auto px-6 py-10 space-y-14">
        {!selectedProduct ? (
          <>
            {/* Section 1: Editorial Hero */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
              <div className="lg:col-span-5 flex flex-col justify-center space-y-5">
                <div className="text-xs tracking-widest text-stone-500">
                  MILAN · PARIS · LONDON DIRECT SOURCING
                </div>
                <h2 className="font-serif text-4xl sm:text-5xl font-semibold text-stone-900 leading-tight text-balance">
                  Authenticated European Luxury, Delivered Directly
                </h2>
                <p className="text-sm text-stone-600 leading-relaxed max-w-md">
                  이탈리아 및 프랑스 공식 부티크 직바잉 상품만 취급하며, 출고 전 개체별 시리얼과 구성품 실물 검수 사진을 제공합니다.
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => openProductDetail(state.products[0])}
                    className="px-6 py-3 text-xs font-medium bg-stone-900 text-white hover:bg-stone-800 transition-colors whitespace-nowrap"
                  >
                    컬렉션 살펴보기
                  </button>
                  <select
                    aria-label="자사몰 회원 등급"
                    value={memberTier}
                    onChange={(e) => setMemberTier(e.target.value as MemberTier)}
                    className="px-3 py-2.5 text-xs bg-white border border-stone-300 text-stone-800"
                  >
                    <option value="STANDARD">일반 회원가</option>
                    <option value="VIP">VIP 등급 (-5%)</option>
                    <option value="VVIP">VVIP 등급 (-8%)</option>
                  </select>
                </div>
              </div>
              <div className="lg:col-span-7">
                <img
                  src={IMG_STOREFRONT_HERO}
                  alt="ATELIER MILANO 쇼룸"
                  referrerPolicy="no-referrer"
                  className="w-full h-72 sm:h-96 lg:h-full object-cover bg-stone-200"
                />
              </div>
            </section>

            {/* Section 2: Featured Collection Grid (3-column) */}
            <section className="space-y-6">
              <div className="flex items-baseline justify-between border-b border-stone-200 pb-3">
                <h3 className="font-serif text-2xl font-semibold text-stone-900">
                  Curated Arrivals
                </h3>
                <span className="text-xs text-stone-500 tabular-nums">
                  실시간 원장 가용 재고 연동 · {memberTier} 혜택 적용중
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                {state.products.map((prod) => {
                  const prodSkus = state.skus.filter((s) => s.productId === prod.id);
                  const totalAvail = prodSkus.reduce((sum, s) => {
                    const b = state.balances.find((bal) => bal.skuId === s.id);
                    return sum + (b?.availableQty ?? 0);
                  }, 0);
                  const primarySku = prodSkus[0];
                  const price = primarySku ? getD2CPrice(primarySku.id) : 0;

                  return (
                    <article
                      key={prod.id}
                      className="group bg-white border border-stone-200 flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5"
                    >
                      <button
                        type="button"
                        onClick={() => openProductDetail(prod)}
                        className="text-left block w-full"
                      >
                        <div className="aspect-[4/3] bg-stone-100 overflow-hidden">
                          <img
                            src={prod.heroImageUrl}
                            alt={prod.nameEn}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="p-5 space-y-2">
                          <div className="flex items-center justify-between text-[11px] text-stone-500">
                            <span className="tracking-wider font-medium">
                              {prod.brand} · {prod.season}
                            </span>
                            <span className="tabular-nums">
                              {prod.isPreOrder
                                ? '예약판매 가능'
                                : totalAvail > 0
                                  ? `즉시발송 ${totalAvail}ea`
                                  : '품절'}
                            </span>
                          </div>
                          <h4 className="text-base font-semibold text-stone-900">
                            {prod.nameKo}
                          </h4>
                          <div className="text-sm font-mono font-medium text-stone-900 tabular-nums pt-1">
                            {formatKrw(price)}
                          </div>
                        </div>
                      </button>
                    </article>
                  );
                })}
              </div>
            </section>
          </>
        ) : (
          /* Contiguous Product Detail Module (PDP) rendering published Builder blocks */
          <section className="space-y-10">
            <button
              type="button"
              onClick={() => setSelectedProduct(null)}
              className="text-xs text-stone-600 hover:text-stone-900 underline"
            >
              ← 전체 컬렉션으로 돌아가기
            </button>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
              <div className="lg:col-span-7 space-y-4">
                <img
                  src={selectedProduct.heroImageUrl}
                  alt={selectedProduct.nameEn}
                  referrerPolicy="no-referrer"
                  className="w-full aspect-[4/3] object-cover bg-stone-100 border border-stone-200"
                />
                <img
                  src={selectedProduct.qcSampleImageUrl}
                  alt="구성품 및 검수 샘플"
                  referrerPolicy="no-referrer"
                  className="w-full aspect-[4/3] object-cover bg-stone-100 border border-stone-200"
                />
              </div>

              <div className="lg:col-span-5 bg-white border border-stone-200 p-6 space-y-5 sticky top-16">
                <div>
                  <div className="text-xs tracking-widest text-stone-500">
                    {selectedProduct.brand} · {selectedProduct.originCountry}
                  </div>
                  <h2 className="font-serif text-3xl font-semibold text-stone-900 mt-1">
                    {selectedProduct.nameKo}
                  </h2>
                  <div className="text-xs text-stone-500 mt-0.5">{selectedProduct.nameEn}</div>
                </div>

                <div className="text-2xl font-mono font-semibold text-stone-900 tabular-nums border-y border-stone-200 py-3">
                  {formatKrw(getD2CPrice(selectedSkuId))}
                  <span className="ml-2 text-xs font-sans font-normal text-stone-500">
                    ({memberTier} 등급 적용가 · 관부가세 포함)
                  </span>
                </div>

                <div className="space-y-2 text-xs">
                  <label htmlFor="pdp-size" className="block font-medium text-stone-700">
                    옵션 / 사이즈 선택 (실시간 원장 가용 수량)
                  </label>
                  <select
                    id="pdp-size"
                    value={selectedSkuId}
                    onChange={(e) => setSelectedSkuId(e.target.value)}
                    className="w-full border border-stone-300 px-3 py-2.5 bg-white text-stone-900"
                  >
                    {state.skus
                      .filter((s) => s.productId === selectedProduct.id)
                      .map((sku) => {
                        const bal = state.balances.find((b) => b.skuId === sku.id);
                        return (
                          <option key={sku.id} value={sku.id}>
                            {sku.color} / {sku.normalizedSize} (잔여 {bal?.availableQty ?? 0}ea)
                          </option>
                        );
                      })}
                  </select>
                </div>

                <button
                  type="button"
                  disabled={
                    (state.balances.find((b) => b.skuId === selectedSkuId)?.availableQty ??
                      0) <= 0
                  }
                  onClick={() => handleAddToBag(selectedSkuId)}
                  className="w-full py-3.5 text-xs font-medium bg-stone-900 text-white hover:bg-stone-800 disabled:bg-stone-300 transition-colors"
                >
                  {(state.balances.find((b) => b.skuId === selectedSkuId)?.availableQty ?? 0) >
                  0
                    ? 'Shopping Bag 담기 & 바로 결제'
                    : '현재 가용 재고 품절'}
                </button>

                {/* Published Blocks from Detail Page Builder */}
                <div className="pt-4 border-t border-stone-200 space-y-4">
                  {(
                    state.detailTemplates.find(
                      (t) => t.productId === selectedProduct.id
                    )?.blocks ?? []
                  )
                    .filter((b) => b.enabled)
                    .map((block) => (
                      <div key={block.id} className="space-y-1 text-xs">
                        <div className="font-semibold text-stone-900">{block.title}</div>
                        <p className="text-stone-600 leading-relaxed">{block.customCopy}</p>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          </section>
        )}
      </div>

      {/* Shopping Bag & Live OMS Checkout Drawer */}
      {bagOpen && (
        <div className="fixed inset-0 z-50 bg-stone-900/50 flex justify-end">
          <div className="bg-white w-full max-w-md h-full flex flex-col justify-between p-6 overflow-y-auto">
            <div className="space-y-6">
              <div className="flex items-center justify-between border-b border-stone-200 pb-4">
                <h3 className="font-serif text-xl font-semibold">Shopping Bag</h3>
                <button
                  type="button"
                  aria-label="쇼핑백 닫기"
                  onClick={() => setBagOpen(false)}
                  className="p-1 text-stone-500 hover:text-stone-900"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {confirmedOrderNo ? (
                <div className="p-5 border border-emerald-200 bg-emerald-50 space-y-2 text-xs">
                  <div className="flex items-center gap-2 text-emerald-800 font-semibold text-sm">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>주문이 정상 접수되었습니다</span>
                  </div>
                  <p className="text-stone-700 font-mono">주문번호: {confirmedOrderNo}</p>
                  <p className="text-stone-600 leading-relaxed">
                    사내 불변 재고 원장에 즉시 선점(RESERVED) 처리되었으며, 통합 주문 관리 화면에서 바로 출고 검수를 진행할 수 있습니다.
                  </p>
                </div>
              ) : bagSku && bagProduct ? (
                <form onSubmit={handleCheckout} className="space-y-5 text-xs">
                  <div className="flex gap-3 border-b border-stone-200 pb-4">
                    <img
                      src={bagProduct.heroImageUrl}
                      alt={bagProduct.nameEn}
                      referrerPolicy="no-referrer"
                      className="w-20 h-20 object-cover bg-stone-100"
                    />
                    <div className="space-y-1">
                      <div className="font-semibold text-stone-900">
                        {bagProduct.brand} {bagProduct.nameKo}
                      </div>
                      <div className="font-mono text-stone-500">
                        {bagSku.normalizedSize} · 1ea
                      </div>
                      <div className="font-mono font-semibold text-stone-900 tabular-nums">
                        {formatKrw(getD2CPrice(bagSku.id))}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <label htmlFor="d2c-name" className="block font-medium text-stone-700 mb-1">
                        수령인 성함
                      </label>
                      <input
                        id="d2c-name"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        required
                        className="w-full border border-stone-300 px-3 py-2"
                      />
                    </div>
                    <div>
                      <label htmlFor="d2c-phone" className="block font-medium text-stone-700 mb-1">
                        연락처 (알림톡 수신)
                      </label>
                      <input
                        id="d2c-phone"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        required
                        className="w-full border border-stone-300 px-3 py-2 font-mono"
                      />
                    </div>
                    <div>
                      <label htmlFor="d2c-addr" className="block font-medium text-stone-700 mb-1">
                        배송지 주소
                      </label>
                      <input
                        id="d2c-addr"
                        value={shippingAddress}
                        onChange={(e) => setShippingAddress(e.target.value)}
                        required
                        className="w-full border border-stone-300 px-3 py-2"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={placingOrder}
                    className="w-full py-3.5 bg-stone-900 text-white font-medium hover:bg-stone-800 disabled:opacity-50"
                  >
                    {placingOrder
                      ? '재고 선점 및 결제 처리중...'
                      : `${formatKrw(getD2CPrice(bagSku.id))} 결제 완료하기`}
                  </button>
                </form>
              ) : (
                <div className="py-12 text-center text-xs text-stone-500">
                  쇼핑백에 담긴 상품이 없습니다. 상품을 선택해 담아주세요.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
