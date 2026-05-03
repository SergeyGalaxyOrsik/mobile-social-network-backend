import { Test, TestingModule } from '@nestjs/testing';
import { ReferenceRepository } from './reference.repository';
import { ReferenceService } from './reference.service';

describe('ReferenceService', () => {
  let service: ReferenceService;
  const repository = {
    listCountriesPaginated: jest.fn(),
    listCitiesPaginated: jest.fn(),
    listLanguages: jest.fn(),
    listThemes: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReferenceService,
        { provide: ReferenceRepository, useValue: repository },
      ],
    }).compile();
    service = module.get(ReferenceService);
    jest.clearAllMocks();
  });

  it('listCountries maps pagination meta and caches second call', async () => {
    repository.listCountriesPaginated.mockResolvedValue({
      items: [
        {
          countryId: 1,
          isoAlpha2: 'US',
          isoAlpha3: 'USA',
          name: 'United States',
          sortOrder: 10,
        },
      ],
      total: 1,
    });
    const q = { page: 1, limit: 50 };
    const first = await service.listCountries(q);
    const second = await service.listCountries(q);
    expect(repository.listCountriesPaginated).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);
    expect(first.meta).toEqual({
      page: 1,
      limit: 50,
      total: 1,
      totalPages: 1,
    });
  });

  it('listThemes returns items from repository', async () => {
    repository.listThemes.mockResolvedValue([
      { themeId: 1, code: 'system', label: 'System', sortOrder: 0 },
    ]);
    const actual = await service.listThemes();
    expect(actual.items[0].code).toBe('system');
  });
});
