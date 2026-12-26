export type UserRole =
  | 'Akun Server'
  | 'Komisaris'
  | 'Direktur Utama'
  | 'Admin'
  | 'Karyawan';

export type OrderStatus = 'Lunas' | 'Sebagian' | 'Menunggu' | 'Jatuh Tempo' | 'Draft';

export type ReceiptStatus = 'Lunas' | 'Sebagian' | 'Menunggu Verifikasi';

export interface MenuLabels {
  dashboard: string;
  orders: string;
  finance: string;
  profitShare?: string;
  employees: string;
  audit: string;
  settings: string;
}

export interface CompanySettings {
  companyName: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  npwp: string;
  bankAccount: string;
  city?: string;
  authorizedSigner?: string;
  authorizedTitle?: string;
  invoicePrefix?: string;
  receiptPrefix?: string;
  logo: string;
  stampImage?: string;
  signatureImage?: string;
  materaiImage?: string;
  monthlyTarget: number;
  taxRateDefault: number;
  menus: MenuLabels;
}

export interface Employee {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  position: string;
  department: string;
  parentId: string;
  isServerAccount: boolean;
  phone: string;
  status: 'Aktif' | 'Nonaktif';
  hasPassword?: boolean;
}

export interface OrderItem {
  code?: string;
  desc: string;
  unit?: string;
  qty: number;
  price: number;
  discountPct?: number;
}

export interface Order {
  id: string;
  invoiceNumber: string;
  receiptNumber: string;
  workId?: string;
  date: string;
  dueDate: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  customerAddress?: string;
  customerNpwp?: string;
  notes?: string;
  items: OrderItem[];
  serviceItems?: OrderItem[];
  goodsSubtotal?: number;
  serviceSubtotal?: number;
  subtotal: number;
  extraDiscount?: number;
  dpp?: number;
  taxRate: number;
  tax: number;
  total: number;
  paidAmount: number;
  status: OrderStatus;
  paymentMethod: string;
  includeStamp?: boolean;
  includeSignature?: boolean;
  createdBy: string;
}

export interface Receipt {
  id: string;
  receiptNumber: string;
  date: string;
  paidDate: string;
  customerName: string;
  customerPhone?: string;
  customerEmail?: string;
  customerAddress?: string;
  receivedFrom: string;
  purpose: string;
  notes?: string;
  amount: number;
  paymentMethod: string;
  invoiceRef?: string;
  status: ReceiptStatus;
  receivedBy: string;
  includeStamp?: boolean;
  includeSignature?: boolean;
  includeMaterai?: boolean;
  materaiImage?: string;
  createdBy: string;
}

export interface Expense {
  id: string;
  date: string;
  category: string;
  desc: string;
  amount: number;
  proofImage?: string;
  proofName?: string;
  proofMimeType?: string;
  createdBy: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  user: string;
  role: string;
  action: string;
  detail: string;
  category?: string;
}

export interface PublicInfo {
  companyName: string;
  tagline: string;
  logo: string;
  needsSetup: boolean;
  defaultServerEmail: string;
  settingsUpdatedAt?: number;
  dataVersion?: number;
  shareUrl?: string;
}

export type ProfitShareRecipient = 'Komisaris' | 'Direksi';

export interface ProfitShareWithdrawal {
  id: string;
  date: string;
  recipient: ProfitShareRecipient;
  recipientName: string;
  amount: number;
  method: string;
  referenceNo?: string;
  notes?: string;
  createdBy: string;
  createdAt: number;
}

export interface ProfitShareConfig {
  komisarisPct: number;
  direksiPct: number;
  kasPerusahaanPct: number;
  operasionalPct: number;
  updatedAt?: number;
  updatedBy?: string;
}

export const DEFAULT_PROFIT_SHARE: ProfitShareConfig = {
  komisarisPct: 30,
  direksiPct: 30,
  kasPerusahaanPct: 30,
  operasionalPct: 10,
};

export interface BootstrapData {
  user: Employee;
  settings: CompanySettings;
  settingsUpdatedAt?: number;
  settingsSig?: string;
  employees: Employee[];
  employeesUpdatedAt?: number;
  employeesSig?: string;
  deletedEmployeeIds?: string[];
  orders: Order[];
  receipts: Receipt[];
  expenses: Expense[];
  recordsUpdatedAt?: number;
  recordsSig?: string;
  deletedOrderIds?: string[];
  deletedReceiptIds?: string[];
  deletedExpenseIds?: string[];
  auditLogs: AuditLog[];
  usedInvoiceNumbers?: string[];
  usedReceiptNumbers?: string[];
  profitShare?: ProfitShareConfig;
  profitShareUpdatedAt?: number;
  profitShareSig?: string;
  profitShareWithdrawals?: ProfitShareWithdrawal[];
  profitShareWithdrawalsUpdatedAt?: number;
  deletedProfitShareWithdrawalIds?: string[];
}

export type TabKey =
  | 'dashboard'
  | 'orders'
  | 'finance'
  | 'profit-share'
  | 'employees'
  | 'audit'
  | 'settings';
