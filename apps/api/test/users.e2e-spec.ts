import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { PrismaService } from './../src/prisma/prisma.service';

const EMAIL = 'user@example.com';
const PASSWORD = 'password123';

interface UserProfileResponseBody {
  name: string;
  email: string;
  avatarUrl: string | null;
}

describe('Users (e2e)', () => {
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

  const register = async (email: string): Promise<string> => {
    const response = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email, password: PASSWORD })
      .expect(201);

    return (response.body as { accessToken: string }).accessToken;
  };

  const getMe = (token: string) =>
    request(app.getHttpServer())
      .get('/users/me')
      .set('Authorization', `Bearer ${token}`);

  const patchMe = (token: string, body: Record<string, unknown>) =>
    request(app.getHttpServer())
      .patch('/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send(body);

  describe('GET /users/me', () => {
    it('returns the profile of the authenticated user', async () => {
      const token = await register(EMAIL);

      const response = await getMe(token).expect(200);

      const body = response.body as UserProfileResponseBody;
      expect(body).toEqual({
        name: 'user',
        email: EMAIL,
        avatarUrl: null,
      });
    });

    it('returns 401 without a token', async () => {
      await request(app.getHttpServer()).get('/users/me').expect(401);
    });

    it('returns 401 with an invalid token', async () => {
      await request(app.getHttpServer())
        .get('/users/me')
        .set('Authorization', 'Bearer not-a-real-token')
        .expect(401);
    });
  });

  describe('PATCH /users/me', () => {
    it('updates the name and persists it', async () => {
      const token = await register(EMAIL);

      const response = await patchMe(token, { name: 'New Name' }).expect(200);

      const body = response.body as UserProfileResponseBody;
      expect(body).toEqual({
        name: 'New Name',
        email: EMAIL,
        avatarUrl: null,
      });

      const followUp = await getMe(token).expect(200);
      expect((followUp.body as UserProfileResponseBody).name).toBe('New Name');
    });

    it('trims surrounding whitespace before persisting', async () => {
      const token = await register(EMAIL);

      const response = await patchMe(token, { name: '  Trimmed  ' }).expect(
        200,
      );

      expect((response.body as UserProfileResponseBody).name).toBe('Trimmed');
    });

    it('rejects an empty name', async () => {
      const token = await register(EMAIL);

      await patchMe(token, { name: '' }).expect(400);
    });

    it('rejects a whitespace-only name', async () => {
      const token = await register(EMAIL);

      await patchMe(token, { name: '   ' }).expect(400);
    });

    it('returns 401 without a token', async () => {
      await request(app.getHttpServer())
        .patch('/users/me')
        .send({ name: 'New Name' })
        .expect(401);
    });
  });
});
