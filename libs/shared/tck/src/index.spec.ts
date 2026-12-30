import * as published from './index';
import { DECLARABLE_CAPABILITIES } from './lib/capability';
import type { Capability } from './lib/capability';

/** A claim is written out, one capability at a time: nothing published claims them all. */
describe('the published API', () => {
  it('has no export that lists every claimable capability, to claim all or all but some', () => {
    const lists = Object.entries(published)
      .filter(([name, value]) => name !== 'Capability' && Array.isArray(value))
      .filter(([, value]) =>
        DECLARABLE_CAPABILITIES.every((capability) => (value as Capability[]).includes(capability)),
      )
      .map(([name]) => name);

    expect(lists).toEqual([]);
  });
});
