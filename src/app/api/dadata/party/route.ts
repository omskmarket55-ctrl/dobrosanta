import { technicalErrorResponse } from '@/lib/technical-errors';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getDaDataApiKey } from '@/lib/settings';

const partySchema = z.object({
  inn: z
    .string()
    .trim()
    .regex(/^\d{10}$|^\d{12}$/, 'ИНН должен содержать 10 цифр (юрлицо) или 12 цифр (ИП)'),
});

interface DaDataSuggestion {
  value?: string;
  data?: {
    inn?: string;
    kpp?: string | null;
    ogrn?: string | null;
    type?: string; // LEGAL | INDIVIDUAL
    state?: { status?: string };
    name?: {
      short_with_opf?: string;
      full_with_opf?: string;
      full?: string;
    };
    management?: {
      name?: string;
      post?: string;
    };
    address?: {
      unrestricted_value?: string;
      value?: string;
    };
  };
}

/**
 * Looks up Russian legal entity or sole proprietor (ООО / ИП) by INN via DaData API.
 * Keeps DADATA_API_KEY strictly on the server.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = partySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Некорректный ИНН' },
        { status: 422 },
      );
    }

    const apiKey = await getDaDataApiKey();
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            'Интеграция DaData ещё не настроена. Добавьте API-ключ DaData в админ-панели (вкладка «Компания и DaData»).',
        },
        { status: 503 },
      );
    }

    const response = await fetch(
      'https://suggestions.dadata.ru/suggestions/api/4_1/rs/findById/party',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Token ${apiKey}`,
        },
        body: JSON.stringify({ query: parsed.data.inn }),
      },
    );

    if (!response.ok) {
      return NextResponse.json(
        { error: `Ошибка DaData (HTTP ${response.status}). Проверьте API-ключ.` },
        { status: 502 },
      );
    }

    const json = (await response.json()) as { suggestions?: DaDataSuggestion[] };
    const first = json.suggestions?.[0];
    if (!first?.data) {
      return NextResponse.json(
        { error: 'Организация или ИП с таким ИНН не найдены в ЕГРЮЛ/ЕГРИП' },
        { status: 404 },
      );
    }

    const d = first.data;
    return NextResponse.json({
      party: {
        name: d.name?.short_with_opf || first.value || '',
        fullName: d.name?.full_with_opf || first.value || '',
        inn: d.inn || parsed.data.inn,
        kpp: d.kpp || '',
        ogrn: d.ogrn || '',
        legalAddress: d.address?.unrestricted_value || d.address?.value || '',
        contactName: d.management?.name || d.name?.full || '',
        signerTitle: d.management?.post || (d.type === 'INDIVIDUAL' ? 'Индивидуальный предприниматель' : 'Генеральный директор'),
        type: d.type || 'LEGAL',
        status: d.state?.status || 'ACTIVE',
      },
    });
  } catch (error) {

    return technicalErrorResponse(error, '/api/dadata/party', 'Не удалось выполнить поиск по ИНН', 'POST');
  }
}
