# ShopSphere Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Store Ownership & Master Gate**: Every subcollection (`/categories`, `/products`, `/customers`, `/orders`, `/payments`, `/stockLogs`) lives under `/stores/{storeId}` and requires the parent `/stores/{storeId}` document to exist (or be created atomically in the same batch via `existsAfter`) and `storeId == request.auth.uid` (or bootstrapped super admin).
2. **Email Verification Mandate**: All standard read and write operations require `request.auth != null && request.auth.token.email_verified == true`.
3. **PII Isolation**: Customer records (`email`, `phone`, `address`) and admin profiles are readable and writable ONLY by the owning store admin (`storeId == request.auth.uid`) or verified bootstrapped admin. No cross-tenant reads or blanket `isSignedIn()` reads exist anywhere.
4. **Validation Blueprints & Anti-Update-Gap**: Every `create` and `update` invokes its standalone `isValid[Entity]()` helper enforcing exact `keys().hasAll(...)` and `keys().hasOnly(...)`, type safety, string `.size()` bounds, numeric range bounds (`price >= 0`, `stock >= 0`), and regex IDs.
5. **Immutable Audit & Ownership Fields**: `id`, `ownerId`, `createdAt` cannot be modified after creation. `createdAt == request.time` on create; `updatedAt == request.time` on update.
6. **Terminal State Protection**: Cancelled/Delivered orders cannot be edited into negative amounts or re-opened by non-admin updates; stock logs are immutable append-only audit records (`allow update: if false`).

## 2. The "Dirty Dozen" Malicious Payloads
1. **Cross-Tenant Store Hijack**: User B attempts to read or list `/stores/userA/customers`. -> `PERMISSION_DENIED` (`storeId != request.auth.uid`).
2. **Identity Spoofing on Create**: User A tries to create a product under `/stores/userA/products/p1` with `ownerId: "userB"`. -> `PERMISSION_DENIED` (`data.ownerId == request.auth.uid`).
3. **Shadow Field Injection**: User A creates a category with an extra ghost key `isFeaturedGlobal: true`. -> `PERMISSION_DENIED` (`keys().hasOnly(...)`).
4. **Self-Assigned Super Admin**: New user tries to write `/admins/{uid}` with `role: "super_admin"`. -> `PERMISSION_DENIED` (`role == 'admin'` unless bootstrapped admin).
5. **Unverified Email Bypass**: User with `email_verified: false` attempts to create a product. -> `PERMISSION_DENIED` (`email_verified == true`).
6. **Oversized ID Poisoning**: User attempts to write `/stores/{uid}/products/{200-char-id}`. -> `PERMISSION_DENIED` (`isValidId()`).
7. **Negative Stock / Price Tampering**: User submits a product with `price: -500` or `stock: -10`. -> `PERMISSION_DENIED` (`price >= 0`, `stock >= 0`).
8. **Fake Server Timestamp**: User submits `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`. -> `PERMISSION_DENIED` (`createdAt == request.time`).
9. **Immutable Field Mutation**: User updates an order and attempts to change `orderNumber` or `ownerId` or `createdAt`. -> `PERMISSION_DENIED` (`affectedKeys().hasOnly(...)` + equality checks).
10. **Blanket List Query Scraping**: User runs `collectionGroup('customers')` or lists `/stores/otherUid/orders`. -> `PERMISSION_DENIED` (`resource.data.ownerId == request.auth.uid`).
11. **Unbounded Array / Payload Exhaustion**: User submits an order with 100 items or an invalid item map without `productId`. -> `PERMISSION_DENIED` (`items.size() <= 30`, `items[0]` validation).
12. **Stock Log Tampering**: User attempts to `update` an existing `/stores/{uid}/stockLogs/{logId}` entry to falsify audit history. -> `PERMISSION_DENIED` (`allow update: if false`).
