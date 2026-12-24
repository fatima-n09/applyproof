import { useEffect, useRef, useState } from 'react';
import type { Opportunity } from '@/lib/schema';

interface Props {
  opportunities: Opportunity[];
  selected: string[];
  disabled?: boolean;
  /** May resolve to false when the change failed. */
  onToggle: (id: string, checked: boolean) => void | Promise<boolean>;
  onCreate?: () => void;
}

/** Files a capture under any number of opportunities. */
export function OpportunityPicker({ opportunities, selected, disabled, onToggle, onCreate }: Props) {
  const ref = useRef<HTMLDetailsElement>(null);
  // Shows a tick at once, until the saved links arrive or the change fails.
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const saved = selected.join();
  useEffect(() => setPending({}), [saved]);

  const isChecked = (id: string) => pending[id] ?? selected.includes(id);
  const names = opportunities.filter((item) => isChecked(item.id)).map((item) => item.name);

  async function toggle(id: string, checked: boolean) {
    setPending((current) => ({ ...current, [id]: checked }));
    if ((await onToggle(id, checked)) === false) setPending({});
  }

  return (
    <details
      ref={ref}
      className="picker"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !ref.current?.open) return;
        ref.current.open = false;
        ref.current.querySelector('summary')?.focus();
      }}
    >
      <summary>
        <span className="picker-label">Filed under</span> {names.length === 0 ? 'Unfiled' : names.join(', ')}
      </summary>
      <fieldset disabled={disabled}>
        <legend className="visually-hidden">Opportunities</legend>
        {opportunities.length === 0 && <p className="note">You have no opportunities yet.</p>}
        {opportunities.map((item) => (
          <label key={item.id}>
            <input
              type="checkbox"
              checked={isChecked(item.id)}
              onChange={(event) => void toggle(item.id, event.target.checked)}
            />
            <span>{item.name}</span>
          </label>
        ))}
        {onCreate && (
          <button type="button" className="quiet" onClick={onCreate}>
            New opportunity
          </button>
        )}
      </fieldset>
    </details>
  );
}
