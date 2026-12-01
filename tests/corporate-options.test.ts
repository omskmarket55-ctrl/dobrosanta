import { describe, it, expect } from 'vitest';
import { allowedProviders } from '@/lib/corporate-options';

describe('corporate gift delivery choices', () => {
  it('limits office-only games to office delivery', () => {
    expect(allowedProviders({ type: 'CORPORATE', deliveryMode: 'CORPORATE_OFFLINE', allowedProviders: [] })).toEqual(['CORPORATE_OFFLINE']);
  });
  it('allows Wildberries for a closed game when chosen by its organizer', () => {
    expect(allowedProviders({ type: 'CORPORATE', deliveryMode: 'PICKUP_POINT', allowedProviders: ['WILDBERRIES'] })).toEqual(['WILDBERRIES']);
  });
  it('does not silently enable office or Wildberries for public exchange', () => {
    expect(allowedProviders({ type: 'PUBLIC', deliveryMode: 'PICKUP_POINT', allowedProviders: ['WILDBERRIES', 'CORPORATE_OFFLINE'] })).toEqual(['OZON', 'YANDEX_MARKET']);
  });
  it('keeps only selected providers in a hybrid corporate game', () => {
    expect(allowedProviders({ type: 'CORPORATE', deliveryMode: 'HYBRID', allowedProviders: ['OZON', 'CORPORATE_OFFLINE'] })).toEqual(['OZON', 'CORPORATE_OFFLINE']);
  });
});
