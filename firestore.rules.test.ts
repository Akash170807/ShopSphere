/**
 * ShopSphere Dirty Dozen Security Rule Verification Matrix
 * Documents expected PERMISSION_DENIED outcomes for adversarial payloads.
 */
export interface SecurityTestCase {
  id: string;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 'DD-01',
    name: 'Cross-Tenant Store Customer Read',
    path: '/stores/user_a/customers/cust_1',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    name: 'Identity Spoofing on Product Create',
    path: '/stores/user_a/products/prod_spoof',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'prod_spoof', ownerId: 'user_b', name: 'Spoof Item' },
  },
  {
    id: 'DD-03',
    name: 'Shadow Field Injection on Category',
    path: '/stores/user_a/categories/cat_shadow',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'cat_shadow', ownerId: 'user_a', name: 'Test', isFeaturedGlobal: true },
  },
  {
    id: 'DD-04',
    name: 'Self-Assigned Super Admin Escalation',
    path: '/admins/user_b',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'user_b', role: 'super_admin' },
  },
  {
    id: 'DD-05',
    name: 'Unverified Email Write Attempt',
    path: '/stores/unverified_uid/products/prod_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    name: 'Oversized Document ID Poisoning',
    path: `/stores/user_a/products/${'x'.repeat(200)}`,
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    name: 'Negative Price or Negative Stock Tampering',
    path: '/stores/user_a/products/prod_neg',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'prod_neg', ownerId: 'user_a', price: -500, stock: -10 },
  },
  {
    id: 'DD-08',
    name: 'Spoofed Client Timestamp on Create',
    path: '/stores/user_a/categories/cat_time',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'cat_time', createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 'DD-09',
    name: 'Immutable Order Number Mutation',
    path: '/stores/user_a/orders/ord_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { orderNumber: 'ORD-TAMPERED' },
  },
  {
    id: 'DD-10',
    name: 'Unscoped Customer List Scraping',
    path: '/stores/user_a/customers',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    name: 'Oversized Order Line-Item Array',
    path: '/stores/user_a/orders/ord_huge',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { items: Array.from({ length: 100 }, () => ({ productId: 'p1' })) },
  },
  {
    id: 'DD-12',
    name: 'Stock Log Audit Tampering',
    path: '/stores/user_a/stockLogs/log_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { changeAmount: 9999 },
  },
];
