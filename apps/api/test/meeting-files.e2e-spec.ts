import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { PrismaService } from './../src/prisma/prisma.service';

const ORGANIZER_EMAIL = 'organizer@example.com';
const OUTSIDER_EMAIL = 'outsider@example.com';
const PASSWORD = 'password123';
const SAMPLE_FILE_PATH = path.join(__dirname, 'fixtures', 'sample.txt');
const NON_EXISTENT_MEETING_ID = '00000000-0000-0000-0000-000000000000';

interface MeetingResponseBody {
  id: string;
}

interface MeetingFileResponseBody {
  id: string;
  originalName: string;
  size: number;
  mimeType: string;
  meetingId: string;
}

describe('Meeting files (e2e)', () => {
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

  const uploadFile = (token: string, meetingId: string) =>
    request(app.getHttpServer())
      .post(`/meetings/${meetingId}/files`)
      .set('Authorization', `Bearer ${token}`)
      .attach('file', SAMPLE_FILE_PATH);

  describe('POST /meetings/:id/files', () => {
    it('lets the organizer upload a file and persists it to disk and the database', async () => {
      const organizerToken = await registerAndLogin(ORGANIZER_EMAIL);
      const meetingId = await createMeeting(organizerToken);

      const response = await uploadFile(organizerToken, meetingId).expect(201);

      const body = response.body as MeetingFileResponseBody;
      expect(body.originalName).toBe('sample.txt');
      expect(body.meetingId).toBe(meetingId);
      expect(body.size).toBeGreaterThan(0);

      const stored = await prisma.meetingFile.findUnique({
        where: { id: body.id },
      });
      expect(stored).not.toBeNull();
      expect(stored?.originalName).toBe('sample.txt');

      const uploadsDir = process.env.UPLOADS_DIR as string;
      const storedPath = path.join(uploadsDir, stored!.storedName);
      expect(fs.existsSync(storedPath)).toBe(true);
    });

    it('rejects the request when the caller is not the organizer', async () => {
      const organizerToken = await registerAndLogin(ORGANIZER_EMAIL);
      const outsiderToken = await registerAndLogin(OUTSIDER_EMAIL);
      const meetingId = await createMeeting(organizerToken);

      await uploadFile(outsiderToken, meetingId).expect(403);
    });

    it('returns 404 when the meeting does not exist', async () => {
      const organizerToken = await registerAndLogin(ORGANIZER_EMAIL);

      await uploadFile(organizerToken, NON_EXISTENT_MEETING_ID).expect(404);
    });

    it('rejects the request when no file is attached', async () => {
      const organizerToken = await registerAndLogin(ORGANIZER_EMAIL);
      const meetingId = await createMeeting(organizerToken);

      await request(app.getHttpServer())
        .post(`/meetings/${meetingId}/files`)
        .set('Authorization', `Bearer ${organizerToken}`)
        .expect(400);
    });

    it('rejects the request when unauthenticated', async () => {
      const organizerToken = await registerAndLogin(ORGANIZER_EMAIL);
      const meetingId = await createMeeting(organizerToken);

      // No .attach() here: JwtAuthGuard rejects before the multipart body
      // interceptor runs, and an unconsumed multipart stream on a keep-alive
      // connection causes a raw ECONNRESET instead of a clean HTTP response.
      await request(app.getHttpServer())
        .post(`/meetings/${meetingId}/files`)
        .expect(401);
    });
  });
});
