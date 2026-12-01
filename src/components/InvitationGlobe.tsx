import { CSSProperties } from 'react';
import styles from '@/app/join/[token]/invitation.module.css';

export function InvitationStar() {
  return <svg viewBox="0 0 40 40" fill="none" aria-hidden="true"><path d="M20 1C20 15 15 20 1 20C15 20 20 25 20 39C20 25 25 20 39 20C25 20 20 15 20 1Z" fill="currentColor" /></svg>;
}

export function InvitationGlobe() {
  return <div className={styles['orb-scene']} aria-hidden="true">
    <div className={styles['orb-floor']} />
    <span className={styles['night-star']}><InvitationStar /></span>
    <span className={`${styles['night-star']} ${styles.s2}`}><InvitationStar /></span>
    <span className={`${styles['night-star']} ${styles.s3}`}><InvitationStar /></span>
    <div className={styles['globe-group']}>
      <div className={styles.globe}>
        {Array.from({ length: 32 }, (_, i) => <i key={i} className={styles['snow-particle']} style={{ '--x': `${(i * 37) % 95 + 2}%`, '--duration': `${7 + i % 6}s`, '--delay': `${-i * .73}s` } as CSSProperties} />)}
        <div className={styles['globe-tree']}><svg viewBox="0 0 170 260"><defs><linearGradient id="invite-tree-gradient" x2="1" y2="1"><stop stopColor="#668c66"/><stop offset="1" stopColor="#174831"/></linearGradient></defs><rect x="79" y="185" width="12" height="50" fill="#8c7650"/><path d="M85 20L40 95H61L21 158H47L5 220Q83 235 165 220L123 158H149L109 95H130Z" fill="url(#invite-tree-gradient)"/><path d="M85 20L47 85Q84 98 123 85M61 95L30 146Q83 163 139 147M47 158L17 207Q84 227 154 207" fill="none" stroke="#d7e5cd" strokeWidth="8" strokeLinecap="round"/><g fill="#d5b66d"><circle cx="61" cy="112" r="4"/><circle cx="102" cy="132" r="5"/><circle cx="56" cy="183" r="5"/><circle cx="121" cy="195" r="4"/><circle cx="90" cy="75" r="4"/><path d="M85 3L89 14L101 15L92 23L95 35L85 28L75 35L78 23L69 15L81 14Z"/></g><rect x="10" y="218" width="36" height="28" rx="3" fill="#af5c52"/><path d="M28 218V246M10 230H46" stroke="#e1bf81" strokeWidth="4"/><rect x="111" y="217" width="43" height="34" rx="3" fill="#cfc3a0"/><path d="M132 217V251M111 230H154" stroke="#69836a" strokeWidth="5"/></svg></div>
      </div>
      <div className={styles['globe-base']} />
      <div className={styles['orb-tag']}><small>ОТ КОЛЛЕГИ — К КОЛЛЕГЕ</small>Секретный даритель.<br />Настоящие эмоции.</div>
    </div>
    <div className={styles['orb-bottom-note']}>ПУСТЬ ЭТОТ ДЕКАБРЬ СТАНЕТ ТЕПЛЕЕ</div>
  </div>;
}
