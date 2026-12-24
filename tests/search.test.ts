import { describe, expect, it } from 'vitest';
import { formatDate, sortOpportunities, timeLeft } from '../lib/dates';
import { buildIndex, filterEvidence, findOpportunities, type Filters } from '../lib/search';
import { evidence, opportunity, uuid } from './records';

const records = {
  opportunities: [
    opportunity(8, { name: 'Université du Nord', notes: 'Ask Dr. Lee' }),
    opportunity(9, { name: 'Harlow Award', kind: 'scholarship' }),
  ],
  evidence: [
    evidence(1, { text: 'Send a RÉSUMÉ and two references.', opportunityIds: [uuid(8)] }),
    evidence(2, { text: 'IELTS 6.5 is required.', url: 'https://other.example/tests', opportunityIds: [uuid(8), uuid(9)] }),
    evidence(3, { title: 'References and fees' }),
  ],
};

function search(over: Partial<Filters>, from = records) {
  const filters: Filters = { query: '', scope: 'all', kind: '', site: '', sort: 'oldest', ...over };
  return filterEvidence(from, buildIndex(from), filters).map((item) => Number(item.id.slice(-12)));
}

describe('search', () => {
  it.each<[string, Partial<Filters>, number[]]>([
    ['nothing typed', {}, [1, 2, 3]],
    ['case and accents', { query: 'resume' }, [1]],
    ['accents typed by the user', { query: 'Résumé' }, [1]],
    ['every word, in any field', { query: 'references  fees' }, [3]],
    ['page title and quote', { query: 'references' }, [1, 3]],
    ['source address', { query: 'other.example' }, [2]],
    ['opportunity name', { query: 'universite' }, [1, 2]],
    ['opportunity notes', { query: 'dr. lee' }, [1, 2]],
    ['no match', { query: 'visa' }, []],
    ['pattern characters are plain text', { query: '.*' }, []],
    ['unfiled', { scope: 'unfiled' }, [3]],
    ['one opportunity', { scope: uuid(9) }, [2]],
    ['type', { kind: 'scholarship' }, [2]],
    ['site', { site: 'example.edu' }, [1, 3]],
    ['newest first', { sort: 'newest' }, [3, 2, 1]],
    ['filters together', { query: 'required', kind: 'university', site: 'other.example' }, [2]],
  ])('%s', (_name, over, expected) => {
    expect(search(over)).toEqual(expected);
  });

  it('finds opportunities that have no evidence', () => {
    expect(findOpportunities(records.opportunities, 'harlow').map((item) => item.id)).toEqual([uuid(9)]);
    expect(findOpportunities(records.opportunities, ' ')).toEqual([]);
  });

  it('does not match hidden sign-in details', () => {
    const one = { opportunities: [], evidence: [evidence(1, { url: 'https://ana:hunter2@example.edu/' })] };
    expect(search({ query: 'hunter2' }, one)).toEqual([]);
  });

  it('finds the right record among 1,000 long ones', () => {
    const many = {
      opportunities: [],
      evidence: Array.from({ length: 1000 }, (_, n) => evidence(n + 1, { text: `${'lorem ipsum '.repeat(200)} code-${n + 1}.` })),
    };
    expect(search({ query: 'code-777.' }, many)).toEqual([777]);
  });
});

describe('deadlines', () => {
  it('sorts upcoming first, then none, then passed', () => {
    const items = [
      opportunity(1, { deadline: '2026-01-01' }),
      opportunity(2),
      opportunity(3, { deadline: '2027-03-01', name: 'B' }),
      opportunity(4, { deadline: '2027-01-15' }),
      opportunity(5, { deadline: '2027-03-01', name: 'A' }),
    ];
    expect(sortOpportunities(items, '2026-12-25').map((item) => Number(item.id.slice(-2)))).toEqual([4, 5, 3, 2, 1]);
  });

  it('counts calendar days and never shifts the date', () => {
    expect(['2026-12-24', '2026-12-25', '2026-12-26', '2027-01-04'].map((date) => timeLeft(date, '2026-12-25'))).toEqual([
      'passed',
      'today',
      '1 day left',
      '10 days left',
    ]);
    expect(formatDate('2027-03-01')).toMatch(/\b1\b/);
  });
});
