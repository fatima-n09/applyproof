import { Mark } from '@/components/Mark';
import { formatDate, timeLeft } from '@/lib/dates';
import type { Opportunity } from '@/lib/schema';
import type { Records } from '@/lib/store';

interface Props {
  records: Records;
  opportunities: Opportunity[];
  scope: string;
  today: string;
  disabled: boolean;
  onCreate: () => void;
}

export function Sidebar({ records, opportunities, scope, today, disabled, onCreate }: Props) {
  const { evidence } = records;
  const link = (target: string, label: string, count: number, detail = '') => (
    <li key={target}>
      <a className="nav-link" href={`#${target}`} aria-current={scope === target ? 'page' : undefined}>
        <span>{label}</span>
        <span className="count">
          {count}
          <span className="visually-hidden"> {count === 1 ? 'capture' : 'captures'}</span>
        </span>
        {detail && <span className="note">{detail}</span>}
      </a>
    </li>
  );

  return (
    <header className="sidebar">
      <p className="brand">
        <Mark /> ApplyProof
      </p>
      <nav className="views" aria-label="Evidence">
        <ul>
          {link('all', 'All evidence', evidence.length)}
          {link('unfiled', 'Unfiled', evidence.filter((item) => item.opportunityIds.length === 0).length)}
        </ul>
      </nav>
      <nav className="opportunities" aria-labelledby="opportunities-heading">
        <div className="sidebar-head">
          <h2 id="opportunities-heading">Opportunities</h2>
          <button type="button" className="quiet" disabled={disabled} onClick={onCreate}>
            New<span className="visually-hidden"> opportunity</span>
          </button>
        </div>
        {opportunities.length === 0 ? (
          <p className="note">Add each university or scholarship you are considering.</p>
        ) : (
          <ul>
            {opportunities.map((item) =>
              link(
                item.id,
                item.name,
                evidence.filter((record) => record.opportunityIds.includes(item.id)).length,
                item.deadline && `${formatDate(item.deadline)}, ${timeLeft(item.deadline, today)}`,
              ),
            )}
          </ul>
        )}
      </nav>
    </header>
  );
}
