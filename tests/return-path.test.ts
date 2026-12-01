import { describe, it, expect } from 'vitest';
import { localReturnPath } from '@/lib/return-path';

describe('registration return destination', () => {
  it('preserves the corporate tariff through authentication', () => {
    expect(localReturnPath('/corporate/new?plan=BUSINESS')).toBe('/corporate/new?plan=BUSINESS');
  });
  it('rejects external destinations and browser URL normalization tricks', () => {
    for (const destination of ['https://example.com', '//example.com', '/\\example.com', '/\n/example.com', null]) {
      expect(localReturnPath(destination)).toBe('/account');
    }
  });
});
