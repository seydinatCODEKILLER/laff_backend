import { describe, expect, it } from 'vitest';
import { canTransition } from './delivery-status.js';

describe('canTransition', () => {
  it('autorise la confirmation', () =>
    expect(canTransition('NEW', 'CONFIRMED')).toBe(true));
  it('bloque une livraison terminée', () =>
    expect(canTransition('DELIVERED', 'CANCELLED')).toBe(false));
});
