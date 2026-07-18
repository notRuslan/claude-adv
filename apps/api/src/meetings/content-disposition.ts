export function buildContentDisposition(originalName: string): string {
  const asciiFallback = originalName.replace(/[\\"]/g, '_');
  const encoded = encodeURIComponent(originalName);

  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}
