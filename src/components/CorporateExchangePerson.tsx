import { corporatePartnerInitials, corporatePartnerLabel, type CorporatePartnerName } from '@/lib/corporate-exchange';

export function CorporateExchangePerson({ person, direction }: { person: CorporatePartnerName; direction: 'giving' | 'receiving' }) {
  return <div className={`corporate-exchange-person corporate-exchange-person-${direction}`}>
    <span className="corporate-exchange-avatar" aria-hidden="true">{corporatePartnerInitials(person)}</span>
    <div className="corporate-exchange-person-copy"><p className="corporate-exchange-person-label">{direction === 'giving' ? 'Кому вы дарите' : 'Кто дарит вам'}</p>
      <h3>{corporatePartnerLabel(person)}</h3><p className="corporate-exchange-person-caption">{direction === 'giving' ? 'Получатель вашего подарка' : 'Ваш даритель в этой игре'}</p>
    </div>
  </div>;
}
