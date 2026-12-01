import { pageMetadata } from '@/lib/seo';
import SupportClient from '@/components/SupportClient';
export const metadata = pageMetadata('/support', 'Поддержка и помощь участникам', 'Помощь участникам ДоброСанты: вопросы о регистрации, корпоративной игре, доставке подарков и обращениях по обмену.');
export default function SupportPage() { return <SupportClient />; }
