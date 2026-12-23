import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSafeWhatsAppUrl,
  sanitizeExternalUrl,
  sanitizeImageUrl,
} from './urlSafety.ts';

test('sanitizeExternalUrl allows only https URLs', () => {
  assert.equal(
    sanitizeExternalUrl('https://instagram.com/stepa_studio'),
    'https://instagram.com/stepa_studio',
  );
  assert.equal(sanitizeExternalUrl('javascript:alert(1)', '#'), '#');
  assert.equal(sanitizeExternalUrl('data:text/html,<script>alert(1)</script>', '#'), '#');
  assert.equal(sanitizeExternalUrl('http://insecure.example.com', '#'), '#');
  assert.equal(sanitizeExternalUrl('', 'https://fallback.example'), 'https://fallback.example');
});

test('sanitizeImageUrl allows local paths, https, and raster base64 but blocks svg and protocol-relative', () => {
  assert.equal(sanitizeImageUrl('/assets/photo.jpg'), '/assets/photo.jpg');
  assert.equal(sanitizeImageUrl('https://example.com/a.png'), 'https://example.com/a.png');
  assert.equal(
    sanitizeImageUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg=='),
    'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
  );
  assert.equal(sanitizeImageUrl('data:image/svg+xml;base64,PHN2Zy8+'), '');
  assert.equal(sanitizeImageUrl('//evil.example/x.png'), '');
  assert.equal(sanitizeImageUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeImageUrl('http://insecure.example/x.png'), '');
});

test('buildSafeWhatsAppUrl strips non-digits and encodes message safely', () => {
  assert.equal(
    buildSafeWhatsAppUrl('+62 822-2115-5822', 'Halo Stepa Studio!'),
    'https://wa.me/6282221155822?text=Halo%20Stepa%20Studio!',
  );
  assert.equal(buildSafeWhatsAppUrl('javascript:alert(1)'), '#');
});
