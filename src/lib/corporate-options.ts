export const PROVIDERS = ['OZON', 'YANDEX_MARKET', 'WILDBERRIES', 'CORPORATE_OFFLINE'] as const;
export const PROVIDER_NAMES: Record<string, string> = { OZON: 'Ozon', YANDEX_MARKET: 'Яндекс Маркет', WILDBERRIES: 'Wildberries', CORPORATE_OFFLINE: 'Обмен в офисе' };
export function allowedProviders(game: { type: string; deliveryMode: string; allowedProviders: string[] }, publicWb = false): string[] {
  if (game.type !== 'CORPORATE') return publicWb ? [...PROVIDERS.slice(0, 3)] : ['OZON', 'YANDEX_MARKET'];
  const choices = game.allowedProviders.length ? game.allowedProviders : [...PROVIDERS];
  return choices.filter(p => game.deliveryMode === 'CORPORATE_OFFLINE' ? p === 'CORPORATE_OFFLINE' : game.deliveryMode === 'PICKUP_POINT' ? p !== 'CORPORATE_OFFLINE' : true);
}
