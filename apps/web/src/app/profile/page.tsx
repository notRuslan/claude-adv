'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Alert, Avatar, Button } from '@heroui/react';

import { clearAccessToken, getAccessToken } from '@/lib/auth';
import { fetchCurrentUserProfile } from '@/lib/profile';
import type { UserProfile } from '@/lib/profile';
import styles from './page.module.css';

const API_URL = process.env.NEXT_PUBLIC_API_URL;

type PageStatus = 'loading' | 'error' | 'ready';

function resolveAvatarUrl(avatarUrl: string): string {
  return /^https?:\/\//.test(avatarUrl) ? avatarUrl : `${API_URL}${avatarUrl}`;
}

export default function ProfilePage() {
  const router = useRouter();
  const [status, setStatus] = useState<PageStatus>('loading');
  const [profile, setProfile] = useState<UserProfile | null>(null);

  useEffect(() => {
    const token = getAccessToken();
    if (!token) {
      router.replace('/login');
      return;
    }

    const loadProfile = async () => {
      try {
        const response = await fetchCurrentUserProfile(token);

        if (response.status === 401) {
          clearAccessToken();
          router.replace('/login');
          return;
        }

        if (!response.ok) {
          setStatus('error');
          return;
        }

        const data: UserProfile = await response.json();
        setProfile(data);
        setStatus('ready');
      } catch {
        setStatus('error');
      }
    };

    void loadProfile();
  }, [router]);

  if (status === 'loading') {
    return <div className={styles.loadingState} />;
  }

  if (status === 'error' || !profile) {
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
                Не удалось загрузить профиль. Попробуйте позже.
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
          <Avatar className={styles.avatar}>
            {profile.avatarUrl ? (
              <Avatar.Image
                alt={profile.name}
                src={resolveAvatarUrl(profile.avatarUrl)}
              />
            ) : null}
            <Avatar.Fallback>
              {profile.name.charAt(0).toUpperCase()}
            </Avatar.Fallback>
          </Avatar>
          <div className={styles.identity}>
            <h1 className={styles.name}>{profile.name}</h1>
            <span className={styles.email}>{profile.email}</span>
          </div>
        </header>

        <Button
          className={styles.editButton}
          onPress={() => router.push('/profile/edit')}
          variant="secondary"
        >
          Редактировать профиль
        </Button>
      </div>
    </div>
  );
}
