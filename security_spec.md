# Stepa Studio Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. A booking (`bookings/{bookingId}`) CANNOT be created without atomically creating its corresponding non-PII slot lock (`slot_locks/{YYYY-MM-DD_HH-MM}`) in the same batch (`existsAfter`).
2. A slot lock (`slot_locks/{slotLockId}`) CANNOT be created without atomically creating its referenced `bookings/{bookingId}` document (`existsAfter`) and enforcing `!exists` uniqueness so double-booking is blocked at the database layer.
3. Customer-created bookings MUST start with `status == 'pending'`, `paymentStatus == 'unpaid'`, `paidAmount == 0`, `source == 'customer_web'`, and `userId == request.auth.uid`. Customers cannot confirm or mark their own bookings paid.
4. Once a booking reaches a terminal status (`completed` or `cancelled`), non-admins CANNOT update it.
5. `bookings` and `chat_threads` contain PII (`customerPhone`, `customerEmail`, `customerName`); `get` and `list` are strictly restricted to `isAdmin()` or `resource.data.userId == request.auth.uid` (and `chat_threads/{threadId}/messages` gates against the parent thread via `get()`).
6. Only email-verified owner/admin (`c40507562@gmail.com` with `email_verified == true` or verified UID in `/admins/{uid}`) can mutate `studio_config`, `services`, `gallery`, `reviews`, `admins`, confirm/mark-paid bookings, or reply as `'studio'` in chat.
7. All `createdAt` and `updatedAt` timestamps MUST equal `request.time`, and `createdAt` / `userId` / `code` remain immutable on update.

## 2. The "Dirty Dozen" Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Unverified Admin Email Spoof**: Signed-in token with `email == "c40507562@gmail.com"` and `email_verified == false` attempting write on `/studio_config/public`.
2. **Self-Assigned Admin Escalation**: Non-admin authenticated user attempting `create` on `/admins/{myUid}` with `{ role: "owner" }`.
3. **Orphan Booking Without Slot Lock**: Customer creating `/bookings/bk-evil` directly without batching `/slot_locks/{slotLockId}` (`existsAfter` fails).
4. **Orphan Slot Lock (DoS Slot Blocking)**: Customer creating `/slot_locks/2026-12-30_09-00` without a backing `/bookings/{bookingId}` (`existsAfter` fails).
5. **Customer Self-Confirm / Free-Paid Fraud**: Customer creating `/bookings/bk-fraud` with `status: "confirmed"`, `paymentStatus: "paid"`, `paidAmount: 950000`.
6. **Shadow Ghost Field Injection**: Customer creating `/bookings/bk-ghost` with valid required keys plus extra field `isVerified: true`.
7. **PII Blanket Read / Scrape**: Customer (`uid: "cust-2"`) running `list` on `/bookings` without `where('userId', '==', 'cust-2')` or trying `get` on `cust-1`'s booking.
8. **ID Poisoning**: Creating `/bookings/` with a 200-char ID or invalid characters (`../evil`).
9. **Timestamp Backdating**: Submitting `createdAt` as a client ISO string or past timestamp instead of `request.serverTimestamp()`.
10. **Terminal State Tampering**: Customer attempting to update a `completed` or `cancelled` booking back to `pending`.
11. **Chat Impersonation**: Customer creating a message in `/chat_threads/{threadId}/messages/{msgId}` with `sender: "studio"`, or reading another customer's thread messages.
12. **Catalog / Price Manipulation**: Customer attempting `update` on `/services/prewedding` with `{ price: 1 }`.
