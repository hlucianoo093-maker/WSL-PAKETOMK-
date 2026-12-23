# PakoFlow WMS — Security Specification

## 1. Data Invariants
1. **Strict Tenant Isolation**: Every document in `clients`, `products`, `orders`, `stockMovements`, `manifests`, and `invoices` requires an immutable `ownerId` matching `request.auth.uid` (or verified admin).
2. **PII Isolation**: User profiles in `users/{userId}` are readable and writable only by the owner (`userId == request.auth.uid`) or verified admin.
3. **Role Protection**: Users cannot self-assign `role: 'admin'` during creation or update.
4. **Master Gate for Order Line Items**: Access to `/orders/{orderId}/items/{itemId}` strictly validates ownership on the parent `/orders/{orderId}` document via `get()` (or `getAfter()` for atomic batch creation).
5. **Immutable Audit Logs**: `stockMovements` and `manifests` are append-only (`allow update, delete: if isAdmin();`).
6. **Terminal State Locking**: Orders with `status` in `['shipped', 'cancelled']` and invoices with `status == 'paid'` cannot be modified by non-admin operators.
7. **Temporal Integrity**: All `createdAt` fields must equal `request.time` on creation and remain immutable; `updatedAt` must equal `request.time` on update.
8. **Size & Type Hardening**: Every string field enforces `.size()` bounds; every document ID matches `^[a-zA-Z0-9_\-]+$` (max 128 chars).

## 2. Dirty Dozen Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. **Identity Spoofing (Client)**: Create `/clients/c1` with `ownerId: "victim-uid"`.
2. **Self-Assigned Admin**: Create `/users/u1` with `role: "admin"` as non-admin user.
3. **Shadow Field Injection**: Create `/clients/c1` with extra unexpected field `isVerified: true`.
4. **Blanket List Scraping**: Query `/orders` without `where('ownerId', '==', uid)`.
5. **ID Poisoning**: Create `/products/` with 200-char ID or illegal spaces/symbols.
6. **Negative Stock Tampering**: Update `/products/p1` with `stockQty: -50` or string `"10"`.
7. **Terminal State Bypass**: Update an order whose existing `status` is `'shipped'` back to `'new'`.
8. **Paid Invoice Tampering**: Update an invoice whose existing `status` is `'paid'` to alter `totalAmount`.
9. **Audit Log Erasure**: Delete a document in `/stockMovements/m1` as non-admin.
10. **Client Timestamp Forgery**: Create `/orders/o1` with a past client timestamp instead of `serverTimestamp()`.
11. **Orphan Order Item**: Create `/orders/fake-order/items/i1` where parent order belongs to another user or does not exist.
12. **Unverified Admin Spoof**: Token has email matching admin with `email_verified: false`.
