import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { PrismaService } from './../src/prisma/prisma.service';

const ORGANIZER_EMAIL = 'organizer@example.com';
const PASSWORD = 'password123';

const ALLOWED_EXTENSIONS = [
  'mp4',
  'mov',
  'webm',
  'mp3',
  'm4a',
  'wav',
  'pdf',
  'docx',
  'xlsx',
  'pptx',
  'txt',
];

interface MeetingResponseBody {
  id: string;
}

describe('Meeting file validation (e2e)', () => {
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
    await prisma.meetingFile.deleteMany();
    await prisma.meeting.deleteMany();
    await prisma.user.deleteMany();
  });

  afterAll(async () => {
    await prisma.meetingFile.deleteMany();
    await prisma.meeting.deleteMany();
    await prisma.user.deleteMany();

    const uploadsDir = process.env.UPLOADS_DIR;
    if (uploadsDir) {
      await fs.promises.rm(uploadsDir, { recursive: true, force: true });
    }

    await app.close();
  });

  const registerAndLogin = async (email: string): Promise<string> => {
    const response = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email, password: PASSWORD })
      .expect(201);

    return (response.body as { accessToken: string }).accessToken;
  };

  const createMeeting = async (token: string): Promise<string> => {
    const response = await request(app.getHttpServer())
      .post('/meetings')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Sprint planning',
        date: '2026-08-01T10:00:00.000Z',
        participants: [],
      })
      .expect(201);

    return (response.body as MeetingResponseBody).id;
  };

  const uploadFilePath = (token: string, meetingId: string, filePath: string) =>
    request(app.getHttpServer())
      .post(`/meetings/${meetingId}/files`)
      .set('Authorization', `Bearer ${token}`)
      .attach('file', filePath);

  const uploadBuffer = (
    token: string,
    meetingId: string,
    buffer: Buffer,
    filename: string,
  ) =>
    request(app.getHttpServer())
      .post(`/meetings/${meetingId}/files`)
      .set('Authorization', `Bearer ${token}`)
      .attach('file', buffer, filename);

  describe('file type whitelist', () => {
    it.each(ALLOWED_EXTENSIONS)('accepts a .%s file', async (extension) => {
      const organizerToken = await registerAndLogin(ORGANIZER_EMAIL);
      const meetingId = await createMeeting(organizerToken);
      const filePath = path.join(__dirname, 'fixtures', `sample.${extension}`);

      await uploadFilePath(organizerToken, meetingId, filePath).expect(201);
    });

    it('rejects a disallowed file type', async () => {
      const organizerToken = await registerAndLogin(ORGANIZER_EMAIL);
      const meetingId = await createMeeting(organizerToken);
      const filePath = path.join(__dirname, 'fixtures', 'sample.exe');

      const before = await prisma.meetingFile.count();

      await uploadFilePath(organizerToken, meetingId, filePath).expect(400);

      const after = await prisma.meetingFile.count();
      expect(after).toBe(before);
    });

    it('accepts an allowed extension regardless of case', async () => {
      const organizerToken = await registerAndLogin(ORGANIZER_EMAIL);
      const meetingId = await createMeeting(organizerToken);

      await uploadBuffer(
        organizerToken,
        meetingId,
        Buffer.from('placeholder content'),
        'UPPERCASE.MP4',
      ).expect(201);
    });
  });

  describe('file size limit', () => {
    it('rejects a file exceeding the configured maximum size', async () => {
      const organizerToken = await registerAndLogin(ORGANIZER_EMAIL);
      const meetingId = await createMeeting(organizerToken);

      const maxSize = Number(process.env.MAX_FILE_SIZE_BYTES);
      const oversizedBuffer = Buffer.alloc(maxSize + 1);
      const uploadsDir = process.env.UPLOADS_DIR as string;
      const filesBefore = fs.existsSync(uploadsDir)
        ? fs.readdirSync(uploadsDir)
        : [];

      const before = await prisma.meetingFile.count();

      await uploadBuffer(
        organizerToken,
        meetingId,
        oversizedBuffer,
        'large.mp4',
      ).expect(413);

      const after = await prisma.meetingFile.count();
      expect(after).toBe(before);

      // multer aborts and discards the partial file itself on a
      // LIMIT_FILE_SIZE error; assert no orphaned file is left on disk.
      const filesAfter = fs.existsSync(uploadsDir)
        ? fs.readdirSync(uploadsDir)
        : [];
      expect(filesAfter).toEqual(filesBefore);
    });

    it('accepts a file within the configured maximum size', async () => {
      const organizerToken = await registerAndLogin(ORGANIZER_EMAIL);
      const meetingId = await createMeeting(organizerToken);

      const maxSize = Number(process.env.MAX_FILE_SIZE_BYTES);
      const withinLimitBuffer = Buffer.alloc(maxSize - 1);

      await uploadBuffer(
        organizerToken,
        meetingId,
        withinLimitBuffer,
        'within-limit.mp4',
      ).expect(201);
    });
  });
});
