import { IFileStorage } from '../../../shared/domain/file-storage.interface';
import { ITournoiRepository } from '../../domain';
import { TournoiService } from './tournoi.service';

describe('TournoiService', () => {
  const data = {
    name: 'Coupe de test',
    editionName: '2026',
  };
  let cloudinary: jest.Mocked<IFileStorage>;
  let tournoiRepository: ITournoiRepository;
  let service: TournoiService;

  beforeEach(() => {
    cloudinary = {
      upload: jest
        .fn()
        .mockResolvedValue(
          'https://res.cloudinary.com/test/image/upload/tournois/logo.png',
        ),
    };
    tournoiRepository = {
      tournois: {
        findOneBy: jest.fn().mockResolvedValue(null),
        create: jest.fn(async (tournoi) => ({ ...tournoi, id: 'tournoi-1' })),
      },
    } as unknown as ITournoiRepository;
    service = new TournoiService(tournoiRepository, cloudinary);
  });

  it('upload un logo facultatif sur Cloudinary et enregistre son URL', async () => {
    const file = {
      originalname: 'logo.png',
      buffer: Buffer.from('image'),
    } as Express.Multer.File;

    const result = await service.add(data, file);

    expect(cloudinary.upload).toHaveBeenCalledWith(file, 'tournois');
    expect(tournoiRepository.tournois.create).toHaveBeenCalledWith(
      expect.objectContaining({
        name: data.name,
        logo: 'https://res.cloudinary.com/test/image/upload/tournois/logo.png',
      }),
    );
    expect(result.logo).toBe(
      'https://res.cloudinary.com/test/image/upload/tournois/logo.png',
    );
  });

  it('crée le tournoi sans tenter un upload quand aucun fichier est fourni', async () => {
    const result = await service.add(data);

    expect(cloudinary.upload).not.toHaveBeenCalled();
    expect(tournoiRepository.tournois.create).toHaveBeenCalledWith(
      expect.objectContaining({ name: data.name, logo: undefined }),
    );
    expect(result.logo).toBeUndefined();
  });
});
