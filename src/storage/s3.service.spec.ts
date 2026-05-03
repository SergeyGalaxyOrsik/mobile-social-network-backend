import { ConfigService } from '@nestjs/config';
import { S3Client } from '@aws-sdk/client-s3';
import { S3Service } from './s3.service';

jest.mock('@aws-sdk/client-s3');

type NamedCommand = { constructor: { name: string } };

describe('S3Service', () => {
  const mockSend = jest.fn();
  let config: ConfigService;

  beforeEach(() => {
    jest.clearAllMocks();
    (S3Client as unknown as jest.Mock).mockImplementation(() => ({
      send: mockSend,
    }));
    mockSend.mockImplementation((cmd: { constructor: { name: string } }) => {
      if (cmd.constructor.name === 'HeadBucketCommand') {
        return Promise.reject(new Error('NoSuchBucket'));
      }
      return Promise.resolve({});
    });
    config = {
      get: jest.fn((key: string, def?: string) => {
        const map: Record<string, string> = {
          S3_ENDPOINT: 'http://127.0.0.1:9000',
          S3_REGION: 'us-east-1',
          S3_ACCESS_KEY: 'k',
          S3_SECRET_KEY: 's',
          S3_BUCKET: 'my-bucket',
          S3_PUBLIC_BASE_URL: 'http://localhost:9000/my-bucket/',
        };
        return map[key] ?? def ?? '';
      }),
    } as unknown as ConfigService;
  });

  it('ensureBucket creates bucket when HeadBucket fails', async () => {
    const service = new S3Service(config);
    await service.ensureBucket();
    expect(mockSend).toHaveBeenCalled();
    const calls = mockSend.mock.calls as Array<[object]>;
    const first = calls[0]?.[0] as { constructor: { name: string } };
    const second = calls[1]?.[0] as { constructor: { name: string } };
    expect(first?.constructor.name).toBe('HeadBucketCommand');
    expect(second?.constructor.name).toBe('CreateBucketCommand');
  });

  it('onModuleInit sets public read policy when bucket already exists', async () => {
    mockSend.mockResolvedValue({});
    const service = new S3Service(config);
    await service.onModuleInit();
    const names = (mockSend.mock.calls as Array<[NamedCommand]>).map(
      (c) => c[0].constructor.name,
    );
    expect(names).toEqual(['HeadBucketCommand', 'PutBucketPolicyCommand']);
  });

  it('onModuleInit creates bucket then applies public read policy', async () => {
    mockSend.mockImplementation((cmd: { constructor: { name: string } }) => {
      if (cmd.constructor.name === 'HeadBucketCommand') {
        return Promise.reject(new Error('NoSuchBucket'));
      }
      return Promise.resolve({});
    });
    const service = new S3Service(config);
    await service.onModuleInit();
    const names = (mockSend.mock.calls as Array<[NamedCommand]>).map(
      (c) => c[0].constructor.name,
    );
    expect(names).toEqual([
      'HeadBucketCommand',
      'CreateBucketCommand',
      'PutBucketPolicyCommand',
    ]);
  });

  it('putObject sends PutObjectCommand', async () => {
    mockSend.mockResolvedValue({});
    const service = new S3Service(config);
    await service.putObject('key/path.png', Buffer.from('x'), 'image/png');
    const lastCall = mockSend.mock.calls.at(-1) as [object] | undefined;
    const last = lastCall?.[0] as { constructor: { name: string } };
    expect(last?.constructor.name).toBe('PutObjectCommand');
  });

  it('publicUrlForKey maps localhost to 127.0.0.1, trims base slash, joins key', () => {
    const service = new S3Service(config);
    expect(service.publicUrlForKey('a/b.png')).toBe(
      'http://127.0.0.1:9000/my-bucket/a/b.png',
    );
  });

  it('publicUrlForKey keeps 127.0.0.1 when base already uses loopback', () => {
    const cfg = {
      get: jest.fn((key: string, def?: string) => {
        const map: Record<string, string> = {
          S3_ENDPOINT: 'http://127.0.0.1:9000',
          S3_REGION: 'us-east-1',
          S3_ACCESS_KEY: 'k',
          S3_SECRET_KEY: 's',
          S3_BUCKET: 'b',
          S3_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/b/',
        };
        return map[key] ?? def ?? '';
      }),
    } as unknown as ConfigService;
    const service = new S3Service(cfg);
    expect(service.publicUrlForKey('x.png')).toBe(
      'http://127.0.0.1:9000/b/x.png',
    );
  });
});
