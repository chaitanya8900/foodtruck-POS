// Enums matching backend specifications
export enum UserRole {
  SAAS_OWNER = 'SAAS_OWNER',
  SUPER_ADMIN = 'SUPER_ADMIN',
  ADMIN = 'ADMIN',
  CASHIER = 'CASHIER',
  SUPERVISOR = 'SUPERVISOR',
  KITCHEN_STAFF = 'KITCHEN_STAFF',
}

export enum OrderSource {
  POS = 'POS',
  QR = 'QR',
}

export enum OrderType {
  DINE_IN = 'DINE_IN',
  TAKEAWAY = 'TAKEAWAY',
}

export enum OrderStatus {
  PENDING_PAYMENT = 'PENDING_PAYMENT',
  CONFIRMED = 'CONFIRMED',
  PREPARING = 'PREPARING',
  READY = 'READY',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum PaymentStatus {
  PENDING = 'PENDING',
  PAID = 'PAID',
  FAILED = 'FAILED',
  PARTIALLY_REFUNDED = 'PARTIALLY_REFUNDED',
  REFUNDED = 'REFUNDED',
}

export enum PaymentMethod {
  CARD = 'CARD',
  MULTI_PAY = 'MULTI_PAY',
  CASH = 'CASH',
  UPI = 'UPI',
  PHONEPE = 'PHONEPE',
}

export enum PrintJobStatus {
  PENDING = 'PENDING',
  PRINTING = 'PRINTING',
  SUBMITTED = 'SUBMITTED',
  SIMULATED = 'SIMULATED',
  UNKNOWN = 'UNKNOWN',
  PRINTED = 'PRINTED',
  FAILED = 'FAILED',
}

export enum DocumentType {
  CUSTOMER_RECEIPT = 'CUSTOMER_RECEIPT',
  KOT = 'KOT',
}

export enum SelectionType {
  SINGLE = 'SINGLE',
  MULTIPLE = 'MULTIPLE',
}

export interface MobileOrderingSchedule {
  enabled: boolean;
  manualClosed: boolean;
  manualClosedDate?: string;
  manualClosedMessage?: string;
  days: string[]; // ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']
  openTime: string; // e.g. '17:00'
  closeTime: string; // e.g. '22:00'
}

export interface OrderingStatus {
  isOpen: boolean;
  reason: 'OPEN' | 'MANUAL_CLOSED' | 'DAY_CLOSED' | 'BEFORE_HOURS' | 'AFTER_HOURS' | 'DISABLED';
  message: string;
  closedButtonText: string;
  bannerText: string;
  formattedOpenTime: string;
  formattedCloseTime: string;
  schedule: MobileOrderingSchedule;
}

export type PrinterInterfaceType = 'network' | 'usb' | 'console';

export interface SinglePrinterDevice {
  usbId?: string;
  name: string;
  interfaceType: PrinterInterfaceType;
  ip: string;
  port: number;
  paperWidth: 80 | 58;
  autoCut: boolean;
  copies: number;
  enabled: boolean;
}

export interface PrinterConfig {
  setupMode: 'single' | 'dual';
  counterPrinter: SinglePrinterDevice;
  kitchenPrinter: SinglePrinterDevice;
  autoPrintReceipt: boolean;
  autoPrintKOT: boolean;
  printCustomerCopy: boolean;
  printMerchantCopy: boolean;
  buzzerEnabled: boolean;
}

export const DEFAULT_PRINTER_CONFIG: PrinterConfig = {
  setupMode: 'single',
  counterPrinter: {
    name: 'Counter Receipt & Token Printer',
    interfaceType: 'network',
    ip: '192.168.1.100',
    port: 9100,
    paperWidth: 80,
    autoCut: true,
    copies: 1,
    enabled: true,
  },
  kitchenPrinter: {
    name: 'Kitchen KOT Printer',
    interfaceType: 'network',
    ip: '192.168.1.101',
    port: 9100,
    paperWidth: 80,
    autoCut: true,
    copies: 1,
    enabled: true,
  },
  autoPrintReceipt: true,
  autoPrintKOT: true,
  printCustomerCopy: true,
  printMerchantCopy: false,
  buzzerEnabled: true,
};

// Core Entity Interfaces
export interface Business {
  billing_mode?: 'PREPAID' | 'POSTPAID';
  billPrefix?: string;
  id: string;
  name: string;
  address?: string;
  phone?: string;
  email?: string;
  gstin?: string;
  fssaiNumber?: string;
  receiptHeader?: string;
  receiptFooter?: string;
  taxRate: number; // e.g. 5 for 5%
  operatingHours?: MobileOrderingSchedule | string | any;
  orderingStatus?: OrderingStatus;
  dineInEnabled: boolean;
  takeawayEnabled: boolean;
  tokenPrefix?: string;
  tokenResetTime?: string; // e.g. '04:00'
  printerConfig?: PrinterConfig;
  createdAt: string;
  updatedAt: string;
}

export interface User {
  id: string;
  businessId: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ModifierOption {
  id: string;
  modifierGroupId: string;
  name: string;
  price: number;
  isAvailable: boolean;
  displayOrder: number;
}

export interface ModifierGroup {
  id: string;
  businessId: string;
  menuItemId?: string | null;
  name: string;
  selectionType: SelectionType;
  minSelections: number;
  maxSelections: number;
  isRequired: boolean;
  options: ModifierOption[];
}

export interface MenuItem {
  section_prices?: Record<string, number>;
  id: string;
  businessId: string;
  categoryId: string;
  name: string;
  description?: string;
  price: number;
  imageUrl?: string;
  isAvailable: boolean;
  unavailable_until?: string | null;
  preparationTimeMinutes?: number;
  taxRate?: number;
  displayOrder: number;
  isChefsSpecial?: boolean;
  is_chefs_special?: boolean;
  isTodaysSpecial?: boolean;
  is_todays_special?: boolean;
  isStarred?: boolean;
  is_starred?: boolean;
  starredOrder?: number;
  starred_order?: number;
  showStarredBadge?: boolean;
  show_starred_badge?: boolean;
  starredBadgeText?: string;
  starred_badge_text?: string;
  posDisplayOrder?: number;
  pos_display_order?: number;
  modifierGroups?: ModifierGroup[];
  category?: MenuCategory;
  createdAt: string;
  updatedAt: string;
}

export interface MenuCategory {
  id: string;
  businessId: string;
  name: string;
  description?: string;
  imageUrl?: string;
  isActive: boolean;
  displayOrder: number;
  items?: MenuItem[];
  createdAt: string;
  updatedAt: string;
}

export interface Table {
  section_id?: string | null;
  id: string;
  businessId: string;
  tableNumber: string;
  tableName: string;
  qrToken: string;
  qrCodeUrl?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface OrderItemCustomization {
  modifierGroupId: string;
  modifierGroupName: string;
  optionId: string;
  optionName: string;
  price: number;
}

export interface OrderItem {
  id: string;
  orderId: string;
  menuItemId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  customizations?: OrderItemCustomization[];
  customizationCharges: number;
  totalPrice: number;
  specialInstructions?: string;
}

export interface Payment {
  id: string;
  orderId: string;
  businessId: string;
  amount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  transactionReference?: string;
  gatewayTransactionId?: string;
  paymentDetails?: Record<string, unknown>;
  verifiedByUserId?: string;
  verifiedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PrintJob {
  id: string;
  orderId: string;
  businessId: string;
  documentType: DocumentType;
  jobStatus: PrintJobStatus;
  attemptCount: number;
  printerName?: string;
  failureReason?: string;
  printedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TableSummary {
  section_id?: string | null;
  key: string;
  tableId: string | null;
  name: string;
  count: number;
  awaitingKot: number;
  total: string;
}

export interface Order {
  tenders?: {method:string; amount:number}[];
  mobile_confirmed_cleared?: boolean;
  tableSummary?: TableSummary;
  billing_mode?: 'PREPAID' | 'POSTPAID';
  customer_name?: string;
  customer_phone?: string;
  isTableBill?: boolean;
  manualPrintDocuments?: DocumentType[];
  id: string;
  businessId: string;
  orderNumber: string;
  tokenNumber?: string | null;
  source: OrderSource;
  orderType: OrderType;
  tableId?: string | null;
  table?: Table | null;
  qrTokenId?: string | null;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod?: PaymentMethod | null;
  subtotal: number;
  discount: number;
  tax: number;
  grandTotal: number;
  specialInstructions?: string;
  cashierId?: string | null;
  cashier?: User | null;
  items: OrderItem[];
  payments?: Payment[];
  printJobs?: PrintJob[];
  createdAt: string;
  confirmedAt?: string | null;
  completedAt?: string | null;
  updatedAt: string;
}

export interface TokenSequence {
  id: string;
  businessId: string;
  dateKey: string;
  lastToken: number;
  prefix?: string;
}

// Request and Response Types
export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  user: User;
  business: Business;
}

export interface CartItemModifier {
  modifierGroupId: string;
  modifierGroupName: string;
  optionId: string;
  optionName: string;
  price: number;
}

export interface CartItem {
  cartItemId: string; // unique internal key in cart
  menuItem: MenuItem;
  quantity: number;
  customizations: CartItemModifier[];
  unitPrice: number;
  customizationTotal: number;
  lineTotal: number;
  specialInstructions?: string;
}

export interface CreateOrderRequest {
  receivedPaise?: number;
  split?: {method:PaymentMethod.CASH | PaymentMethod.UPI | PaymentMethod.CARD; paise:number}[];
  requestId?: string;
  source: OrderSource;
  orderType: OrderType;
  tableId?: string | null;
  qrToken?: string | null;
  billingMode?: 'PREPAID' | 'POSTPAID';
  paymentMethod?: PaymentMethod;
  specialInstructions?: string;
  cashReceived?: number;
  transactionReference?: string;
  items: {
    menuItemId: string;
    quantity: number;
    customizations?: CartItemModifier[];
    specialInstructions?: string;
  }[];
}

export type QrPaymentOption = 'online_upi' | 'pay_at_counter';
export type QrPaymentMethods = Record<QrPaymentOption, boolean>;

export interface CreateQROrderRequest {
  requestId?: string;
  qrToken: string;
  orderType?: OrderType;
  billingMode?: 'POSTPAID';
  customerName?: string;
  customerPhone?: string;
  paymentOption?: QrPaymentOption;
  specialInstructions?: string;
  items: {
    menuItemId: string;
    quantity: number;
    customizations?: CartItemModifier[];
    specialInstructions?: string;
  }[];
}

export interface DailySalesReport {
  date: string;
  totalOrders: number;
  confirmedOrders: number;
  cancelledOrders: number;
  grossSales: number;
  totalDiscount: number;
  totalTax: number;
  netSales: number;
  cashCollections: number;
  cardCollections: number;
  upiCollections: number;
  counterOrdersCount: number;
  qrOrdersCount: number;
  dineInOrdersCount: number;
  takeawayOrdersCount: number;
}

export interface PaymentSummaryReport {
  cashTotal: number;
  cashCount: number;
  cardTotal: number;
  upiTotal: number;
  cardCount: number;
  upiCount: number;
  pendingTotal: number;
  pendingCount: number;
  refundedTotal: number;
}

export interface TopItemReport {
  menuItemId: string;
  name: string;
  categoryName: string;
  quantitySold: number;
  revenue: number;
}

export interface HourlySalesReport {
  totalOrders: number;
  peakHour: {
    hour: number;
    hourLabel: string;
    orderCount: number;
    revenue: number;
    averageTicket: number;
  } | null;
  hourlyTimeline: Array<{
    hour: number;
    hourLabel: string;
    orderCount: number;
    revenue: number;
    averageTicket: number;
  }>;
}

export interface CategoryContributionReport {
  totalRevenue: number;
  totalQuantity: number;
  categories: Array<{
    categoryName: string;
    revenue: number;
    quantitySold: number;
    revenuePercentage: number;
    quantityPercentage: number;
  }>;
}

export interface AddonAnalyticsReport {
  totalOrders: number;
  ordersWithAddons: number;
  attachmentRate: number;
  totalAddonRevenue: number;
  averageAddonRevenuePerOrder: number;
  topAddons: Array<{
    optionName: string;
    groupName: string;
    count: number;
    revenue: number;
  }>;
}

export interface StaffPerformanceReport {
  totalStoreRevenue: number;
  totalOrders: number;
  staffCount: number;
  staff: Array<{
    cashierId: string;
    cashierName: string;
    role: string;
    email: string;
    totalOrders: number;
    totalRevenue: number;
    cashRevenue: number;
    cashCount: number;
    cardRevenue: number;
    upiRevenue: number;
    cardCount: number;
    upiCount: number;
    averageOrderValue: number;
    revenuePercentage: number;
  }>;
}

// Super Admin Interfaces
export type QrMode = 'open' | 'browse' | 'closed';

export interface BranchSummary {
  billingMode?: 'PREPAID' | 'POSTPAID';
  qrMode: QrMode;
  id: string;
  name: string;
  address?: string;
  phone?: string;
  gstin?: string;
  fssaiNumber?: string;
  taxRate: number;
  billPrefix?: string;
  tokenPrefix?: string;
  tokenResetTime: string;
  timezone?: string;
  currency?: string;
  receiptHeader?: string;
  receiptFooter?: string;
  dineInEnabled?: boolean;
  takeawayEnabled?: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
  assignedAdmin?: {
    id: string;
    name: string;
    email: string;
    isActive: boolean;
  } | null;
  admins?: Array<{
    id: string;
    name: string;
    email: string;
    isActive: boolean;
  }>;
  todayOrdersCount?: number;
  todayGrossSales?: number;
  totalOrdersCount?: number;
  todayRevenue?: number;
  todayOrders?: number;
  staffCount?: number;
  categoriesCount?: number;
  itemsCount?: number;
  maxBranches?: number;
  isParent?: boolean;
}

export interface SuperAdminOverview {
  totalBranches: number;
  activeBranches: number;
  totalAdmins: number;
  todaySales: {
    grossRevenue: number;
    ordersCount: number;
    cashRevenue: number;
    cardRevenue: number;
    upiRevenue: number;
    averageOrderValue: number;
  };
  salesTrend: Array<{
    date: string;
    revenue: number;
    orders: number;
  }>;
  branchComparison: Array<{
    branchId: string;
    branchName: string;
    name?: string;
    address?: string;
    phone?: string;
    isActive: boolean;
    adminName?: string;
    adminEmail?: string;
    orderCount: number;
    ordersCount?: number;
    totalGrossRevenue: number;
    grossRevenue?: number;
    cashRevenue: number;
    cardRevenue: number;
    upiRevenue: number;
    averageOrderValue: number;
    aov?: number;
    revenueContributionPct: number;
    contributionPct?: number;
    todayGrossSales?: number;
    todayGrossRevenue?: number;
    todayOrdersCount?: number;
    todayOrderCount?: number;
    todayAov?: number;
    todayCashRevenue?: number;
    todayCardRevenue?: number;
    todayUpiRevenue?: number;
  }>;
  totalCompanyRevenue: number;
  totalCompanyOrders: number;
}

export interface SuperAdminAdminItem {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  createdAt: string;
  business: {
    id: string;
    name: string;
    address?: string;
    phone?: string;
    isActive: boolean;
  };
}

// SaaS Owner & Subscription Types
export interface BusinessSubscriptionSummary {
  businessId: string;
  businessName: string;
  maxBranches: number;
  currentBranches: number;
  remainingBranches: number;
  isBranchLimitReached: boolean;
  plan: string;
  status: 'ACTIVE' | 'EXPIRED' | 'PENDING_RENEWAL';
  startDate?: string;
  endDate?: string;
  daysRemaining: number;
  billingCycle: string;
  isSaasActive: boolean;
  providerContactEmail: string;
  providerContactPhone: string;
}

export interface SaaSOverviewData {
  totalBusinesses: number;
  totalBranches: number;
  activeBusinesses: number;
  activeSubscriptions: number;
  expiredSubscriptions: number;
  expiringSoonSubscriptions: number;
  totalRevenueCollected: number;
  totalPaymentsCount: number;
  expiringBusinesses: Array<{
    id: string;
    name: string;
    plan: string;
    status: 'ACTIVE' | 'EXPIRED' | 'PENDING_RENEWAL';
    subscriptionEnd?: string;
    daysRemaining: number;
    adminEmail?: string;
  }>;
  recentPayments: Array<{
    id: string;
    businessId: string;
    businessName: string;
    amount: number;
    paymentMethod: string;
    paymentStatus: string;
    paymentDate: string;
    referenceNote?: string;
    invoiceNumber?: string;
  }>;
}

export interface SaaSBusinessItem {
  maxStaff: number | null;
  maxTables: number | null;
  tableCount: number;
  staffCount: number;
  id: string;
  name: string;
  address?: string;
  phone?: string;
  gstin?: string;
  isActive: boolean;
  isSaasActive: boolean;
  maxBranches: number;
  currentBranches: number;
  isLimitReached: boolean;
  subscriptionPlan: string;
  subscriptionStatus: 'ACTIVE' | 'EXPIRED' | 'PENDING_RENEWAL';
  subscriptionStart?: string;
  subscriptionEnd?: string;
  daysRemaining: number;
  billingCycle: string;
  providerContactEmail: string;
  providerContactPhone: string;
  saasNotes?: string;
  createdAt: string;
  ownerAdmin?: {
    id: string;
    name: string;
    email: string;
    isActive: boolean;
  };
  branches: Array<{
    maxStaff: number | null;
    maxTables: number | null;
    tableCount: number;
    staffCount: number;
    id: string;
    name: string;
    address?: string;
    phone?: string;
    isActive: boolean;
    isSaasActive?: boolean;
    tokenPrefix?: string;
    createdAt: string;
  }>;
}

export interface SaaSPaymentRecord {
  id: string;
  businessId: string;
  businessName: string;
  amount: number;
  currency: string;
  paymentMethod: string;
  paymentStatus: string;
  paymentDate: string;
  periodStart: string;
  periodEnd: string;
  invoiceNumber?: string;
  referenceNote?: string;
  recordedBy?: string;
}

export interface SaaSNotificationItem {
  businessId: string;
  businessName: string;
  plan: string;
  type: 'EXPIRED' | 'EXPIRING_SOON';
  severity: 'critical' | 'warning';
  daysRemaining: number;
  expiryDate?: string;
  message: string;
  adminEmail?: string;
}
