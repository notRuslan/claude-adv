import { buildContentDisposition } from './content-disposition';

describe('buildContentDisposition', () => {
  it('builds an ascii filename and a UTF-8 extended filename for a plain name', () => {
    expect(buildContentDisposition('sample.txt')).toBe(
      `attachment; filename="sample.txt"; filename*=UTF-8''sample.txt`,
    );
  });

  it('strips double quotes and backslashes from the ascii fallback filename', () => {
    const header = buildContentDisposition('weird "name".txt');

    const quotedSegment = /filename="([^"]*)"/.exec(header)?.[1];
    expect(quotedSegment).toBe('weird _name_.txt');
  });

  it('percent-encodes the extended filename so it survives byte-for-byte', () => {
    const header = buildContentDisposition('weird "name".txt');

    expect(header).toContain(
      `filename*=UTF-8''${encodeURIComponent('weird "name".txt')}`,
    );
  });

  it('percent-encodes non-ascii characters in the extended filename', () => {
    const header = buildContentDisposition('отчёт.pdf');

    expect(header).toContain(
      `filename*=UTF-8''${encodeURIComponent('отчёт.pdf')}`,
    );
  });
});
