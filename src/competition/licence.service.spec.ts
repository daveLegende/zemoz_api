import { LicenceService } from './licence.service';

describe('LicenceService', () => {
  const service = new LicenceService();

  it('génère une licence joueur dans la séquence de la transaction', async () => {
    const manager = {
      query: jest.fn().mockResolvedValue([{ value: '100000' }]),
    };

    await expect(service.next(manager as any, 'player')).resolves.toBe(
      'PP-1000009',
    );
    expect(manager.query).toHaveBeenCalledWith(
      'SELECT nextval($1::regclass) AS value',
      ['player_licence_seq'],
    );
  });

  it('valide le format et le chiffre Luhn des licences joueur et équipe', () => {
    expect(service.isValidLicence('PP-1000009')).toBe(true);
    expect(service.isValidLicence('EQ-10009')).toBe(true);
    expect(service.isValidLicence('PP-1000008')).toBe(false);
    expect(service.isValidLicence('PP-ABC9')).toBe(false);
  });
});
