import { describe, expect, it } from 'vitest';
import { chipText, choices, groupsOf } from '../../../frontend/src/lib/control.js';
import { BIG, levelsOf, SWITCHES } from '../../src/permissions/switches.js';

const view = { dial: 'free', until: null, levels: levelsOf('free'), lines: Object.fromEntries([...Object.entries(SWITCHES), ...Object.entries(BIG)].map(([id, l]) => [id, { ...l, big: id in BIG }])) };
describe('the Control page', () => {
  it('shows all 24 lines in their groups; a big thing has no Free button', () => {
    const groups = groupsOf(view); expect(groups.map(([g]) => g)).toEqual(['Files', 'Programs', 'Internet', 'Brain', 'Me and my screen', 'Only with your yes']); expect(groups.flatMap(([, l]) => l)).toHaveLength(24);
    for (const [, lines] of groups) for (const l of lines) expect(choices(l.big)[l.level], l.id).toBe(l.big ? 'Ask me' : 'Free');
  });
  it('the sign at the top: nothing at Free, the level, or the time that is left', () => {
    expect([chipText(null, 0), chipText(view, 0), chipText({ ...view, dial: 'tight' }, 0), chipText({ ...view, dial: 'own' }, 0), chipText({ ...view, until: 65_000 }, 1000), chipText({ ...view, until: 65_000 }, 65_000)]).toEqual(['', '', 'Tight', 'Your own mix', 'Free 1:04', '']);
  });
});
