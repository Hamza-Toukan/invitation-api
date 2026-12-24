/** Preview URLs contain bearer credentials. Use this form for request logs and error paths. */
export function redactPreviewUrl(url: string): string {
  return url.replace(/(\/invitation-previews\/)[^/?#]+(?:[?#].*)?$/, '$1[REDACTED]');
}
