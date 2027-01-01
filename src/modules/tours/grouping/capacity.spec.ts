import { describe, expect, it } from 'vitest';
import { requiredVehicle, volumeOf } from './capacity.js';

describe('capacity', () => {
  it('pèse chaque taille de colis', () => {
    expect(volumeOf(['SMALL'])).toBe(1);
    expect(volumeOf(['SMALL', 'MEDIUM', 'LARGE'])).toBe(7);
  });

  it('trouve le plus petit véhicule capable (volume et arrêts)', () => {
    expect(requiredVehicle(6, 4)).toBe('BICYCLE');
    expect(requiredVehicle(7, 4)).toBe('MOTORBIKE');
    expect(requiredVehicle(10, 6)).toBe('MOTORBIKE');
    expect(requiredVehicle(11, 6)).toBe('CAR');
    expect(requiredVehicle(80, 20)).toBe('TRUCK');
  });

  it('les arrêts peuvent être le facteur limitant', () => {
    // Volume d'un seul petit colis, mais 5 arrêts : le vélo plafonne à 4.
    expect(requiredVehicle(1, 5)).toBe('MOTORBIKE');
  });

  it('renvoie null quand même un camion ne suffit pas', () => {
    expect(requiredVehicle(81, 20)).toBeNull();
    expect(requiredVehicle(1, 21)).toBeNull();
  });
});