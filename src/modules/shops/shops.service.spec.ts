import { describe, expect, it, vi } from 'vitest';
import { ShopsService } from './shops.service.js';

describe('ShopsService', () => {
  const shops = { findAccessible: vi.fn(), update: vi.fn() };
  const service = new ShopsService(
    shops as never,
    {} as never,
    {} as never,
    {} as never,
  );

  it('interdit à un collaborateur de modifier la boutique', async () => {
    shops.findAccessible.mockResolvedValue({ id: 's1', ownerId: 'owner' });
    await expect(service.update('s1', 'member', {})).rejects.toThrow(
      'propriétaire',
    );
    expect(shops.update).not.toHaveBeenCalled();
  });
});
