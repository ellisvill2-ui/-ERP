import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CloudUpload,
  Copy,
  Eye,
  Globe,
  Smartphone,
} from 'lucide-react';
import type { DetailPageBlock, OmsStateSnapshot } from '../shared/types';

interface BuilderViewProps {
  state: OmsStateSnapshot;
  onUploadMedia: (payload: {
    productId: string;
    fileName: string;
    assetType: 'STUDIO' | 'QC_INSPECTION' | 'COMPONENT' | 'DETAIL_BANNER';
  }) => Promise<{ presignedUploadUrl: string }>;
  onSaveTemplate: (payload: {
    productId: string;
    blocks: DetailPageBlock[];
    isPublished: boolean;
  }) => Promise<void>;
}

export const BuilderView: React.FC<BuilderViewProps> = ({
  state,
  onUploadMedia,
  onSaveTemplate,
}) => {
  const [selectedProductId, setSelectedProductId] = useState(state.products[0]?.id ?? '');
  const [uploadName, setUploadName] = useState('detail_stitch_closeup.webp');
  const [assetType, setAssetType] = useState<
    'STUDIO' | 'QC_INSPECTION' | 'COMPONENT' | 'DETAIL_BANNER'
  >('QC_INSPECTION');
  const [lastPresignedUrl, setLastPresignedUrl] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<'MOBILE' | 'DESKTOP'>('MOBILE');
  const [copiedHtml, setCopiedHtml] = useState(false);

  const selectedProduct =
    state.products.find((p) => p.id === selectedProductId) ?? state.products[0];
  const template = state.detailTemplates.find((t) => t.productId === selectedProduct?.id);
  const [draftBlocks, setDraftBlocks] = useState<DetailPageBlock[]>(
    template?.blocks ?? []
  );

  const handleSelectProduct = (prodId: string) => {
    setSelectedProductId(prodId);
    const tpl = state.detailTemplates.find((t) => t.productId === prodId);
    setDraftBlocks(tpl?.blocks ?? []);
  };

  const handlePresignedUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) return;
    const res = await onUploadMedia({
      productId: selectedProduct.id,
      fileName: uploadName,
      assetType,
    });
    setLastPresignedUrl(res.presignedUploadUrl);
  };

  const toggleBlock = (id: string) => {
    setDraftBlocks((prev) =>
      prev.map((b) => (b.id === id ? { ...b, enabled: !b.enabled } : b))
    );
  };

  const moveBlock = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= draftBlocks.length) return;
    const copy = [...draftBlocks];
    const [removed] = copy.splice(index, 1);
    copy.splice(target, 0, removed);
    setDraftBlocks(copy);
  };

  const updateBlockCopy = (id: string, customCopy: string) => {
    setDraftBlocks((prev) =>
      prev.map((b) => (b.id === id ? { ...b, customCopy } : b))
    );
  };

  const handlePublish = async () => {
    if (!selectedProduct) return;
    await onSaveTemplate({
      productId: selectedProduct.id,
      blocks: draftBlocks,
      isPublished: true,
    });
  };

  const handleCopyHtml = async () => {
    if (!selectedProduct) return;
    const html = `<section class="atelier-pdp">
  <h1>${selectedProduct.brand} ${selectedProduct.nameKo}</h1>
  <img src="${selectedProduct.heroImageUrl}" alt="${selectedProduct.nameEn}" />
  ${draftBlocks
    .filter((b) => b.enabled)
    .map((b) => `<div class="block"><h3>${b.title}</h3><p>${b.customCopy}</p></div>`)
    .join('\n  ')}
</section>`;
    await navigator.clipboard?.writeText(html).catch(() => undefined);
    setCopiedHtml(true);
    setTimeout(() => setCopiedHtml(false), 2000);
  };

  const productAssets = state.mediaAssets.filter(
    (a) => a.productId === selectedProduct?.id
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#141414] tracking-tight">
            외부 클라우드 이미지 서버 (S3/R2) & 블록형 상세페이지 빌더
          </h2>
          <p className="text-sm text-[#6B6861] mt-0.5">
            Presigned URL로 외부 오브젝트 스토리지에 표준 경로 업로드 후 카테고리별 상세페이지 블록을 자동 조립해 자사몰과 외부몰에 배포합니다.
          </p>
        </div>

        <select
          aria-label="편집 상품 선택"
          value={selectedProduct?.id ?? ''}
          onChange={(e) => handleSelectProduct(e.target.value)}
          className="text-xs font-medium border border-[#E8E6E1] rounded px-3 py-2 bg-white text-[#141414]"
        >
          {state.products.map((p) => (
            <option key={p.id} value={p.id}>
              [{p.category}] {p.brand} — {p.nameKo}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left: R2 Presigned URL Upload + Block Configurator */}
        <div className="xl:col-span-6 space-y-6">
          <section className="bg-white border border-[#E8E6E1] rounded p-5 space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-[#E8E6E1]">
              <CloudUpload className="w-4 h-4 text-[#8C7355]" />
              <h3 className="text-sm font-semibold text-[#141414]">
                Cloudflare R2 / S3 Presigned URL 이미지 업로드
              </h3>
            </div>

            <form onSubmit={handlePresignedUpload} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <input
                aria-label="업로드 파일명"
                value={uploadName}
                onChange={(e) => setUploadName(e.target.value)}
                required
                className="sm:col-span-1 border border-[#E8E6E1] rounded px-2.5 py-2 font-mono focus:outline-none focus:border-[#A68A64]"
              />
              <select
                aria-label="이미지 분류"
                value={assetType}
                onChange={(e) =>
                  setAssetType(
                    e.target.value as
                      | 'STUDIO'
                      | 'QC_INSPECTION'
                      | 'COMPONENT'
                      | 'DETAIL_BANNER'
                  )
                }
                className="border border-[#E8E6E1] rounded px-2.5 py-2 bg-[#FAF9F6]"
              >
                <option value="STUDIO">스튜디오 컷</option>
                <option value="QC_INSPECTION">출고 검수 사진</option>
                <option value="COMPONENT">구성품 디테일</option>
                <option value="DETAIL_BANNER">상세 배너</option>
              </select>
              <button
                type="submit"
                className="px-3 py-2 bg-[#141414] text-white font-medium rounded hover:bg-[#8C7355] whitespace-nowrap transition-colors"
              >
                Presigned URL 발급·등록
              </button>
            </form>

            {lastPresignedUrl && (
              <div className="bg-[#FAF9F6] border border-[#E8E6E1] rounded p-2.5 text-[11px] font-mono text-[#6B6861] break-all">
                PUT {lastPresignedUrl}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {productAssets.map((asset) => (
                <div
                  key={asset.id}
                  className="border border-[#E8E6E1] rounded overflow-hidden bg-[#FAF9F6]"
                >
                  <img
                    src={asset.cdnUrl}
                    alt={asset.objectKey}
                    referrerPolicy="no-referrer"
                    className="w-full h-20 object-cover"
                  />
                  <div className="p-1.5 text-[10px] font-mono text-[#6B6861] truncate">
                    {asset.assetType} · {asset.objectKey.split('/').pop()}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Block Editor */}
          <section className="bg-white border border-[#E8E6E1] rounded p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E8E6E1]">
              <h3 className="text-sm font-semibold text-[#141414]">
                상세페이지 블록 조립기 ({selectedProduct?.category})
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyHtml}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-[#E8E6E1] rounded hover:bg-[#FAF9F6]"
                >
                  <Copy className="w-3.5 h-3.5 text-[#8C7355]" />
                  <span>{copiedHtml ? '복사됨' : '외부몰 HTML 복사'}</span>
                </button>
                <button
                  type="button"
                  onClick={handlePublish}
                  className="px-3 py-1.5 text-xs font-medium bg-[#141414] text-white rounded hover:bg-[#8C7355] transition-colors"
                >
                  자사몰 · 외부몰 발행
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {draftBlocks.map((block, idx) => (
                <div
                  key={block.id}
                  className={`border rounded p-3 space-y-2 ${
                    block.enabled ? 'border-[#E8E6E1] bg-white' : 'border-[#E8E6E1] bg-[#FAF9F6] opacity-65'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-xs font-semibold text-[#141414] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={block.enabled}
                        onChange={() => toggleBlock(block.id)}
                        className="rounded border-[#D4CFC5]"
                      />
                      <span>{block.title}</span>
                    </label>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`${block.title} 위로 이동`}
                        onClick={() => moveBlock(idx, -1)}
                        className="p-1 border border-[#E8E6E1] rounded hover:bg-[#FAF9F6]"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`${block.title} 아래로 이동`}
                        onClick={() => moveBlock(idx, 1)}
                        className="p-1 border border-[#E8E6E1] rounded hover:bg-[#FAF9F6]"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    aria-label={`${block.title} 문구`}
                    value={block.customCopy}
                    onChange={(e) => updateBlockCopy(block.id, e.target.value)}
                    className="w-full text-xs border border-[#E8E6E1] rounded px-2.5 py-1.5 text-[#141414] focus:outline-none focus:border-[#A68A64]"
                  />
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Right: Live Rendered Preview */}
        <section className="xl:col-span-6 bg-white border border-[#E8E6E1] rounded overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-[#E8E6E1] flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#141414]">
              <Eye className="w-4 h-4 text-[#8C7355]" />
              <span>상세페이지 실시간 미리보기</span>
            </div>
            <div className="flex items-center gap-1 bg-[#EFECE5] p-1 rounded text-xs">
              <button
                type="button"
                onClick={() => setPreviewMode('MOBILE')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded ${
                  previewMode === 'MOBILE' ? 'bg-white text-[#141414] font-medium' : 'text-[#6B6861]'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>모바일</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('DESKTOP')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded ${
                  previewMode === 'DESKTOP' ? 'bg-white text-[#141414] font-medium' : 'text-[#6B6861]'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>PC</span>
              </button>
            </div>
          </div>

          <div className="flex-1 bg-[#FAF9F6] p-4 sm:p-6 flex justify-center overflow-y-auto max-h-[760px]">
            {selectedProduct && (
              <div
                className={`bg-white border border-[#E8E6E1] overflow-y-auto transition-all ${
                  previewMode === 'MOBILE' ? 'w-full max-w-[390px]' : 'w-full'
                }`}
              >
                <img
                  src={selectedProduct.heroImageUrl}
                  alt={selectedProduct.nameEn}
                  referrerPolicy="no-referrer"
                  className="w-full aspect-[4/3] object-cover bg-[#FAF9F6]"
                />
                <div className="p-5 space-y-5">
                  <div className="border-b border-[#E8E6E1] pb-4">
                    <div className="text-[11px] font-medium tracking-widest uppercase text-[#8C7355]">
                      {selectedProduct.brand} · {selectedProduct.season}
                    </div>
                    <h4 className="font-serif text-2xl font-semibold text-[#141414] mt-1">
                      {selectedProduct.nameKo}
                    </h4>
                    <div className="text-xs text-[#6B6861] mt-0.5">{selectedProduct.nameEn}</div>
                  </div>

                  {draftBlocks
                    .filter((b) => b.enabled)
                    .map((block) => (
                      <div key={block.id} className="space-y-2 border-b border-[#E8E6E1] pb-4">
                        <h5 className="text-xs font-semibold text-[#141414]">{block.title}</h5>
                        <p className="text-xs text-[#6B6861] leading-relaxed">{block.customCopy}</p>
                        {block.type === 'SIZE_CHART' && (
                          <table className="w-full text-[11px] font-mono border border-[#E8E6E1] mt-2">
                            <thead className="bg-[#FAF9F6] text-[#6B6861]">
                              <tr>
                                <th className="py-1.5 px-2 text-left">EU / IT</th>
                                <th className="py-1.5 px-2 text-left">KR (mm)</th>
                                <th className="py-1.5 px-2 text-left">US</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#E8E6E1]">
                              <tr>
                                <td className="py-1.5 px-2">EU 38 / IT 40</td>
                                <td className="py-1.5 px-2">245 / 55</td>
                                <td className="py-1.5 px-2">US 7 / S</td>
                              </tr>
                              <tr>
                                <td className="py-1.5 px-2">EU 41 / IT 42</td>
                                <td className="py-1.5 px-2">265 / 66</td>
                                <td className="py-1.5 px-2">US 8.5 / M</td>
                              </tr>
                            </tbody>
                          </table>
                        )}
                        {block.type === 'QC_COMPONENTS' && (
                          <img
                            src={selectedProduct.qcSampleImageUrl}
                            alt="구성품 및 검수 실물 사진"
                            referrerPolicy="no-referrer"
                            className="w-full h-36 object-cover rounded border border-[#E8E6E1] mt-2"
                          />
                        )}
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
