'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Avatar } from '@heroui/react';

import { getAccessToken, getCurrentUser } from '@/lib/auth';
import type { CurrentUser } from '@/lib/auth';
import styles from './Header.module.css';

export default function Header() {
  const [user, setUser] = useState<CurrentUser | null>(null);

  useEffect(() => {
    const loadUser = async () => {
      const token = getAccessToken();
      setUser(token ? getCurrentUser(token) : null);
    };
    void loadUser();
  }, []);

  if (!user) {
    return null;
  }

  return (
    <header className={styles.header}>
      <Link className={styles.identityLink} href="/profile">
        <Avatar className={styles.avatar}>
          <Avatar.Fallback>
            {user.email.charAt(0).toUpperCase()}
          </Avatar.Fallback>
        </Avatar>
        <span className={styles.name}>{user.email}</span>
      </Link>
    </header>
  );
}
