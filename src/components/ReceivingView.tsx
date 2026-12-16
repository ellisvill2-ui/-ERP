import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  PackagePlus,
  Upload,
} from 'lucide-react';
import type { OmsStateSnapshot, ParsedExcelRow } from '../shared/types';
import { formatDateTime, UNIT_STATE_LABELS } from '../utils/format';

interface ReceivingViewProps {
  state: OmsStateSnapshot;
  onConfirmReceiving: (payload: {
    fileName: string;
    templateName: string;
    rows: ParsedExcelRow[];
    qcNotes: string;
  }) => Promise<void>;
}

const SAMPLE_ANTONIA_CSV = `style_sku,eu_size,qty,unit_price,currency,components
CP-ACH-WHT-EU38,"EU 38",2,"€205",EUR,DUSTBAG+BOX
CP-ACH-WHT-EU41,"38,5",1,"€205",EUR,DUSTBAG+BOX+CARD
CH-FLAP-BLK-OS,OS,1,"€6,150",EUR,DUSTBAG+BOX+CARD
INVALID-SKU-999,EU 42,-2,"abc",EUR,DUSTBAG`;

const SAMPLE_LVR_CSV = `vendor_sku,taglia,pezzi,prezzo,valuta,accessories
MM-MADM-CML-IT40,IT 40,1,"1.320,00 EUR",EUR,DUSTBAG+CARD
MM-MADM-CML-IT42,IT42,2,"€1,320",EUR,DUSTBAG+CARD
CE-CABA-NAT-OS,OS,1,"€980",EUR,DUSTBAG+BOX+CARD`;

export const ReceivingView: React.FC<ReceivingViewProps> = ({
  state,
  onConfirmReceiving,
}) => {
  const [selectedTemplateId, setSelectedTemplateId] = useState(
    state.excelTemplates[0]?.id ?? 'TPL-ANTONIA'
  );
  const [fileName, setFileName] = useState('antonia_milano_arrived_2612.csv');
  const [csvText, setCsvText] = useState(SAMPLE_ANTONIA_CSV);
  const [parsedRows, setParsedRows] = useState<ParsedExcelRow[] | null>(null);
  const [qcNotes, setQcNotes] = useState('세관 통관 완료 · 더스트백/개런티카드/실링 검수 이상무');
  const [parsing, setParsing] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const selectedTemplate =
    state.excelTemplates.find((t) => t.id === selectedTemplateId) ??
    state.excelTemplates[0];

  const handleParse = async (overrideCsv?: string, overrideTemplateId?: string) => {
    setParsing(true);
    try {
      const res = await fetch('/api/receiving/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          csvText: overrideCsv ?? csvText,
          templateId: overrideTemplateId ?? selectedTemplateId,
        }),
      });
      const data = (await res.json()) as { rows: ParsedExcelRow[] };
      setParsedRows(data.rows);
    } finally {
      setParsing(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? '');
      setCsvText(content);
      handleParse(content);
    };
    reader.readAsText(file);
  };

  const validRows = parsedRows?.filter((r) => r.isValid) ?? [];
  const invalidRows = parsedRows?.filter((r) => !r.isValid) ?? [];

  const handleConfirm = async () => {
    if (!parsedRows || validRows.length === 0) return;
    setConfirming(true);
    try {
      await onConfirmReceiving({
        fileName,
        templateName: selectedTemplate?.name ?? '표준 템플릿',
        rows: parsedRows,
        qcNotes,
      });
      setParsedRows(null);
    } finally {
      setConfirming(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-[#141414] tracking-tight">
          엑셀 자동 입고 · 사이즈 정규화 & 명품 개체(Serial) 검수 등록
        </h2>
        <p className="text-sm text-[#6B6861] mt-0.5">
          부티크별 상이한 엑셀(.csv/.xlsx) 컬럼을 자동 매칭하고 오류 행을 사전 검증한 뒤 가용 재고 및 개별 시리얼·구성품·검수사진을 등록합니다.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left: Template & CSV Input */}
        <section className="xl:col-span-5 bg-white border border-[#E8E6E1] rounded p-5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#E8E6E1]">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-[#8C7355]" />
              <h3 className="text-sm font-semibold text-[#141414]">
                1. 부티크 매핑 템플릿 & 파일 업로드
              </h3>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label htmlFor="tpl-select" className="block font-medium text-[#141414] mb-1">
                공급처 매핑 템플릿
              </label>
              <select
                id="tpl-select"
                value={selectedTemplateId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedTemplateId(nextId);
                  if (nextId === 'TPL-LVR') {
                    setCsvText(SAMPLE_LVR_CSV);
                    setFileName('lvr_export_2612.csv');
                  } else {
                    setCsvText(SAMPLE_ANTONIA_CSV);
                    setFileName('antonia_milano_arrived_2612.csv');
                  }
                  setParsedRows(null);
                }}
                className="w-full border border-[#E8E6E1] rounded px-2.5 py-2 bg-[#FAF9F6] text-[#141414]"
              >
                {state.excelTemplates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.name} ({tpl.sizeStandard})
                  </option>
                ))}
              </select>
            </div>

            {selectedTemplate && (
              <div className="bg-[#FAF9F6] border border-[#E8E6E1] rounded p-3 font-mono text-[11px] text-[#6B6861] space-y-1">
                <div className="font-semibold text-[#141414]">자동 컬럼 매핑 규칙</div>
                <div>
                  SKU: {selectedTemplate.columnMapping.skuColumn} · SIZE:{' '}
                  {selectedTemplate.columnMapping.sizeColumn} · QTY:{' '}
                  {selectedTemplate.columnMapping.qtyColumn}
                </div>
                <div>
                  PRICE: {selectedTemplate.columnMapping.priceColumn} · CURRENCY:{' '}
                  {selectedTemplate.columnMapping.currencyColumn}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#E8E6E1] rounded text-[#141414] font-medium cursor-pointer hover:border-[#A68A64]">
                <Upload className="w-3.5 h-3.5 text-[#8C7355]" />
                <span>CSV 파일 선택</span>
                <input
                  type="file"
                  accept=".csv,.txt"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  setSelectedTemplateId('TPL-ANTONIA');
                  setFileName('antonia_milano_arrived_2612.csv');
                  setCsvText(SAMPLE_ANTONIA_CSV);
                  handleParse(SAMPLE_ANTONIA_CSV, 'TPL-ANTONIA');
                }}
                className="px-3 py-1.5 border border-[#E8E6E1] rounded text-[#6B6861] hover:text-[#141414] hover:bg-[#FAF9F6]"
              >
                오류 포함 샘플 불러오기
              </button>
            </div>

            <div>
              <label htmlFor="csv-textarea" className="block font-medium text-[#141414] mb-1">
                업로드 데이터 미리보기 ({fileName})
              </label>
              <textarea
                id="csv-textarea"
                rows={6}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                className="w-full font-mono text-[11px] border border-[#E8E6E1] rounded p-2.5 bg-[#FAF9F6] focus:bg-white focus:outline-none focus:border-[#A68A64]"
              />
            </div>

            <button
              type="button"
              disabled={parsing}
              onClick={() => handleParse()}
              className="w-full py-2.5 text-xs font-medium bg-[#141414] text-white rounded hover:bg-[#8C7355] disabled:opacity-50 transition-colors"
            >
              {parsing ? '컬럼 매핑 및 행 검증 중...' : '컬럼 자동 매칭 & 행 단위 오류 검증 실행'}
            </button>
          </div>
        </section>

        {/* Right: Validation Preview & Confirm */}
        <section className="xl:col-span-7 bg-white border border-[#E8E6E1] rounded overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-[#E8E6E1] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#141414]">
                2. 정규화 · 행 단위 검증 결과 미리보기
              </h3>
              <p className="text-xs text-[#6B6861]">
                사이즈(EU/IT/CM) 및 통화 기호를 자동 정규화하며 오류 행은 입고에서 제외됩니다.
              </p>
            </div>
            {parsedRows && (
              <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
                <span className="px-2 py-0.5 rounded bg-[#ECFDF5] text-[#065F46] font-semibold">
                  정상 {validRows.length}행
                </span>
                <span className="px-2 py-0.5 rounded bg-[#FEF2F2] text-[#991B1B] font-semibold">
                  오류 {invalidRows.length}행
                </span>
              </div>
            )}
          </div>

          {!parsedRows ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center text-sm text-[#6B6861]">
              <FileSpreadsheet className="w-8 h-8 text-[#D4CFC5] mb-2" />
              <p>좌측에서 부티크 엑셀/CSV 데이터를 검증 실행하면 정규화 결과가 여기에 표시됩니다.</p>
            </div>
          ) : (
            <div className="flex-1 flex flex-col justify-between">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E8E6E1] bg-[#FAF9F6] text-[#6B6861] font-medium whitespace-nowrap">
                      <th className="py-2.5 px-3">행</th>
                      <th className="py-2.5 px-3">원본 SKU</th>
                      <th className="py-2.5 px-3">정규화 사이즈</th>
                      <th className="py-2.5 px-3 text-right">수량</th>
                      <th className="py-2.5 px-3 text-right">정규화 단가</th>
                      <th className="py-2.5 px-3">구성품</th>
                      <th className="py-2.5 px-3">검증 상태 / 오류 사유</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E6E1]">
                    {parsedRows.map((row) => (
                      <tr
                        key={row.rowIndex}
                        className={row.isValid ? 'bg-white' : 'bg-[#FEF2F2]/60'}
                      >
                        <td className="py-2.5 px-3 font-mono text-[#6B6861] tabular-nums">
                          {row.rowIndex}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-mono font-medium text-[#141414]">{row.rawSku}</div>
                          {row.matchedProductName && (
                            <div className="text-[11px] text-[#6B6861] truncate max-w-[180px]">
                              {row.matchedProductName}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                          <span className="text-[#8A867D]">{row.rawSize}</span> →{' '}
                          <span className="font-semibold text-[#141414]">
                            {row.normalizedSize}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                          {row.qty}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {row.currency} {row.normalizedPriceEur.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 text-[11px] text-[#6B6861] whitespace-nowrap">
                          {[
                            row.hasDustbag && '더스트백',
                            row.hasOriginalBox && '박스',
                            row.hasGuaranteeCard && '개런티',
                          ]
                            .filter(Boolean)
                            .join('·') || '없음'}
                        </td>
                        <td className="py-2.5 px-3">
                          {row.isValid ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#ECFDF5] text-[#065F46] font-medium whitespace-nowrap">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              검증 통과
                            </span>
                          ) : (
                            <div className="inline-flex items-start gap-1 text-[#991B1B]">
                              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                              <span>{row.errors.join(', ')}</span>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="p-4 border-t border-[#E8E6E1] bg-[#FAF9F6] space-y-3">
                <div>
                  <label htmlFor="qc-note" className="block text-xs font-medium text-[#141414] mb-1">
                    입고 검수 공통 메모 (생성되는 개체 시리얼에 자동 기록)
                  </label>
                  <input
                    id="qc-note"
                    value={qcNotes}
                    onChange={(e) => setQcNotes(e.target.value)}
                    className="w-full text-xs border border-[#E8E6E1] bg-white rounded px-3 py-1.5 focus:outline-none focus:border-[#A68A64]"
                  />
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-xs text-[#6B6861]">
                    입고 확정 시 정상 {validRows.length}개 행만 불변 원장에 반영되고 개체 시리얼이 생성됩니다.
                  </span>
                  <button
                    type="button"
                    disabled={confirming || validRows.length === 0}
                    onClick={handleConfirm}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#141414] text-white rounded hover:bg-[#8C7355] disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <PackagePlus className="w-4 h-4" />
                    <span>정상 {validRows.length}행 입고 확정 & 시리얼 발급</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Serialized Luxury Units Registry */}
      <section className="bg-white border border-[#E8E6E1] rounded overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E8E6E1] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#141414]">
            명품 개체(Serialized Item) 및 구성품 · 검수 사진 등록 현황 ({state.units.length}개체)
          </h3>
          <span className="text-xs text-[#6B6861]">
            최근 확정 배치: {state.excelBatches[0]?.fileName ?? '-'}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E8E6E1] bg-[#FAF9F6] text-[#6B6861] font-medium whitespace-nowrap">
                <th className="py-3 px-4">개체 시리얼</th>
                <th className="py-3 px-4">상품 / 브랜드 / SKU</th>
                <th className="py-3 px-4">상태</th>
                <th className="py-3 px-4">구성품 체크리스트</th>
                <th className="py-3 px-4">창고 로케이션</th>
                <th className="py-3 px-4">검수 사진 & 메모</th>
                <th className="py-3 px-4 text-right">등록일시</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E6E1]">
              {state.units.slice(0, 14).map((unit) => (
                <tr key={unit.id} className="hover:bg-[#FAF9F6]/70">
                  <td className="py-3 px-4 font-mono font-semibold text-[#141414] whitespace-nowrap">
                    {unit.serialCode}
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-mono text-[11px] text-[#8C7355]">{unit.skuCode}</div>
                    <div className="text-[#141414] max-w-[240px] truncate">{unit.productName}</div>
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap font-medium">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-[11px] ${
                        unit.state === 'IN_STOCK'
                          ? 'bg-[#ECFDF5] text-[#065F46]'
                          : unit.state === 'RESERVED'
                            ? 'bg-[#FEF3C7] text-[#92400E]'
                            : unit.state === 'DEFECTIVE_B_GRADE'
                              ? 'bg-[#FEF2F2] text-[#991B1B]'
                              : 'bg-[#FAF9F6] text-[#6B6861]'
                      }`}
                    >
                      {UNIT_STATE_LABELS[unit.state]}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-[#6B6861] whitespace-nowrap">
                    {[
                      unit.hasDustbag && '더스트백',
                      unit.hasOriginalBox && '박스',
                      unit.hasGuaranteeCard && '개런티',
                      unit.hasExtraTag && '여분택',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </td>
                  <td className="py-3 px-4 font-mono text-[#141414] whitespace-nowrap">
                    {unit.locationBin}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2.5">
                      <img
                        src={unit.qcPhotoUrls[0]}
                        alt={`${unit.serialCode} 검수사진`}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded object-cover border border-[#E8E6E1] bg-[#FAF9F6] shrink-0"
                      />
                      <span className="text-[#6B6861] max-w-[200px] truncate">
                        {unit.qcNotes}
                      </span>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-[#6B6861] tabular-nums whitespace-nowrap">
                    {formatDateTime(unit.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
