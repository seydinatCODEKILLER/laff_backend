import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CompaniesService } from './companies.service.js';

const companies = { findManaged: vi.fn() };
const couriers = {
  findByIdAndCompany: vi.fn(),
  update: vi.fn(),
  countActiveMissions: vi.fn(),
  removeFromCompany: vi.fn(),
  findByCompany: vi.fn(),
};
const users = { findByPhone: vi.fn() };
const cloudinary = {} as never;
const stats = { collect: vi.fn() };

const service = new CompaniesService(
  companies as never,
  couriers as never,
  users as never,
  cloudinary,
  stats as never,
);

describe('CompaniesService – statistiques', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    companies.findManaged.mockResolvedValue({ id: 'company-1' });
  });

  it('calcule les taux et fusionne les compteurs par livreur', async () => {
    stats.collect.mockResolvedValue({
      byStatus: [
        { status: 'DELIVERED', _count: { _all: 6 } },
        { status: 'CANCELLED', _count: { _all: 2 } },
        { status: 'IN_TRANSIT', _count: { _all: 1 } },
        { status: 'ASSIGNED', _count: { _all: 1 } },
      ],
      earningsTotal: { _sum: { courierEarning: 7200 } },
      byCourier: [
        {
          courierId: 'c-1',
          status: 'DELIVERED',
          _count: { _all: 5 },
          _sum: { courierEarning: 6000 },
        },
        {
          courierId: 'c-1',
          status: 'IN_TRANSIT',
          _count: { _all: 1 },
          _sum: { courierEarning: null },
        },
      ],
      incidentByCourier: [
        { courierId: 'c-1', _count: { _all: 2 } },
      ],
      deliveredTimes: [
        {
          pickedUpAt: new Date('2026-12-31T10:00:00Z'),
          deliveredAt: new Date('2026-12-31T11:00:00Z'),
        },
        {
          pickedUpAt: new Date('2026-12-31T14:00:00Z'),
          deliveredAt: new Date('2026-12-31T14:30:00Z'),
        },
      ],
      team: [
        {
          id: 'c-1',
          vehicleType: 'MOTORBIKE',
          isAvailable: true,
          status: 'APPROVED',
          user: { firstName: 'Modou', lastName: 'Fall' },
        },
        {
          id: 'c-2',
          vehicleType: 'BICYCLE',
          isAvailable: false,
          status: 'PENDING',
          user: { firstName: 'Awa', lastName: 'Diop' },
        },
      ],
    });

    const result = await service.getStats('company-1', 'manager-1');

    expect(result.deliveries.total).toBe(10);
    expect(result.deliveries.active).toBe(2);
    expect(result.deliveries.successRate).toBeCloseTo(6 / 8);
    expect(result.deliveries.cancellationRate).toBeCloseTo(2 / 10);
    // (60 + 30) minutes / 2 = 45
    expect(result.deliveries.averageDeliveryMinutes).toBe(45);
    expect(result.earnings.total).toBe(7200);
    expect(result.team).toEqual({ size: 2, approved: 1, available: 1 });

    const modou = result.couriers.find((c) => c.id === 'c-1')!;
    expect(modou.name).toBe('Modou Fall');
    expect(modou.delivered).toBe(5);
    expect(modou.activeMissions).toBe(1);
    expect(modou.incidents).toBe(2);
    expect(modou.earnings).toBe(6000);

    // Membre sans livraison : compteurs à zéro, présent quand même.
    const awa = result.couriers.find((c) => c.id === 'c-2')!;
    expect(awa.delivered).toBe(0);
    expect(awa.incidents).toBe(0);

    // Tri : le plus actif d'abord.
    expect(result.couriers[0].id).toBe('c-1');
  });

  it('sans livraison terminée, les taux et la durée restent null', async () => {
    stats.collect.mockResolvedValue({
      byStatus: [{ status: 'CONFIRMED', _count: { _all: 1 } }],
      earningsTotal: { _sum: { courierEarning: null } },
      byCourier: [],
      incidentByCourier: [],
      deliveredTimes: [],
      team: [],
    });

    const result = await service.getStats('company-1', 'manager-1');

    expect(result.deliveries.successRate).toBeNull();
    expect(result.deliveries.cancellationRate).toBe(0);
    expect(result.deliveries.averageDeliveryMinutes).toBeNull();
    expect(result.earnings.total).toBe(0);
    expect(result.couriers).toEqual([]);
  });

  it("refuse l'entreprise d'un autre gestionnaire (404)", async () => {
    companies.findManaged.mockResolvedValue(null);
    await expect(
      service.getStats('company-1', 'intrus'),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe('CompaniesService – disponibilité', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    companies.findManaged.mockResolvedValue({ id: 'company-1' });
  });

  it('met un livreur validé en ligne', async () => {
    couriers.findByIdAndCompany.mockResolvedValue({
      id: 'c-1',
      status: 'APPROVED',
      isAvailable: false,
    });
    couriers.update.mockResolvedValue({ id: 'c-1', isAvailable: true });

    const result = await service.setCourierAvailability(
      'company-1',
      'manager-1',
      'c-1',
      true,
    );

    expect(couriers.update).toHaveBeenCalledWith('c-1', { isAvailable: true });
    expect(result).toEqual({ id: 'c-1', isAvailable: true });
  });

  it("refuse de mettre en ligne un livreur non validé (403)", async () => {
    couriers.findByIdAndCompany.mockResolvedValue({
      id: 'c-2',
      status: 'PENDING',
      isAvailable: false,
    });

    await expect(
      service.setCourierAvailability('company-1', 'manager-1', 'c-2', true),
    ).rejects.toMatchObject({ status: 403 });
    expect(couriers.update).not.toHaveBeenCalled();
  });

  it('peut mettre hors ligne un livreur non validé', async () => {
    couriers.findByIdAndCompany.mockResolvedValue({
      id: 'c-2',
      status: 'PENDING',
      isAvailable: true,
    });
    couriers.update.mockResolvedValue({ id: 'c-2', isAvailable: false });

    await expect(
      service.setCourierAvailability('company-1', 'manager-1', 'c-2', false),
    ).resolves.toEqual({ id: 'c-2', isAvailable: false });
  });

  it("ignore un livreur hors de l'équipe (404)", async () => {
    couriers.findByIdAndCompany.mockResolvedValue(null);

    await expect(
      service.setCourierAvailability('company-1', 'manager-1', 'ailleurs', true),
    ).rejects.toMatchObject({ status: 404 });
    expect(couriers.update).not.toHaveBeenCalled();
  });
});