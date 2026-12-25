export type ProductStatus = 'Active' | 'Inactive';

export type OrderStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Processing'
  | 'Shipped'
  | 'Delivered'
  | 'Cancelled';

export type PaymentMethod =
  | 'UPI'
  | 'Cash on Delivery'
  | 'Credit Card'
  | 'Debit Card'
  | 'Net Banking';

export type PaymentStatus = 'Pending' | 'Paid' | 'Failed' | 'Refunded';

export type DiscountType = 'flat' | 'percent';

export type StockEventType =
  | 'initial'
  | 'restock'
  | 'adjustment'
  | 'damage'
  | 'order_deduction'
  | 'order_cancellation';

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: 'Administrator' | 'Store Manager';
  createdAt: string;
  avatarUrl?: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  colorHex: string;
  createdAt: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  categoryId: string;
  brand: string;
  description: string;
  price: number;
  discountPrice: number | null;
  stock: number;
  lowStockThreshold: number;
  status: ProductStatus;
  imageUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  customerCode: string;
  fullName: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  address: string;
  registrationDate: string;
  isFictional: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface OrderItem {
  productId: string;
  productName: string;
  sku: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface OrderTimelineEntry {
  status: OrderStatus;
  timestamp: string;
  note: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  items: OrderItem[];
  subtotal: number;
  discountType: DiscountType;
  discountValue: number;
  discountAmount: number;
  finalAmount: number;
  status: OrderStatus;
  stockDeducted: boolean;
  paymentMethod: PaymentMethod;
  shippingAddress: string;
  notes: string;
  orderDate: string;
  timeline: OrderTimelineEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface Payment {
  id: string;
  paymentCode: string;
  orderId: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  method: PaymentMethod;
  amount: number;
  status: PaymentStatus;
  paymentDate: string;
  referenceNote: string;
  isSimulated: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StockHistoryEntry {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  type: StockEventType;
  previousStock: number;
  newStock: number;
  delta: number;
  reason: string;
  referenceOrderNumber?: string;
  actor: string;
  createdAt: string;
}

export interface StoreBootstrapData {
  categories: Category[];
  products: Product[];
  customers: Customer[];
  orders: Order[];
  payments: Payment[];
  stockHistory: StockHistoryEntry[];
}

export type AppSection =
  | 'dashboard'
  | 'products'
  | 'categories'
  | 'customers'
  | 'orders'
  | 'inventory'
  | 'payments'
  | 'reports';

export const ORDER_STATUS_SEQUENCE: OrderStatus[] = [
  'Pending',
  'Confirmed',
  'Processing',
  'Shipped',
  'Delivered',
];

export const PAYMENT_METHODS: PaymentMethod[] = [
  'UPI',
  'Cash on Delivery',
  'Credit Card',
  'Debit Card',
  'Net Banking',
];

export const PAYMENT_STATUSES: PaymentStatus[] = ['Pending', 'Paid', 'Failed', 'Refunded'];
