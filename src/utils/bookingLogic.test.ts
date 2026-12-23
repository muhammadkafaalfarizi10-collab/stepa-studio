import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBookingsCsv,
  calculateAddOnTotal,
  calculateBookingTotal,
  calculateTimeEnd,
  computeDpAmount,
  computeStudioKpis,
  filterBookings,
  formatDateIndo,
  formatDurationLabel,
  formatRupiah,
  getBookedSlotsForDate,
  getCalendarDays,
  getPaymentStatusLabel,
  getRatingDistribution,
  isStudioClosedOnDate,
  mergeBlockedSlotsForDate,
  normalizePhoneToWa,
  resolveInitialBookingState,
  validateCustomerForm,
} from './bookingLogic';
import type { AddOnItem, Booking, CustomerReview, OperatingDay } from '../types/studio';

const sampleAddOns: AddOnItem[] = [
  { id: 'lighting', name: 'Set Lighting Tambahan', price: 250000, unit: 'sesi' },
  { id: 'mua', name: 'Makeup Artist', price: 500000, unit: 'orang' },
];

const sampleBookings: Booking[] = [
  {
    id: 'b1',
    code: 'STP-1223101',
    serviceId: 'portrait',
    serviceName: 'Sesi Potret Editorial',
    customerName: 'Nadia Larasati',
    customerPhone: '081298765432',
    customerEmail: 'nadia@contoh.id',
    date: '2026-12-23',
    timeSlot: '09:00',
    durationHours: 2,
    guests: 3,
    addOnIds: ['lighting'],
    addOnTotal: 250000,
    basePrice: 850000,
    totalPrice: 1100000,
    paidAmount: 1100000,
    paymentPlan: 'full',
    paymentMethod: 'qris',
    paymentStatus: 'paid',
    status: 'confirmed',
    notes: '',
    createdAt: '2026-12-22T09:00:00Z',
  },
  {
    id: 'b2',
    code: 'STP-1223102',
    serviceId: 'podcast',
    serviceName: 'Rekaman Podcast & Video',
    customerName: 'Budi Santoso',
    customerPhone: '081344556677',
    customerEmail: 'budi@contoh.id',
    date: '2026-12-23',
    timeSlot: '13:00',
    durationHours: 2,
    guests: 2,
    addOnIds: [],
    addOnTotal: 0,
    basePrice: 950000,
    totalPrice: 950000,
    paidAmount: 475000,
    paymentPlan: 'dp',
    paymentMethod: 'bank_transfer',
    paymentStatus: 'dp_paid',
    status: 'pending',
    notes: '',
    createdAt: '2026-12-22T10:00:00Z',
  },
  {
    id: 'b3',
    code: 'STP-1223103',
    serviceId: 'product',
    serviceName: 'Foto Produk Komersial',
    customerName: 'Siti Rahma',
    customerPhone: '085611223344',
    customerEmail: 'siti@contoh.id',
    date: '2026-12-23',
    timeSlot: '15:00',
    durationHours: 3,
    guests: 4,
    addOnIds: [],
    addOnTotal: 0,
    basePrice: 1200000,
    totalPrice: 1200000,
    paidAmount: 0,
    paymentPlan: 'full',
    paymentMethod: 'studio',
    paymentStatus: 'unpaid',
    status: 'cancelled',
    notes: '',
    createdAt: '2026-12-21T08:00:00Z',
  },
];

const sampleReviews: CustomerReview[] = [
  { id: 'r1', customerName: 'Nadia', role: 'Brand Lead', serviceName: 'Potret', rating: 5, comment: 'Bagus', date: '2026-12-20' },
  { id: 'r2', customerName: 'Arif', role: 'Founder', serviceName: 'Produk', rating: 4, comment: 'Rapi', date: '2026-12-18' },
];

test('formatRupiah formats Indonesian currency cleanly', () => {
  assert.equal(formatRupiah(850000), 'Rp 850.000');
  assert.equal(formatRupiah(0), 'Rp 0');
});

test('formatDateIndo renders localized Indonesian date strings', () => {
  assert.equal(formatDateIndo('2026-12-23'), '23 Desember 2026');
  assert.equal(formatDateIndo('2026-12-23', true), 'Rabu, 23 Desember 2026');
});

test('calculateTimeEnd adds hours properly', () => {
  assert.equal(calculateTimeEnd('09:00', 2), '11:00');
  assert.equal(calculateTimeEnd('17:00', 3), '20:00');
});

test('calculateAddOnTotal and calculateBookingTotal handle full and DP plans', () => {
  const addOnTotal = calculateAddOnTotal(['lighting', 'mua'], sampleAddOns);
  assert.equal(addOnTotal, 750000);

  const full = calculateBookingTotal(850000, addOnTotal, 'full');
  assert.equal(full.totalPrice, 1600000);
  assert.equal(full.dueNow, 1600000);
  assert.equal(full.remaining, 0);

  const dp = calculateBookingTotal(850000, addOnTotal, 'dp');
  assert.equal(dp.totalPrice, 1600000);
  assert.equal(dp.dueNow, 800000);
  assert.equal(dp.remaining, 800000);
});

test('getBookedSlotsForDate excludes cancelled bookings', () => {
  const slots = getBookedSlotsForDate(sampleBookings, '2026-12-23');
  assert.deepEqual(slots, ['09:00', '13:00']);
});

test('mergeBlockedSlotsForDate merges public slotLocks and respects excludeBookingId', () => {
  const slots = mergeBlockedSlotsForDate(
    '2026-12-23',
    sampleBookings,
    [
      { date: '2026-12-23', timeSlot: '11:00', active: true, bookingId: 'bk-other' },
      { date: '2026-12-23', timeSlot: '17:00', active: false, bookingId: 'bk-free' },
    ],
    'b1',
  );
  assert.deepEqual(slots.sort(), ['11:00', '13:00']);
});

test('getCalendarDays returns multiple of 7 cells for December 2026', () => {
  const days = getCalendarDays(2026, 11);
  assert.equal(days.length % 7, 0);
  const nonNull = days.filter(Boolean);
  assert.equal(nonNull.length, 31);
});

test('validateCustomerForm catches invalid Indonesian phone and email', () => {
  const bad = validateCustomerForm({
    customerName: 'AB',
    customerPhone: '12345',
    customerEmail: 'bukan-email',
    guests: 0,
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.customerName);
  assert.ok(bad.errors.customerPhone);
  assert.ok(bad.errors.customerEmail);
  assert.ok(bad.errors.guests);

  const goodWithEmail = validateCustomerForm({
    customerName: 'Rina Wijaya',
    customerPhone: '081234567890',
    customerEmail: 'rina@stepastudio.id',
    guests: 4,
  });
  assert.equal(goodWithEmail.valid, true);
  assert.deepEqual(goodWithEmail.errors, {});

  const goodWithoutEmail = validateCustomerForm({
    customerName: 'Siti Aminah',
    customerPhone: '082221155822',
    customerEmail: '',
    guests: 2,
  });
  assert.equal(goodWithoutEmail.valid, true);
  assert.deepEqual(goodWithoutEmail.errors, {});
});

test('computeDpAmount and resolveInitialBookingState calculate initial owner booking state', () => {
  assert.equal(computeDpAmount(950000, 50), 475000);
  assert.deepEqual(resolveInitialBookingState('unpaid', 950000, 50), {
    paidAmount: 0,
    paymentStatus: 'unpaid',
    paymentPlan: 'dp',
    status: 'pending',
  });
  assert.deepEqual(resolveInitialBookingState('dp_paid', 950000, 50), {
    paidAmount: 475000,
    paymentStatus: 'dp_paid',
    paymentPlan: 'dp',
    status: 'confirmed',
  });
  assert.deepEqual(resolveInitialBookingState('paid', 950000, 50), {
    paidAmount: 950000,
    paymentStatus: 'paid',
    paymentPlan: 'full',
    status: 'confirmed',
  });
  assert.equal(getPaymentStatusLabel('dp_paid', 40), 'DP 40%');
});

test('computeStudioKpis and rating distribution compute accurately', () => {
  const kpis = computeStudioKpis(sampleBookings, sampleReviews, '2026-12-23');
  assert.equal(kpis.totalRevenue, 1575000);
  assert.equal(kpis.pendingRevenue, 475000);
  assert.equal(kpis.activeBookings, 2);
  assert.equal(kpis.upcomingTodayCount, 2);
  assert.equal(kpis.averageRating, 4.5);

  const dist = getRatingDistribution(sampleReviews);
  assert.equal(dist[0].star, 5);
  assert.equal(dist[0].percent, 50);
  assert.equal(dist[1].star, 4);
  assert.equal(dist[1].percent, 50);
});

test('filterBookings matches search query and status', () => {
  assert.equal(filterBookings(sampleBookings, { query: 'nadia', status: 'all' }).length, 1);
  assert.equal(filterBookings(sampleBookings, { query: '', status: 'cancelled' }).length, 1);
  assert.equal(filterBookings(sampleBookings, { query: 'podcast', status: 'confirmed' }).length, 0);
});

test('formatDurationLabel and calculateTimeEnd support 30-minute sessions', () => {
  assert.equal(formatDurationLabel(0.5), '30 menit');
  assert.equal(formatDurationLabel(2), '2 jam');
  assert.equal(calculateTimeEnd('15:00', 0.5), '15:30');
  assert.equal(calculateTimeEnd('11:30', 1.5), '13:00');
});

test('calculateBookingTotal honors custom DP percentage', () => {
  const custom = calculateBookingTotal(1000000, 0, 'dp', 30);
  assert.equal(custom.dueNow, 300000);
  assert.equal(custom.remaining, 700000);
});

test('isStudioClosedOnDate detects closed weekday properly', () => {
  const hours: OperatingDay[] = [
    { dayIndex: 3, dayName: 'Rabu', isOpen: true, openTime: '09:00', closeTime: '20:00' },
    { dayIndex: 4, dayName: 'Kamis', isOpen: false, openTime: '09:00', closeTime: '20:00' },
  ];
  assert.equal(isStudioClosedOnDate('2026-12-23', hours), false); // Wednesday
  assert.equal(isStudioClosedOnDate('2026-12-24', hours), true); // Thursday
});

test('normalizePhoneToWa and buildBookingsCsv work safely', () => {
  assert.equal(normalizePhoneToWa('0822-2115-5822'), '6282221155822');
  assert.equal(normalizePhoneToWa('+62 812-3456-7890'), '6281234567890');

  const csv = buildBookingsCsv([
    { ...sampleBookings[0], notes: '=SUM(A1:A2)' },
  ]);
  assert.ok(csv.includes('STP-1223101'));
  assert.ok(csv.includes("'=SUM(A1:A2)"));
});

