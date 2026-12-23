import assert from 'node:assert/strict';
import test from 'node:test';
import { createSeedSettings } from '../data/seedData';
import { validateStudioBackupPayload } from './backupValidation';

test('validateStudioBackupPayload rejects invalid top-level payloads', () => {
  const settings = createSeedSettings();
  assert.equal(validateStudioBackupPayload(null, settings).ok, false);
  assert.equal(validateStudioBackupPayload([], settings).ok, false);
  assert.equal(validateStudioBackupPayload({ foo: 'bar' }, settings).ok, false);
});

test('validateStudioBackupPayload sanitizes unsafe URLs and preserves valid owner bookings', () => {
  const defaults = createSeedSettings();
  const res = validateStudioBackupPayload(
    {
      settings: {
        ...defaults,
        mapsUrl: 'javascript:alert(1)',
        dpPercent: 35,
      },
      bookings: [
        {
          id: 'bk-1',
          code: 'STP-0101',
          customerName: 'Ayu',
          customerPhone: '081234567890',
          date: '2026-12-23',
          timeSlot: '09:00',
          totalPrice: 500000,
          paidAmount: 250000,
          paymentStatus: 'dp_paid',
          status: 'confirmed',
        },
        {
          id: 'bad-row',
          code: 'STP-BAD',
          customerName: 'NoDate',
          date: 'invalid',
        },
      ],
      gallery: [
        {
          id: 'g-1',
          title: 'XSS SVG',
          imageUrl: 'data:image/svg+xml;base64,PHN2Zz8+',
        },
        {
          id: 'g-2',
          title: 'Valid Photo',
          imageUrl: '/src/assets/images/stepa_prewedding_1798024240062.jpg',
        },
      ],
    },
    defaults,
  );

  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.data.settings?.mapsUrl, defaults.mapsUrl);
  assert.equal(res.data.settings?.dpPercent, 35);
  assert.equal(res.data.bookings?.length, 1);
  assert.equal(res.data.gallery?.length, 1);
  assert.equal(res.data.gallery?.[0]?.id, 'g-2');
});
