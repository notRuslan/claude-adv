export function formatMeetingDate(isoDate: string): string {
  return new Date(isoDate).toLocaleString('ru-RU', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

const FILE_SIZE_UNITS = ['КБ', 'МБ', 'ГБ'];

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} Б`;
  }

  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < FILE_SIZE_UNITS.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }

  return `${value.toFixed(1)} ${FILE_SIZE_UNITS[unitIndex]}`;
}
