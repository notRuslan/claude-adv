import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { PrismaService } from './../src/prisma/prisma.service';

const JWT_SHAPE_REGEX = /^[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+$/;

const TEST_EMAIL = 'test@example.com';
const TEST_PASSWORD = 'password123';

describe('Auth (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    prisma = moduleFixture.get(PrismaService);
  });

  beforeEach(async () => {
    await prisma.user.deleteMany();
  });

  afterAll(async () => {
    await app.close();
  });

  const register = (body: Record<string, unknown>) =>
    request(app.getHttpServer()).post('/auth/register').send(body);

  const login = (body: Record<string, unknown>) =>
    request(app.getHttpServer()).post('/auth/login').send(body);

  const countUsersByEmail = (email: string): Promise<number> =>
    prisma.user.count({ where: { email } });

  describe('POST /auth/register', () => {
    it('creates a user and returns a JWT access token', async () => {
      const response = await register({
        email: TEST_EMAIL,
        password: TEST_PASSWORD,
      }).expect(201);

      const body = response.body as { accessToken: string };
      expect(Object.keys(body)).toEqual(['accessToken']);
      expect(body.accessToken).toMatch(JWT_SHAPE_REGEX);
      expect(await countUsersByEmail(TEST_EMAIL)).toBe(1);
    });

    it('rejects registration with an email that is already taken', async () => {
      await register({ email: TEST_EMAIL, password: TEST_PASSWORD }).expect(
        201,
      );

      await register({
        email: TEST_EMAIL,
        password: 'anotherPassword123',
      }).expect(409);

      expect(await countUsersByEmail(TEST_EMAIL)).toBe(1);
    });

    it('rejects an invalid email format', async () => {
      await register({
        email: 'not-an-email',
        password: TEST_PASSWORD,
      }).expect(400);
    });

    it('rejects a password shorter than 8 characters', async () => {
      await register({ email: TEST_EMAIL, password: 'short1' }).expect(400);
    });

    it.each([
      ['missing password', { email: TEST_EMAIL }],
      ['missing email', { password: TEST_PASSWORD }],
      ['empty body', {}],
    ])('rejects registration with %s', async (_description, body) => {
      await register(body).expect(400);
    });
  });

  describe('POST /auth/login', () => {
    it('logs in an existing user and returns a JWT access token', async () => {
      await register({ email: TEST_EMAIL, password: TEST_PASSWORD }).expect(
        201,
      );

      const response = await login({
        email: TEST_EMAIL,
        password: TEST_PASSWORD,
      }).expect(200);

      const body = response.body as { accessToken: string };
      expect(Object.keys(body)).toEqual(['accessToken']);
      expect(body.accessToken).toMatch(JWT_SHAPE_REGEX);
    });

    it('rejects login for a non-existent email and does not create a user', async () => {
      await login({
        email: 'nobody@example.com',
        password: TEST_PASSWORD,
      }).expect(401);

      expect(await countUsersByEmail('nobody@example.com')).toBe(0);

      // Cross-check: login never creates a user, so the same request
      // still fails the same way on a second attempt.
      await login({
        email: 'nobody@example.com',
        password: TEST_PASSWORD,
      }).expect(401);

      expect(await countUsersByEmail('nobody@example.com')).toBe(0);
    });

    it('rejects login with the wrong password', async () => {
      await register({ email: TEST_EMAIL, password: TEST_PASSWORD }).expect(
        201,
      );

      await login({
        email: TEST_EMAIL,
        password: 'wrongPassword123',
      }).expect(401);
    });

    it('rejects an invalid email format', async () => {
      await login({
        email: 'not-an-email',
        password: TEST_PASSWORD,
      }).expect(400);
    });

    it.each([
      ['missing password', { email: TEST_EMAIL }],
      ['missing email', { password: TEST_PASSWORD }],
      ['empty body', {}],
    ])('rejects login with %s', async (_description, body) => {
      await login(body).expect(400);
    });
  });
});
