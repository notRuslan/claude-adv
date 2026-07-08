import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { PrismaService } from './../src/prisma/prisma.service';

const ORGANIZER_EMAIL = 'organizer@example.com';
const PARTICIPANT_EMAIL = 'participant@example.com';
const OUTSIDER_EMAIL = 'outsider@example.com';
const PASSWORD = 'password123';

interface MeetingResponseBody {
  id: string;
  title: string;
  date: string;
}

describe('Meetings (e2e)', () => {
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
    await prisma.meeting.deleteMany();
    await prisma.user.deleteMany();
  });

  afterAll(async () => {
    await app.close();
  });

  const registerAndLogin = async (email: string): Promise<string> => {
    const response = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email, password: PASSWORD })
      .expect(201);

    return (response.body as { accessToken: string }).accessToken;
  };

  const createMeeting = (token: string, body: Record<string, unknown>) =>
    request(app.getHttpServer())
      .post('/meetings')
      .set('Authorization', `Bearer ${token}`)
      .send(body);

  const listMeetings = (token: string) =>
    request(app.getHttpServer())
      .get('/meetings')
      .set('Authorization', `Bearer ${token}`);

  const getMeeting = (token: string, id: string) =>
    request(app.getHttpServer())
      .get(`/meetings/${id}`)
      .set('Authorization', `Bearer ${token}`);

  describe('POST /meetings', () => {
    it('creates a meeting with the caller as organizer', async () => {
      const organizerToken = await registerAndLogin(ORGANIZER_EMAIL);
      await registerAndLogin(PARTICIPANT_EMAIL);

      const response = await createMeeting(organizerToken, {
        title: 'Sprint planning',
        date: '2026-08-01T10:00:00.000Z',
        participants: [PARTICIPANT_EMAIL],
      }).expect(201);

      const body = response.body as MeetingResponseBody;
      expect(typeof body.id).toBe('string');
      expect(body.title).toBe('Sprint planning');
      expect(body.date).toBe('2026-08-01T10:00:00.000Z');
    });

    it('rejects the request when unauthenticated', async () => {
      await createMeeting('', {
        title: 'Sprint planning',
        date: '2026-08-01T10:00:00.000Z',
        participants: [],
      }).expect(401);
    });

    it('rejects a participant email that is not a registered user', async () => {
      const organizerToken = await registerAndLogin(ORGANIZER_EMAIL);

      await createMeeting(organizerToken, {
        title: 'Sprint planning',
        date: '2026-08-01T10:00:00.000Z',
        participants: ['ghost@example.com'],
      }).expect(400);
    });

    it.each([
      ['missing title', { date: '2026-08-01T10:00:00.000Z', participants: [] }],
      ['missing date', { title: 'Sprint planning', participants: [] }],
      [
        'invalid date',
        {
          title: 'Sprint planning',
          date: 'not-a-date',
          participants: [],
        },
      ],
      [
        'non-array participants',
        {
          title: 'Sprint planning',
          date: '2026-08-01T10:00:00.000Z',
          participants: 'not-an-array',
        },
      ],
    ])('rejects meeting creation with %s', async (_description, body) => {
      const organizerToken = await registerAndLogin(ORGANIZER_EMAIL);

      await createMeeting(organizerToken, body).expect(400);
    });
  });

  describe('GET /meetings', () => {
    it("returns only the current user's meetings (as organizer or participant)", async () => {
      const organizerToken = await registerAndLogin(ORGANIZER_EMAIL);
      const participantToken = await registerAndLogin(PARTICIPANT_EMAIL);
      await registerAndLogin(OUTSIDER_EMAIL);

      const created = await createMeeting(organizerToken, {
        title: 'Sprint planning',
        date: '2026-08-01T10:00:00.000Z',
        participants: [PARTICIPANT_EMAIL],
      }).expect(201);
      const createdBody = created.body as MeetingResponseBody;

      const organizerList = await listMeetings(organizerToken).expect(200);
      const organizerMeetings = organizerList.body as MeetingResponseBody[];
      expect(organizerMeetings).toHaveLength(1);
      expect(organizerMeetings[0].id).toBe(createdBody.id);

      const participantList = await listMeetings(participantToken).expect(200);
      const participantMeetings = participantList.body as MeetingResponseBody[];
      expect(participantMeetings).toHaveLength(1);
      expect(participantMeetings[0].id).toBe(createdBody.id);

      const outsiderToken = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: OUTSIDER_EMAIL, password: PASSWORD })
        .expect(200)
        .then((res) => (res.body as { accessToken: string }).accessToken);

      const outsiderList = await listMeetings(outsiderToken).expect(200);
      expect(outsiderList.body).toEqual([]);
    });

    it('rejects the request when unauthenticated', async () => {
      await listMeetings('').expect(401);
    });
  });

  describe('GET /meetings/:id', () => {
    it('returns the meeting when the caller is the organizer', async () => {
      const organizerToken = await registerAndLogin(ORGANIZER_EMAIL);
      await registerAndLogin(PARTICIPANT_EMAIL);

      const created = await createMeeting(organizerToken, {
        title: 'Sprint planning',
        date: '2026-08-01T10:00:00.000Z',
        participants: [PARTICIPANT_EMAIL],
      }).expect(201);
      const createdBody = created.body as MeetingResponseBody;

      const response = await getMeeting(organizerToken, createdBody.id).expect(
        200,
      );
      const body = response.body as MeetingResponseBody;
      expect(body.id).toBe(createdBody.id);
    });

    it('returns 404 when the meeting does not exist', async () => {
      const organizerToken = await registerAndLogin(ORGANIZER_EMAIL);

      await getMeeting(
        organizerToken,
        '00000000-0000-0000-0000-000000000000',
      ).expect(404);
    });

    it('returns 403 when the meeting exists but belongs to someone else', async () => {
      const organizerToken = await registerAndLogin(ORGANIZER_EMAIL);
      const outsiderToken = await registerAndLogin(OUTSIDER_EMAIL);

      const created = await createMeeting(organizerToken, {
        title: 'Sprint planning',
        date: '2026-08-01T10:00:00.000Z',
        participants: [],
      }).expect(201);
      const createdBody = created.body as MeetingResponseBody;

      await getMeeting(outsiderToken, createdBody.id).expect(403);
    });

    it('rejects the request when unauthenticated', async () => {
      await getMeeting('', '00000000-0000-0000-0000-000000000000').expect(401);
    });
  });
});
