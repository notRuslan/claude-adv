import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Редактирование профиля',
};

export default function ProfileEditLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
