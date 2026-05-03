import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { S3Service } from '../src/storage/s3.service';

describe('App (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(S3Service)
      .useValue({
        onModuleInit: jest.fn().mockResolvedValue(undefined),
        ensureBucket: jest.fn().mockResolvedValue(undefined),
        putObject: jest.fn().mockResolvedValue(undefined),
        publicUrlForKey: jest.fn(
          (key: string) => `http://127.0.0.1:9000/b/${key}`,
        ),
        getPresignedPutObjectUrl: jest
          .fn()
          .mockResolvedValue('http://127.0.0.1:9000/presigned'),
        createMultipartUpload: jest
          .fn()
          .mockResolvedValue({ uploadId: 'test-upload-id' }),
        getPresignedUploadPartUrl: jest
          .fn()
          .mockResolvedValue('http://127.0.0.1:9000/part'),
        completeMultipartUpload: jest.fn().mockResolvedValue(undefined),
        abortMultipartUpload: jest.fn().mockResolvedValue(undefined),
        headObject: jest.fn().mockResolvedValue({
          contentLength: 1,
          contentType: 'image/png',
        }),
      })
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('GET / returns hello', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
  });

  it('POST /auth/register with empty body returns 400', () => {
    return request(app.getHttpServer())
      .post('/auth/register')
      .send({})
      .expect(400);
  });

  it('POST /auth/login with invalid email returns 400', () => {
    return request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'not-an-email', password: 'x' })
      .expect(400);
  });

  it('POST /posts without Authorization returns 401', () => {
    return request(app.getHttpServer())
      .post('/posts')
      .send({ content: 'hello' })
      .expect(401);
  });

  it('GET /user/settings without Authorization returns 401', () => {
    return request(app.getHttpServer()).get('/user/settings').expect(401);
  });

  it('GET /posts returns feed shape', () => {
    return request(app.getHttpServer())
      .get('/posts')
      .expect(200)
      .expect((res) => {
        const body = res.body as { items: unknown; total: unknown };
        expect(body).toHaveProperty('items');
        expect(body).toHaveProperty('total');
        expect(Array.isArray(body.items)).toBe(true);
        expect(typeof body.total).toBe('number');
      });
  });
});
