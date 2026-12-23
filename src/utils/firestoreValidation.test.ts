import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSlotLockId,
  sanitizeBookingForFirestore,
  sanitizeFirestoreId,
  validateBookingCreationInvariants,
} from './firestoreValidation';
import type { Booking } from '../types/studio';

function makeSampleBooking(overrides: Partial<Booking> = {}): Booking {
  return {
    id: 'bk-test-1',
    code: 'STP-1223901',
    serviceId: 'prewedding',
    serviceName: 'Prewedding Studio',
    customerName: 'Rina & Budi',
    customerPhone: '081234567890',
    customerEmail: '',
    date: '2026-12-25',
    timeSlot: '09:00',
    durationHours: 2,
    guests: 2,
    addOnIds: ['attire'],
    addOnTotal: 350000,
    basePrice: 950000,
    totalPrice: 1300000,
    paidAmount: 0,
    paymentPlan: 'dp',
    paymentMethod: 'qris',
    paymentStatus: 'unpaid',
    status: 'pending',
    source: 'customer_web',
    notes: 'Mohon siapkan spotlight.',
    createdAt: '2026-12-23T10:00:00.000Z',
    ...overrides,
  };
}

test('buildSlotLockId creates canonical YYYY-MM-DD_HH-MM keys and rejects malformed inputs', () => {
  assert.equal(buildSlotLockId('2026-12-25', '09:00'), '2026-12-25_09-00');
  assert.throws(() => buildSlotLockId('25-12-2026', '09:00'));
  assert.throws(() => buildSlotLockId('2026-12-25', '9:00'));
});

test('sanitizeFirestoreId strips path traversal and unsafe characters', () => {
  assert.equal(sanitizeFirestoreId('../evil/path', 'bk'), '---evil-path');
  assert.match(sanitizeFirestoreId('a'.repeat(300), 'bk'), /^a{128}$/);
});

test('non-admin customer booking sanitization forces pending & unpaid invariants (blocks free-paid fraud)', () => {
  const malicious = makeSampleBooking({
    status: 'confirmed',
    paymentStatus: 'paid',
    paidAmount: 1300000,
    source: 'owner_panel',
  });
  const sanitized = sanitizeBookingForFirestore(malicious, 'cust-uid-1', false);
  assert.equal(sanitized.status, 'pending');
  assert.equal(sanitized.paymentStatus, 'unpaid');
  assert.equal(sanitized.paidAmount, 0);
  assert.equal(sanitized.source, 'customer_web');

  const check = validateBookingCreationInvariants(sanitized, 'cust-uid-1', false);
  assert.equal(check.valid, true);
});

test('owner booking preserves DP/lunas status and owner_panel source within bounds', () => {
  const ownerBooking = makeSampleBooking({
    status: 'confirmed',
    paymentStatus: 'dp_paid',
    paidAmount: 650000,
    source: 'owner_panel',
  });
  const sanitized = sanitizeBookingForFirestore(ownerBooking, 'owner-uid-1', true);
  assert.equal(sanitized.status, 'confirmed');
  assert.equal(sanitized.paymentStatus, 'dp_paid');
  assert.equal(sanitized.paidAmount, 650000);
  assert.equal(sanitized.source, 'owner_panel');

  const check = validateBookingCreationInvariants(sanitized, 'owner-uid-1', true);
  assert.equal(check.valid, true);
});

test('validateBookingCreationInvariants rejects identity spoofing across UIDs', () => {
  const sanitized = sanitizeBookingForFirestore(makeSampleBooking({ userId: 'victim-uid' }), 'cust-uid-2', false);
  const check = validateBookingCreationInvariants(sanitized, 'cust-uid-2', false);
  assert.equal(check.valid, false);
});
