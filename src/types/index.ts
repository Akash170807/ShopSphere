import type { Timestamp } from 'firebase/firestore';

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

export type PaymentStatus = 'Paid' | 'Pending' | 'Refunded' | 'Failed';

export type ProductStatus = 'Active' | 'Inactive';

export type NavSection =
  | 'dashboard'
  | 'products'
  | 'categories'
  | 'customers'
  | 'orders'
  | 'inventory'
  | 'payments'
  | 'reports';

export interface AdminProfile {
  uid: string;
  fullName: string;
  email: string;
  role: 'admin' | 'super_admin';
  avatarUrl: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StoreWorkspace {
  ownerId: string;
  storeName: string;
  currency: string;
  seeded: boolean;
  lowStockThreshold: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Category {
  id: string;
  ownerId: string;
  name: string;
  slug: string;
  description: string;
  colorToken: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Product {
  id: string;
  ownerId: string;
  sku: string;
  name: string;
  categoryId: string;
  categoryName: string;
  brand: string;
  description: string;
  price: number;
  discountPrice: number;
  stock: number;
  lowStockThreshold: number;
  status: ProductStatus;
  imageUrl: string;
  soldCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Customer {
  id: string;
  ownerId: string;
  customerCode: string;
  fullName: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  address: string;
  registrationDate: string;
  isFictionalSample: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface OrderItem {
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface OrderTimelineEvent {
  status: string;
  timestamp: string;
  note: string;
}

export interface Order {
  id: string;
  ownerId: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerCity: string;
  items: OrderItem[];
  subtotal: number;
  discountAmount: number;
  finalAmount: number;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  stockDeducted: boolean;
  orderDate: string;
  notes: string;
  timeline: OrderTimelineEvent[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Payment {
  id: string;
  ownerId: string;
  paymentCode: string;
  orderId: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  method: PaymentMethod;
  amount: number;
  paymentDate: string;
  status: PaymentStatus;
  referenceNote: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StockLog {
  id: string;
  ownerId: string;
  productId: string;
  productName: string;
  sku: string;
  changeAmount: number;
  previousStock: number;
  newStock: number;
  reason: string;
  orderId: string;
  loggedAt: string;
  createdAt?: Timestamp;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  description?: string;
}
