import { parseMaxFileSizeBytes } from './parse-max-file-size-bytes';

describe('parseMaxFileSizeBytes', () => {
  it('returns the parsed value for a valid positive integer string', () => {
    expect(parseMaxFileSizeBytes('10485760')).toBe(10485760);
  });

  it('throws when the value is undefined', () => {
    expect(() => parseMaxFileSizeBytes(undefined)).toThrow(
      'MAX_FILE_SIZE_BYTES must be a positive number',
    );
  });

  it('throws when the value is not a number', () => {
    expect(() => parseMaxFileSizeBytes('not-a-number')).toThrow(
      'MAX_FILE_SIZE_BYTES must be a positive number',
    );
  });

  it('throws when the value is zero', () => {
    expect(() => parseMaxFileSizeBytes('0')).toThrow(
      'MAX_FILE_SIZE_BYTES must be a positive number',
    );
  });

  it('throws when the value is negative', () => {
    expect(() => parseMaxFileSizeBytes('-1')).toThrow(
      'MAX_FILE_SIZE_BYTES must be a positive number',
    );
  });
});
