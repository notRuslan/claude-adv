'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Alert, Button, Card } from '@heroui/react';

import { clearAccessToken, getAccessToken, getCurrentUser } from '@/lib/auth';
import type { CurrentUser } from '@/lib/auth';
import { formatMeetingDate } from '@/lib/format';
import styles from './page.module.css';

const API_URL = process.env.NEXT_PUBLIC_API_URL;
const RECENT_MEETINGS_LIMIT = 3;

type Meeting = {
  id: string;
  title: string;
  date: string;
  organizerId: string;
  participants: { id: string; email: string }[];
};

function MeetingItem({
  meeting,
  currentUserId,
}: {
  meeting: Meeting;
  currentUserId: string;
}) {
  const isOrganizer = meeting.organizerId === currentUserId;
  const participantEmails = meeting.participants
    .map((participant) => participant.email)
    .join(', ');

  return (
    <Link className={styles.meetingCardLink} href={`/meetings/${meeting.id}`}>
      <Card>
        <Card.Content className="flex min-w-0 flex-col gap-1">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <span className="min-w-0 truncate font-medium">
              {meeting.title}
            </span>
            <span
              className={`${styles.roleBadge} ${isOrganizer ? styles.roleBadgeOrganizer : ''}`}
            >
              {isOrganizer ? 'Организатор' : 'Участник'}
            </span>
          </div>
          <span className={styles.meetingDate}>
            {formatMeetingDate(meeting.date)}
          </span>
          {participantEmails ? (
            <span className={styles.meetingParticipants}>
              Участники: {participantEmails}
            </span>
          ) : null}
        </Card.Content>
      </Card>
    </Link>
  );
}

export default function HomePage() {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [meetings, setMeetings] = useState<Meeting[] | null>(null);
  const [loadedAt, setLoadedAt] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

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

    const loadMeetings = async () => {
      setCurrentUser(user);

      try {
        const response = await fetch(`${API_URL}/meetings`, {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (response.status === 401) {
          clearAccessToken();
          router.replace('/login');
          return;
        }

        if (!response.ok) {
          setLoadError('Не удалось загрузить встречи. Попробуйте позже.');
          return;
        }

        const data: Meeting[] = await response.json();
        setMeetings(data);
        setLoadedAt(Date.now());
      } catch {
        setLoadError(
          'Не удалось связаться с сервером. Проверьте соединение и попробуйте снова.',
        );
      }
    };

    void loadMeetings();
  }, [router]);

  const onLogout = () => {
    clearAccessToken();
    router.push('/login');
  };

  if (!currentUser) {
    return <div className={styles.loadingState} />;
  }

  const sortedByDateAscending = meetings
    ? [...meetings].sort(
        (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
      )
    : null;

  const recentPastMeetings =
    meetings && loadedAt !== null
      ? [...meetings]
          .filter((meeting) => new Date(meeting.date).getTime() < loadedAt)
          .sort(
            (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
          )
          .slice(0, RECENT_MEETINGS_LIMIT)
      : null;

  return (
    <div className={styles.page}>
      <div className={styles.container}>
        <header className={styles.header}>
          <span className={styles.userEmail}>{currentUser.email}</span>
          <Button onPress={onLogout} variant="secondary">
            Выйти
          </Button>
        </header>

        {loadError ? (
          <Alert aria-live="assertive" role="alert" status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>{loadError}</Alert.Description>
            </Alert.Content>
          </Alert>
        ) : null}

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Все встречи</h2>
          {sortedByDateAscending ===
          null ? null : sortedByDateAscending.length === 0 ? (
            <p className={styles.emptyState}>У вас пока нет встреч</p>
          ) : (
            <ul className={styles.meetingList}>
              {sortedByDateAscending.map((meeting) => (
                <li key={meeting.id}>
                  <MeetingItem
                    currentUserId={currentUser.userId}
                    meeting={meeting}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>

        {recentPastMeetings && recentPastMeetings.length > 0 ? (
          <section className={styles.section}>
            <h2 className={styles.sectionTitle}>Последние встречи</h2>
            <ul className={styles.meetingList}>
              {recentPastMeetings.map((meeting) => (
                <li key={meeting.id}>
                  <MeetingItem
                    currentUserId={currentUser.userId}
                    meeting={meeting}
                  />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}
