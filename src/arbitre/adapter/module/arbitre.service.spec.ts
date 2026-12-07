import { IFileStorage } from '../../../shared/domain/file-storage.interface';
import { IArbitreRepository } from '../../domain';
import { ArbitreService } from './arbitre.service';
import { RoleArbitre } from '../../domain';

describe('ArbitreService', () => {
  it('creates an arbitrator attached to the tournament', async () => {
    const arbitres = {
      findOneBy: jest.fn().mockResolvedValue(null),
      create: jest.fn(async (arbitre) => arbitre),
    };
    const repository = { arbitres } as unknown as IArbitreRepository;
    const cloudinary = { upload: jest.fn() } as unknown as IFileStorage;
    const service = new ArbitreService(repository, cloudinary);

    const result = await service.add(
      { name: 'Arbitre de test', phone: '+33123456789', avatar: '' },
      undefined,
      'tournoi-1',
    );

    expect(arbitres.create).toHaveBeenCalledWith(
      expect.objectContaining({ tournoi: { id: 'tournoi-1' } }),
    );
    expect(result.tournoi).toEqual({ id: 'tournoi-1' });
  });

  it('persists the selected role instead of defaulting to principal', async () => {
    const arbitres = {
      findOneBy: jest.fn().mockResolvedValue(null),
      create: jest.fn(async (arbitre) => arbitre),
    };
    const service = new ArbitreService(
      { arbitres } as unknown as IArbitreRepository,
      { upload: jest.fn() } as unknown as IFileStorage,
    );

    const result = await service.add(
      { name: 'Arbitre VAR', phone: '+33123456789', avatar: '', role: RoleArbitre.VARREVIEW },
    );

    expect(result.role).toBe(RoleArbitre.VARREVIEW);
    expect(arbitres.create).toHaveBeenCalledWith(
      expect.objectContaining({ role: RoleArbitre.VARREVIEW }),
    );
  });
});
