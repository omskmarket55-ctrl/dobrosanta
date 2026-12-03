import type { Instrumentation } from 'next';
export const onRequestError: Instrumentation.onRequestError = async (error, request) => {
  const digest = (error as { digest?: unknown }).digest;
  if (typeof digest === 'string' && (digest.startsWith('NEXT_REDIRECT') || digest.startsWith('NEXT_HTTP_ERROR_FALLBACK') || digest === 'NEXT_NOT_FOUND')) return;
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const [{ reportTechnicalError }, { serverOperation, METHODS }] = await Promise.all([import('@/lib/technical-errors'), import('@/lib/technical-error-contract')]);
  const method = METHODS.find(m => m === request.method) ?? 'UNKNOWN';
  await reportTechnicalError(error, serverOperation(request.path), method);
};
