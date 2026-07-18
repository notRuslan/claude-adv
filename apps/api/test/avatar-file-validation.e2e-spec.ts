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

const ALLOWED_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'gif'];

describe('Avatar file validation (e2e)', () => {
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

  const uploadBuffer = (token: string, buffer: Buffer, filename: string) =>
    request(app.getHttpServer())
      .post('/users/me/avatar')
      .set('Authorization', `Bearer ${token}`)
      .attach('avatar', buffer, filename);

  describe('file type whitelist', () => {
    it.each(ALLOWED_EXTENSIONS)('accepts a .%s file', async (extension) => {
      const token = await register(EMAIL);

      await uploadBuffer(
        token,
        Buffer.from('placeholder content'),
        `avatar.${extension}`,
      ).expect(201);
    });

    it('rejects a disallowed file type with a clear error message', async () => {
      const token = await register(EMAIL);
      const filePath = path.join(__dirname, 'fixtures', 'sample.exe');

      const response = await request(app.getHttpServer())
        .post('/users/me/avatar')
        .set('Authorization', `Bearer ${token}`)
        .attach('avatar', filePath)
        .expect(400);

      expect((response.body as { message: string }).message).toContain(
        'Unsupported file type',
      );

      const user = await prisma.user.findFirst({ where: { email: EMAIL } });
      expect(user?.avatarUrl).toBeNull();
    });

    it('accepts an allowed extension regardless of case', async () => {
      const token = await register(EMAIL);

      await uploadBuffer(
        token,
        Buffer.from('placeholder content'),
        'AVATAR.PNG',
      ).expect(201);
    });
  });

  describe('file size limit', () => {
    it('rejects a file exceeding the configured maximum size', async () => {
      const token = await register(EMAIL);
      const maxSize = Number(process.env.MAX_FILE_SIZE_BYTES);
      const oversizedBuffer = Buffer.alloc(maxSize + 1);

      const uploadsDir = process.env.UPLOADS_DIR as string;
      const avatarsDir = path.join(uploadsDir, 'avatars');
      const filesBefore = fs.existsSync(avatarsDir)
        ? fs.readdirSync(avatarsDir)
        : [];

      await uploadBuffer(token, oversizedBuffer, 'large.png').expect(413);

      const user = await prisma.user.findFirst({ where: { email: EMAIL } });
      expect(user?.avatarUrl).toBeNull();

      const filesAfter = fs.existsSync(avatarsDir)
        ? fs.readdirSync(avatarsDir)
        : [];
      expect(filesAfter).toEqual(filesBefore);
    });

    it('accepts a file within the configured maximum size', async () => {
      const token = await register(EMAIL);
      const maxSize = Number(process.env.MAX_FILE_SIZE_BYTES);
      const withinLimitBuffer = Buffer.alloc(maxSize - 1);

      await uploadBuffer(token, withinLimitBuffer, 'within-limit.png').expect(
        201,
      );
    });
  });
});
