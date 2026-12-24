import { useId, useRef, useState, type FormEvent } from 'react';
import { z } from 'zod';
import { opportunityFieldsSchema, type OpportunityFields } from '@/lib/schema';
import { Modal } from './Modal';

const EMPTY: OpportunityFields = { name: '', kind: 'university', organization: '', url: '', deadline: '', notes: '' };

interface Props {
  title: string;
  initial?: OpportunityFields;
  /** Returns an error message, or null when saved. */
  onSubmit: (fields: OpportunityFields) => Promise<string | null>;
  onClose: () => void;
}

export function OpportunityForm({ title, initial = EMPTY, onSubmit, onClose }: Props) {
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const [fields, setFields] = useState<OpportunityFields>({
    name: initial.name,
    kind: initial.kind,
    organization: initial.organization,
    url: initial.url,
    deadline: initial.deadline,
    notes: initial.notes,
  });
  const [errors, setErrors] = useState<Partial<Record<keyof OpportunityFields, string[]>>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    // An incomplete date reads as empty, so ask the browser before it is lost.
    const date = form.current!.elements.namedItem('deadline') as HTMLInputElement;
    const parsed = opportunityFieldsSchema.safeParse(fields);
    const found = parsed.success ? {} : z.flattenError(parsed.error).fieldErrors;
    if (date.validity.badInput) found.deadline = ['Enter a real date.'];
    setErrors(found);
    const [first] = (Object.keys(fields) as (keyof OpportunityFields)[]).filter((name) => found[name]);
    if (first) {
      (form.current!.elements.namedItem(first) as HTMLElement).focus();
      return;
    }
    if (!parsed.success) return;
    setBusy(true);
    setFailure(await onSubmit(parsed.data));
    setBusy(false);
  }

  function control(name: Exclude<keyof OpportunityFields, 'kind'>) {
    return {
      id: `${id}-${name}`,
      name,
      value: fields[name],
      'aria-invalid': Boolean(errors[name]),
      'aria-describedby': `${id}-${name}-help`,
      onChange: (event: { target: { value: string } }) => setFields({ ...fields, [name]: event.target.value }),
    };
  }

  function help(name: keyof OpportunityFields, hint = '') {
    return (
      <p id={`${id}-${name}-help`} className={errors[name] ? 'field-error' : 'note'}>
        {errors[name]?.[0] ?? hint}
      </p>
    );
  }

  return (
    <Modal title={title} onClose={onClose}>
      <form ref={form} noValidate onSubmit={(event) => void submit(event)}>
        <label htmlFor={`${id}-name`}>Name</label>
        <input type="text" required autoComplete="off" {...control('name')} />
        {help('name')}

        <fieldset className="choices">
          <legend>Type</legend>
          {(['university', 'scholarship'] as const).map((kind) => (
            <label key={kind}>
              <input type="radio" name="kind" checked={fields.kind === kind} onChange={() => setFields({ ...fields, kind })} />
              {kind === 'university' ? 'University' : 'Scholarship'}
            </label>
          ))}
        </fieldset>

        <label htmlFor={`${id}-organization`}>Organization (optional)</label>
        <input type="text" autoComplete="off" {...control('organization')} />
        {help('organization')}

        <label htmlFor={`${id}-deadline`}>Deadline (optional)</label>
        <input type="date" {...control('deadline')} />
        {help('deadline', 'Check this date with the institution.')}

        <label htmlFor={`${id}-url`}>Link (optional)</label>
        <input type="url" autoComplete="off" placeholder="https://" {...control('url')} />
        {help('url', 'ApplyProof does not check who runs this page.')}

        <label htmlFor={`${id}-notes`}>Notes (optional)</label>
        <textarea rows={4} {...control('notes')} />
        {help('notes', 'Do not store passwords, passport numbers or other private documents here.')}

        {failure && <p role="alert">{failure}</p>}
        <div className="actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={busy}>
            Save opportunity
          </button>
        </div>
      </form>
    </Modal>
  );
}
