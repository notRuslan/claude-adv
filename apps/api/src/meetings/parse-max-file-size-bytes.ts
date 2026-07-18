export function parseMaxFileSizeBytes(raw: string | undefined): number {
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(
      `MAX_FILE_SIZE_BYTES must be a positive number, got: ${JSON.stringify(raw)}`,
    );
  }
  return value;
}
