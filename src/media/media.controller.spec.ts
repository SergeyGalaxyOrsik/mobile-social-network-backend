import { Test, TestingModule } from '@nestjs/testing';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { MediaController } from './media.controller';
import { MediaService } from './media.service';

describe('MediaController', () => {
  let controller: MediaController;
  const media = {
    initUpload: jest.fn(),
    getPartPresignUrl: jest.fn(),
    completeUpload: jest.fn(),
    abortUpload: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [MediaController],
      providers: [{ provide: MediaService, useValue: media }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get(MediaController);
    jest.clearAllMocks();
  });

  it('initUpload delegates to service', async () => {
    const payload = {
      strategy: 'single' as const,
      mediaId: 'm1',
      objectKey: 'k',
    };
    media.initUpload.mockResolvedValue(payload);
    const result = await controller.initUpload(
      { userId: 'u1', email: 'a@b.com' },
      { contentType: 'image/jpeg', fileSizeBytes: 100 },
    );
    expect(media.initUpload).toHaveBeenCalledWith('u1', {
      contentType: 'image/jpeg',
      fileSizeBytes: 100,
    });
    expect(result).toEqual(payload);
  });

  it('adminTest returns ok', () => {
    expect(controller.adminTest()).toEqual({ ok: true });
  });
});
