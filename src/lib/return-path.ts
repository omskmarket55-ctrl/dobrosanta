export function localReturnPath(value: string | null, fallback = '/account'): string {
  return value?.startsWith('/') && !value.startsWith('//') && !/[\\\u0000-\u0020]/.test(value)
    ? value
    : fallback;
}
