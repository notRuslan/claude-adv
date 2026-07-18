'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Avatar } from '@heroui/react';

import { getAccessToken } from '@/lib/auth';
import { fetchCurrentUserProfile } from '@/lib/profile';
import type { UserProfile } from '@/lib/profile';
import styles from './Header.module.css';

const API_URL = process.env.NEXT_PUBLIC_API_URL;

function resolveAvatarUrl(avatarUrl: string): string {
  return /^https?:\/\//.test(avatarUrl) ? avatarUrl : `${API_URL}${avatarUrl}`;
}

export default function Header() {
  const [profile, setProfile] = useState<UserProfile | null>(null);

  useEffect(() => {
    const loadProfile = async () => {
      const token = getAccessToken();
      if (!token) {
        return;
      }

      try {
        const response = await fetchCurrentUserProfile(token);
        if (!response.ok) {
          return;
        }
        const data: UserProfile = await response.json();
        setProfile(data);
      } catch {
        // Header stays hidden if the profile can't be fetched.
      }
    };
    void loadProfile();
  }, []);

  if (!profile) {
    return null;
  }

  return (
    <header className={styles.header}>
      <Link className={styles.identityLink} href="/profile">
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
        <span className={styles.name}>{profile.name}</span>
      </Link>
    </header>
  );
}
