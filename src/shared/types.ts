export type DepartmentRole =
  | 'ADMIN_EXEC'
  | 'MD_SOURCING'
  | 'WAREHOUSE_LOGISTICS'
  | 'ONLINE_OPS'
  | 'CS_MANAGER'
  | 'FINANCE_SETTLEMENT';

export type ProductCategory = 'BAG' | 'APPAREL' | 'SHOES' | 'ACCESSORY';

export type SalesChannelCode = 'D2C' | 'KREAM' | 'MUSTIT' | 'TRENBE' | 'BALAAN';

export type MemberTier = 'STANDARD' | 'VIP' | 'VVIP';

export type PoStatus =
  | 'ORDERED'
  | 'IN_TRANSIT'
  | 'CUSTOMS_CLEARING'
  | 'RECEIVED';

export type LedgerEventType =
  | 'INBOUND_CONFIRM'
  | 'ORDER_RESERVE'
  | 'ORDER_CANCEL_RELEASE'
  | 'SHIPMENT_DEDUCT'
  | 'RMA_RETURN_RECEIVE'
  | 'RMA_RESTOCK_AVAILABLE'
  | 'RMA_DEFECT_QUARANTINE'
  | 'CYCLE_COUNT_ADJUST';

export type UnitLifecycleState =
  | 'IN_STOCK'
  | 'RESERVED'
  | 'SHIPPED'
  | 'RETURN_INSPECTING'
  | 'RESALE_READY'
  | 'DEFECTIVE_B_GRADE'
  | 'REPAIR_OR_DISCARD';

export type OrderStatus =
  | 'RESERVED'
  | 'PICKING'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'CANCELLED'
  | 'RMA_REQUESTED'
  | 'RETURNED';

export type RmaInspectionGrade =
  | 'PENDING'
  | 'RESALE_READY'
  | 'DEFECTIVE_B_GRADE'
  | 'REPAIR_OR_DISCARD';

export interface LandedCostInput {
  wholesalePriceForeign: number;
  currency: 'EUR' | 'USD' | 'GBP';
  fxRate: number;
  intlShippingFeeKrw: number;
  customsDutyRatePct: number;
  vatRatePct: number;
  customsBrokerFeeKrw: number;
  quantity: number;
}

export interface LandedCostBreakdown {
  foreignTotalKrw: number;
  dutyKrw: number;
  vatKrw: number;
  shippingAndBrokerKrw: number;
  totalLandedKrw: number;
  unitLandedKrw: number;
}

export interface BoutiquePurchaseOrder {
  id: string;
  poNumber: string;
  supplierName: string;
  country: string;
  invoiceNumber: string;
  currency: 'EUR' | 'USD' | 'GBP';
  fxRate: number;
  intlShippingFeeKrw: number;
  customsDutyRatePct: number;
  vatRatePct: number;
  customsBrokerFeeKrw: number;
  awbTrackingNo: string;
  status: PoStatus;
  orderedAt: string;
  items: {
    skuId: string;
    skuCode: string;
    productName: string;
    orderedQty: number;
    receivedQty: number;
    unitWholesalePrice: number;
    unitLandedCostKrw: number;
  }[];
}

export interface Product {
  id: string;
  styleCode: string;
  brand: string;
  nameKo: string;
  nameEn: string;
  category: ProductCategory;
  season: string;
  originCountry: string;
  material: string;
  isPreOrder: boolean;
  heroImageUrl: string;
  galleryImageUrls: string[];
  qcSampleImageUrl: string;
}

export interface InventoryBalance {
  skuId: string;
  physicalQty: number;
  reservedQty: number;
  availableQty: number;
  inboundExpectedQty: number;
  returnInspectingQty: number;
  damagedQty: number;
  version: number;
  updatedAt: string;
}

export interface ProductSku {
  id: string;
  skuCode: string;
  barcode: string;
  productId: string;
  color: string;
  rawSize: string;
  normalizedSize: string;
  sizeSystem: 'EU' | 'IT' | 'US' | 'CM' | 'FREE';
  landedCostKrw: number;
  baseRetailPriceKrw: number;
  safetyStock: number;
}

export interface SerializedItemUnit {
  id: string;
  serialCode: string;
  skuId: string;
  skuCode: string;
  productName: string;
  state: UnitLifecycleState;
  hasDustbag: boolean;
  hasOriginalBox: boolean;
  hasGuaranteeCard: boolean;
  hasExtraTag: boolean;
  qcPhotoUrls: string[];
  qcNotes: string;
  locationBin: string;
  batchId?: string;
  createdAt: string;
}

export interface InventoryLedgerEntry {
  id: string;
  skuId: string;
  skuCode: string;
  eventType: LedgerEventType;
  idempotencyKey: string;
  deltaPhysical: number;
  deltaReserved: number;
  deltaAvailable: number;
  beforeAvailable: number;
  afterAvailable: number;
  referenceType: 'PO' | 'ORDER' | 'RMA' | 'EXCEL_BATCH' | 'CYCLE_COUNT';
  referenceId: string;
  actorName: string;
  memo: string;
  createdAt: string;
}

export interface ExcelMappingTemplate {
  id: string;
  name: string;
  supplierName: string;
  sizeStandard: 'IT' | 'EU' | 'US';
  columnMapping: {
    skuColumn: string;
    sizeColumn: string;
    qtyColumn: string;
    priceColumn: string;
    currencyColumn: string;
    componentsColumn?: string;
  };
}

export interface ParsedExcelRow {
  rowIndex: number;
  rawSku: string;
  matchedSkuId: string | null;
  matchedProductName: string | null;
  rawSize: string;
  normalizedSize: string;
  qty: number;
  rawPrice: string;
  normalizedPriceEur: number;
  currency: string;
  hasDustbag: boolean;
  hasOriginalBox: boolean;
  hasGuaranteeCard: boolean;
  isValid: boolean;
  errors: string[];
}

export interface ExcelImportBatch {
  id: string;
  fileName: string;
  templateName: string;
  totalRows: number;
  validRows: number;
  errorRows: number;
  confirmedBy: string;
  confirmedAt: string;
}

export interface MediaAsset {
  id: string;
  productId: string;
  objectKey: string;
  cdnUrl: string;
  assetType: 'STUDIO' | 'QC_INSPECTION' | 'COMPONENT' | 'DETAIL_BANNER';
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
}

export interface DetailPageBlock {
  id: string;
  type: 'HERO_GUARANTEE' | 'SPEC_TABLE' | 'SIZE_CHART' | 'QC_COMPONENTS' | 'CUSTOMS_POLICY';
  title: string;
  enabled: boolean;
  customCopy: string;
}

export interface DetailPageTemplate {
  productId: string;
  categoryType: ProductCategory;
  isPublished: boolean;
  updatedAt: string;
  blocks: DetailPageBlock[];
}

export interface ChannelPricingRule {
  channelCode: SalesChannelCode;
  channelName: string;
  commissionRatePct: number;
  pgFeeRatePct: number;
  targetMarginPct: number;
  fxBufferPct: number;
}

export interface ChannelListing {
  id: string;
  productId: string;
  skuId: string;
  channelCode: SalesChannelCode;
  commissionRatePct: number;
  targetMarginPct: number;
  listedPriceKrw: number;
  expectedNetMarginKrw: number;
  expectedNetMarginPct: number;
  isActive: boolean;
  lastSyncedAt: string;
}

export interface ChannelStockSnapshot {
  id: string;
  skuId: string;
  skuCode: string;
  productName: string;
  channelCode: SalesChannelCode;
  reportedQty: number;
  ledgerAvailableQty: number;
  isMismatched: boolean;
  lastCheckedAt: string;
}

export interface UnifiedOrder {
  id: string;
  orderNumber: string;
  channelCode: SalesChannelCode;
  externalOrderId: string;
  idempotencyKey: string;
  customerName: string;
  customerPhone: string;
  shippingAddress: string;
  memberTier: MemberTier;
  skuId: string;
  skuCode: string;
  productName: string;
  productImageUrl: string;
  assignedUnitSerial: string | null;
  qcPhotoUrls: string[];
  qty: number;
  unitPriceKrw: number;
  unitLandedCostKrw: number;
  channelFeeKrw: number;
  pgFeeKrw: number;
  netMarginKrw: number;
  status: OrderStatus;
  courierName: string | null;
  trackingNumber: string | null;
  createdAt: string;
  shippedAt: string | null;
}

export interface CsMessage {
  id: string;
  sender: 'CUSTOMER' | 'AGENT';
  authorName: string;
  text: string;
  timestamp: string;
}

export interface CsTicket {
  id: string;
  ticketNumber: string;
  orderId: string;
  orderNumber: string;
  channelCode: SalesChannelCode;
  customerName: string;
  category: 'AUTHENTICITY' | 'SHIPPING' | 'COMPONENT' | 'RETURN_EXCHANGE';
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
  subject: string;
  messages: CsMessage[];
  createdAt: string;
}

export interface RmaRequest {
  id: string;
  rmaNumber: string;
  orderId: string;
  orderNumber: string;
  skuId: string;
  skuCode: string;
  productName: string;
  unitSerialCode: string | null;
  requestType: 'RETURN' | 'EXCHANGE';
  reason: string;
  inspectionGrade: RmaInspectionGrade;
  inspectorNote: string;
  restockedToLedger: boolean;
  refundAmountKrw: number;
  createdAt: string;
  inspectedAt: string | null;
}

export interface AlimtalkLog {
  id: string;
  orderId: string;
  orderNumber: string;
  templateCode: string;
  recipientPhone: string;
  messagePreview: string;
  status: 'SENT';
  sentAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorRole: DepartmentRole;
  actorName: string;
  action: string;
  target: string;
  detail: string;
  createdAt: string;
}

export interface OmsStateSnapshot {
  products: Product[];
  skus: ProductSku[];
  balances: InventoryBalance[];
  units: SerializedItemUnit[];
  ledger: InventoryLedgerEntry[];
  purchaseOrders: BoutiquePurchaseOrder[];
  excelTemplates: ExcelMappingTemplate[];
  excelBatches: ExcelImportBatch[];
  mediaAssets: MediaAsset[];
  detailTemplates: DetailPageTemplate[];
  channelRules: ChannelPricingRule[];
  channelListings: ChannelListing[];
  channelSnapshots: ChannelStockSnapshot[];
  orders: UnifiedOrder[];
  csTickets: CsTicket[];
  rmaRequests: RmaRequest[];
  alimtalkLogs: AlimtalkLog[];
  auditLogs: AuditLogEntry[];
}
