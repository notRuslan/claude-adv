const API_URL = process.env.NEXT_PUBLIC_API_URL;

export type UserProfile = {
  name: string;
  email: string;
  avatarUrl: string | null;
};

export function fetchCurrentUserProfile(token: string): Promise<Response> {
  return fetch(`${API_URL}/users/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export function updateCurrentUserName(
  token: string,
  name: string,
): Promise<Response> {
  return fetch(`${API_URL}/users/me`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ name }),
  });
}

export function uploadCurrentUserAvatar(
  token: string,
  file: File,
): Promise<Response> {
  const formData = new FormData();
  formData.append('avatar', file);

  return fetch(`${API_URL}/users/me/avatar`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });
}

export function changeCurrentUserPassword(
  token: string,
  currentPassword: string,
  newPassword: string,
): Promise<Response> {
  return fetch(`${API_URL}/users/me/password`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}
