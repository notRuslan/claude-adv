import { test, expect, type Page, type Route } from '@playwright/test';

const API_URL = 'http://localhost:3001';
const MEETING_ID = 'meeting-1';

const MEETING = {
  id: MEETING_ID,
  title: 'Планёрка команды',
  date: '2026-07-20T10:00:00.000Z',
  organizerId: 'user-organizer',
  participants: [{ id: 'user-participant', email: 'participant@example.com' }],
};

const EXISTING_FILE = {
  id: 'file-1',
  originalName: 'agenda.pdf',
  size: 2048,
  mimeType: 'application/pdf',
  uploadedAt: '2026-07-19T09:00:00.000Z',
  meetingId: MEETING_ID,
};

const SECOND_FILE = {
  id: 'file-2',
  originalName: 'notes.txt',
  size: 512,
  mimeType: 'text/plain',
  uploadedAt: '2026-07-19T09:05:00.000Z',
  meetingId: MEETING_ID,
};

function buildFakeAccessToken(payload: { sub: string; email: string }) {
  const header = Buffer.from(
    JSON.stringify({ alg: 'none', typ: 'JWT' }),
  ).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.signature`;
}

async function mockMeeting(
  page: Page,
  onFileDownloadRequest?: (route: Route) => Promise<void>,
) {
  await page.route(`${API_URL}/meetings/${MEETING_ID}`, async (route) => {
    await route.fulfill({ status: 200, json: MEETING });
  });
  await page.route(`${API_URL}/meetings/${MEETING_ID}/files`, async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ status: 200, json: [EXISTING_FILE] });
      return;
    }
    await route.abort();
  });
  await page.route(
    `${API_URL}/meetings/${MEETING_ID}/files/${EXISTING_FILE.id}`,
    async (route) => {
      if (route.request().method() === 'GET' && onFileDownloadRequest) {
        await onFileDownloadRequest(route);
        return;
      }
      await route.abort();
    },
  );
}

async function signIn(page: Page, userId: string, email: string) {
  const token = buildFakeAccessToken({ sub: userId, email });
  await page.addInitScript((value) => {
    window.localStorage.setItem('accessToken', value);
  }, token);
}

test.describe('meeting details page - file download', () => {
  test('clicking a file downloads it via GET /meetings/:id/files/:fileId', async ({
    page,
  }) => {
    await signIn(page, MEETING.organizerId, 'organizer@example.com');
    await mockMeeting(page, async (route) => {
      await route.fulfill({
        status: 200,
        headers: {
          'content-type': 'application/pdf',
          'content-disposition': 'attachment; filename="agenda.pdf"',
        },
        body: Buffer.from('fake pdf content'),
      });
    });

    await page.goto(`/meetings/${MEETING_ID}`);

    const downloadPromise = page.waitForEvent('download');
    await page.getByText('agenda.pdf').click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toBe('agenda.pdf');
  });

  test('participant can also download a file', async ({ page }) => {
    const participant = MEETING.participants[0];
    await signIn(page, participant.id, participant.email);
    await mockMeeting(page, async (route) => {
      await route.fulfill({
        status: 200,
        headers: {
          'content-type': 'application/pdf',
          'content-disposition': 'attachment; filename="agenda.pdf"',
        },
        body: Buffer.from('fake pdf content'),
      });
    });

    await page.goto(`/meetings/${MEETING_ID}`);

    const downloadPromise = page.waitForEvent('download');
    await page.getByText('agenda.pdf').click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toBe('agenda.pdf');
  });

  test('shows an error and stays usable when the download fails', async ({
    page,
  }) => {
    await signIn(page, MEETING.organizerId, 'organizer@example.com');
    await mockMeeting(page, async (route) => {
      await route.fulfill({
        status: 404,
        json: {
          statusCode: 404,
          message: 'Файл не найден',
          error: 'Not Found',
        },
      });
    });

    await page.goto(`/meetings/${MEETING_ID}`);

    await page.getByText('agenda.pdf').click();

    await expect(page.getByText('Файл не найден')).toBeVisible();
    await expect(page.getByText('agenda.pdf')).toBeVisible();
  });

  test('downloading one file does not clear the in-progress indicator of another', async ({
    page,
  }) => {
    await signIn(page, MEETING.organizerId, 'organizer@example.com');

    await page.route(`${API_URL}/meetings/${MEETING_ID}`, async (route) => {
      await route.fulfill({ status: 200, json: MEETING });
    });
    await page.route(
      `${API_URL}/meetings/${MEETING_ID}/files`,
      async (route) => {
        if (route.request().method() === 'GET') {
          await route.fulfill({
            status: 200,
            json: [EXISTING_FILE, SECOND_FILE],
          });
          return;
        }
        await route.abort();
      },
    );

    let resolveFirst: () => void;
    const firstRequested = new Promise<void>((resolve) => {
      resolveFirst = resolve;
    });
    await page.route(
      `${API_URL}/meetings/${MEETING_ID}/files/${EXISTING_FILE.id}`,
      async (route) => {
        resolveFirst();
        await new Promise((resolve) => setTimeout(resolve, 300));
        await route.fulfill({
          status: 200,
          headers: {
            'content-type': 'application/pdf',
            'content-disposition': 'attachment; filename="agenda.pdf"',
          },
          body: Buffer.from('fake pdf content'),
        });
      },
    );
    await page.route(
      `${API_URL}/meetings/${MEETING_ID}/files/${SECOND_FILE.id}`,
      async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 900));
        await route.fulfill({
          status: 200,
          headers: {
            'content-type': 'text/plain',
            'content-disposition': 'attachment; filename="notes.txt"',
          },
          body: Buffer.from('fake notes content'),
        });
      },
    );

    await page.goto(`/meetings/${MEETING_ID}`);

    const firstDownload = page.waitForEvent('download');
    await page.getByText('agenda.pdf').click();
    await firstRequested;

    const secondDownload = page.waitForEvent('download');
    await page.getByText('notes.txt').click();

    // The first (faster) download finishes while the second is still in flight.
    await firstDownload;

    // The second file must still show its in-progress state — a shared
    // "clear on any finish" bug would wipe this out prematurely.
    const secondFileItem = page.locator('li', { hasText: 'notes.txt' });
    await expect(secondFileItem.getByText('Скачивание…')).toBeVisible();

    await secondDownload;
    await expect(secondFileItem.getByText('Скачивание…')).toHaveCount(0);
  });
});
