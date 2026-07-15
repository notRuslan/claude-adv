import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { PrismaService } from './../src/prisma/prisma.service';

const ORGANIZER_EMAIL = 'organizer@example.com';
const PARTICIPANT_EMAIL = 'participant@example.com';
const OUTSIDER_EMAIL = 'outsider@example.com';
const PASSWORD = 'password123';
const SAMPLE_FILE_PATH = path.join(__dirname, 'fixtures', 'sample.txt');
const SAMPLE_FILE_CONTENT = fs.readFileSync(SAMPLE_FILE_PATH, 'utf-8');
const NON_EXISTENT_MEETING_ID = '00000000-0000-0000-0000-000000000000';
const NON_EXISTENT_FILE_ID = '00000000-0000-0000-0000-000000000001';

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

describe('Meeting file listing and download (e2e)', () => {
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

  const createMeeting = async (
    token: string,
    participants: string[] = [],
  ): Promise<string> => {
    const response = await request(app.getHttpServer())
      .post('/meetings')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Sprint planning',
        date: '2026-08-01T10:00:00.000Z',
        participants,
      })
      .expect(201);

    return (response.body as MeetingResponseBody).id;
  };

  const uploadFile = async (
    token: string,
    meetingId: string,
  ): Promise<MeetingFileResponseBody> => {
    const response = await request(app.getHttpServer())
      .post(`/meetings/${meetingId}/files`)
      .set('Authorization', `Bearer ${token}`)
      .attach('file', SAMPLE_FILE_PATH)
      .expect(201);

    return response.body as MeetingFileResponseBody;
  };

  describe('GET /meetings/:id/files', () => {
    it('lets the organizer list uploaded files', async () => {
      const organizerToken = await registerAndLogin(ORGANIZER_EMAIL);
      const meetingId = await createMeeting(organizerToken);
      const file = await uploadFile(organizerToken, meetingId);

      const response = await request(app.getHttpServer())
        .get(`/meetings/${meetingId}/files`)
        .set('Authorization', `Bearer ${organizerToken}`)
        .expect(200);

      const body = response.body as MeetingFileResponseBody[];
      expect(body).toHaveLength(1);
      expect(body[0].id).toBe(file.id);
      expect(body[0].originalName).toBe('sample.txt');
      expect(body[0].size).toBeGreaterThan(0);
    });

    it('does not expose internal storage fields', async () => {
      const organizerToken = await registerAndLogin(ORGANIZER_EMAIL);
      const meetingId = await createMeeting(organizerToken);
      await uploadFile(organizerToken, meetingId);

      const response = await request(app.getHttpServer())
        .get(`/meetings/${meetingId}/files`)
        .set('Authorization', `Bearer ${organizerToken}`)
        .expect(200);

      const body = response.body as Record<string, unknown>[];
      expect(body[0]).not.toHaveProperty('storedName');
      expect(body[0]).not.toHaveProperty('uploadedById');
    });

    it('lets a participant list uploaded files', async () => {
      const organizerToken = await registerAndLogin(ORGANIZER_EMAIL);
      const participantToken = await registerAndLogin(PARTICIPANT_EMAIL);
      const meetingId = await createMeeting(organizerToken, [
        PARTICIPANT_EMAIL,
      ]);
      await uploadFile(organizerToken, meetingId);

      const response = await request(app.getHttpServer())
        .get(`/meetings/${meetingId}/files`)
        .set('Authorization', `Bearer ${participantToken}`)
        .expect(200);

      expect(response.body as MeetingFileResponseBody[]).toHaveLength(1);
    });

    it('rejects the request when the caller has no access to the meeting', async () => {
      const organizerToken = await registerAndLogin(ORGANIZER_EMAIL);
      const outsiderToken = await registerAndLogin(OUTSIDER_EMAIL);
      const meetingId = await createMeeting(organizerToken);

      await request(app.getHttpServer())
        .get(`/meetings/${meetingId}/files`)
        .set('Authorization', `Bearer ${outsiderToken}`)
        .expect(403);
    });

    it('returns 404 when the meeting does not exist', async () => {
      const organizerToken = await registerAndLogin(ORGANIZER_EMAIL);

      await request(app.getHttpServer())
        .get(`/meetings/${NON_EXISTENT_MEETING_ID}/files`)
        .set('Authorization', `Bearer ${organizerToken}`)
        .expect(404);
    });
  });

  describe('GET /meetings/:id/files/:fileId', () => {
    it('lets the organizer download a file', async () => {
      const organizerToken = await registerAndLogin(ORGANIZER_EMAIL);
      const meetingId = await createMeeting(organizerToken);
      const file = await uploadFile(organizerToken, meetingId);

      const response = await request(app.getHttpServer())
        .get(`/meetings/${meetingId}/files/${file.id}`)
        .set('Authorization', `Bearer ${organizerToken}`)
        .expect(200);

      expect(response.text).toBe(SAMPLE_FILE_CONTENT);
      expect(response.headers['content-disposition']).toContain('sample.txt');
    });

    it('includes a UTF-8 extended filename alongside the ascii one', async () => {
      const organizerToken = await registerAndLogin(ORGANIZER_EMAIL);
      const meetingId = await createMeeting(organizerToken);
      const file = await uploadFile(organizerToken, meetingId);

      const response = await request(app.getHttpServer())
        .get(`/meetings/${meetingId}/files/${file.id}`)
        .set('Authorization', `Bearer ${organizerToken}`)
        .expect(200);

      const disposition = response.headers['content-disposition'] as string;
      expect(disposition).toContain(
        `filename*=UTF-8''${encodeURIComponent('sample.txt')}`,
      );
    });

    it('lets a participant download a file', async () => {
      const organizerToken = await registerAndLogin(ORGANIZER_EMAIL);
      const participantToken = await registerAndLogin(PARTICIPANT_EMAIL);
      const meetingId = await createMeeting(organizerToken, [
        PARTICIPANT_EMAIL,
      ]);
      const file = await uploadFile(organizerToken, meetingId);

      const response = await request(app.getHttpServer())
        .get(`/meetings/${meetingId}/files/${file.id}`)
        .set('Authorization', `Bearer ${participantToken}`)
        .expect(200);

      expect(response.text).toBe(SAMPLE_FILE_CONTENT);
    });

    it('rejects the request when the caller has no access to the meeting', async () => {
      const organizerToken = await registerAndLogin(ORGANIZER_EMAIL);
      const outsiderToken = await registerAndLogin(OUTSIDER_EMAIL);
      const meetingId = await createMeeting(organizerToken);
      const file = await uploadFile(organizerToken, meetingId);

      await request(app.getHttpServer())
        .get(`/meetings/${meetingId}/files/${file.id}`)
        .set('Authorization', `Bearer ${outsiderToken}`)
        .expect(403);
    });

    it('returns 404 when the meeting does not exist', async () => {
      const organizerToken = await registerAndLogin(ORGANIZER_EMAIL);

      await request(app.getHttpServer())
        .get(
          `/meetings/${NON_EXISTENT_MEETING_ID}/files/${NON_EXISTENT_FILE_ID}`,
        )
        .set('Authorization', `Bearer ${organizerToken}`)
        .expect(404);
    });

    it('returns 404 when the file does not exist', async () => {
      const organizerToken = await registerAndLogin(ORGANIZER_EMAIL);
      const meetingId = await createMeeting(organizerToken);

      await request(app.getHttpServer())
        .get(`/meetings/${meetingId}/files/${NON_EXISTENT_FILE_ID}`)
        .set('Authorization', `Bearer ${organizerToken}`)
        .expect(404);
    });
  });
});
