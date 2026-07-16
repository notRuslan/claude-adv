'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Alert, Card } from '@heroui/react';

import { clearAccessToken, getAccessToken, getCurrentUser } from '@/lib/auth';
import { formatFileSize, formatMeetingDate } from '@/lib/format';
import styles from './page.module.css';

const API_URL = process.env.NEXT_PUBLIC_API_URL;

type Meeting = {
  id: string;
  title: string;
  date: string;
  organizerId: string;
  participants: { id: string; email: string }[];
};

type MeetingFile = {
  id: string;
  originalName: string;
  size: number;
  mimeType: string;
  uploadedAt: string;
  meetingId: string;
};

type PageStatus = 'loading' | 'not-found' | 'forbidden' | 'error' | 'ready';

export default function MeetingDetailsPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const meetingId = params.id;

  const [status, setStatus] = useState<PageStatus>('loading');
  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const [files, setFiles] = useState<MeetingFile[] | null>(null);

  useEffect(() => {
    const token = getAccessToken();
    if (!token) {
      router.replace('/login');
      return;
    }

    const user = getCurrentUser(token);
    if (!user) {
      clearAccessToken();
      router.replace('/login');
      return;
    }

    const loadMeeting = async () => {
      try {
        const [meetingResponse, filesResponse] = await Promise.all([
          fetch(`${API_URL}/meetings/${meetingId}`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch(`${API_URL}/meetings/${meetingId}/files`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
        ]);

        if (meetingResponse.status === 401 || filesResponse.status === 401) {
          clearAccessToken();
          router.replace('/login');
          return;
        }

        if (meetingResponse.status === 404) {
          setStatus('not-found');
          return;
        }

        if (meetingResponse.status === 403) {
          setStatus('forbidden');
          return;
        }

        if (!meetingResponse.ok || !filesResponse.ok) {
          setStatus('error');
          return;
        }

        const meetingData: Meeting = await meetingResponse.json();
        const filesData: MeetingFile[] = await filesResponse.json();
        setMeeting(meetingData);
        setFiles(filesData);
        setStatus('ready');
      } catch {
        setStatus('error');
      }
    };

    void loadMeeting();
  }, [meetingId, router]);

  if (status === 'loading') {
    return <div className={styles.loadingState} />;
  }

  if (status === 'not-found' || status === 'forbidden') {
    return (
      <div className={styles.page}>
        <div className={styles.container}>
          <Link className={styles.backLink} href="/">
            ← Назад
          </Link>
          <p className={styles.emptyState}>
            {status === 'not-found' ? 'Встреча не найдена' : 'Доступ запрещён'}
          </p>
        </div>
      </div>
    );
  }

  if (status === 'error' || !meeting || !files) {
    return (
      <div className={styles.page}>
        <div className={styles.container}>
          <Link className={styles.backLink} href="/">
            ← Назад
          </Link>
          <Alert aria-live="assertive" role="alert" status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>
                Не удалось загрузить встречу. Попробуйте позже.
              </Alert.Description>
            </Alert.Content>
          </Alert>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.container}>
        <Link className={styles.backLink} href="/">
          ← Назад
        </Link>

        <header className={styles.header}>
          <h1 className={styles.title}>{meeting.title}</h1>
          <span className={styles.meetingDate}>
            {formatMeetingDate(meeting.date)}
          </span>
        </header>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Файлы встречи</h2>
          {files.length === 0 ? (
            <p className={styles.emptyState}>Файлы пока не загружены</p>
          ) : (
            <ul className={styles.fileList}>
              {files.map((file) => (
                <li key={file.id}>
                  <Card>
                    <Card.Content className="flex min-w-0 flex-col gap-1">
                      <span className="min-w-0 truncate font-medium">
                        {file.originalName}
                      </span>
                      <span className={styles.fileMeta}>
                        {formatFileSize(file.size)} ·{' '}
                        {formatMeetingDate(file.uploadedAt)}
                      </span>
                    </Card.Content>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
