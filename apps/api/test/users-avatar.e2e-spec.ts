import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { PrismaService } from './../src/prisma/prisma.service';

const EMAIL = 'user@example.com';
const PASSWORD = 'password123';
const AVATAR_FILE_PATH = path.join(__dirname, 'fixtures', 'avatar.png');

interface AvatarUploadResponseBody {
  filename: string;
  originalName: string;
  size: number;
  mimeType: string;
  avatarUrl: string;
}

describe('Avatar upload (e2e)', () => {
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
    await prisma.user.deleteMany();

    const uploadsDir = process.env.UPLOADS_DIR;
    if (uploadsDir) {
      await fs.promises.rm(uploadsDir, { recursive: true, force: true });
    }

    await app.close();
  });

  const register = async (email: string): Promise<string> => {
    const response = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email, password: PASSWORD })
      .expect(201);

    return (response.body as { accessToken: string }).accessToken;
  };

  const uploadAvatar = (token: string) =>
    request(app.getHttpServer())
      .post('/users/me/avatar')
      .set('Authorization', `Bearer ${token}`)
      .attach('avatar', AVATAR_FILE_PATH);

  describe('POST /users/me/avatar', () => {
    it('lets the authenticated user upload an avatar image and stores it to disk', async () => {
      const token = await register(EMAIL);

      const response = await uploadAvatar(token).expect(201);

      const body = response.body as AvatarUploadResponseBody;
      expect(body.originalName).toBe('avatar.png');
      expect(body.mimeType).toBe('image/png');
      expect(body.size).toBeGreaterThan(0);
      expect(body.filename).toMatch(/\.png$/);
      expect(body.avatarUrl).toBe(`/uploads/avatars/${body.filename}`);

      const uploadsDir = process.env.UPLOADS_DIR as string;
      const storedPath = path.join(uploadsDir, 'avatars', body.filename);
      expect(fs.existsSync(storedPath)).toBe(true);

      const profileResponse = await request(app.getHttpServer())
        .get('/users/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect((profileResponse.body as { avatarUrl: string }).avatarUrl).toBe(
        body.avatarUrl,
      );
    });

    it('rejects the request when no file is attached', async () => {
      const token = await register(EMAIL);

      await request(app.getHttpServer())
        .post('/users/me/avatar')
        .set('Authorization', `Bearer ${token}`)
        .expect(400);
    });

    it('rejects the request when unauthenticated', async () => {
      // No .attach() here: JwtAuthGuard rejects before the multipart body
      // interceptor runs, and an unconsumed multipart stream on a keep-alive
      // connection causes a raw ECONNRESET instead of a clean HTTP response.
      await request(app.getHttpServer()).post('/users/me/avatar').expect(401);
    });
  });
});
