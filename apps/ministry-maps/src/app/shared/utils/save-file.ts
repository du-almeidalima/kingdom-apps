import { isMobileDevice } from './user-agent';

export type SaveFileOutcome = 'shared' | 'cancelled' | 'downloaded';

export interface ShareAlternative {
  /** File name (including extension) for this share candidate. */
  fileName: string;
  /** MIME type for this share candidate. */
  type: string;
}

export interface ShareOrDownloadOptions {
  /** File name used for both the primary share candidate and the download fallback. */
  fileName: string;
  /** MIME type of the primary share candidate; defaults to `blob.type`. */
  type?: string;
  /**
   * Additional representations of the same `blob` tried in order when `navigator.canShare` rejects
   * earlier candidates (e.g. `.txt` + `text/plain` for JSON, which Chromium's Web Share allowlist rejects).
   */
  shareAlternatives?: ShareAlternative[];
  /**
   * `'auto'` (default) tries Web Share only on mobile devices; `'share'` also tries it on desktop.
   * Both fall back to download when Web Share is unsupported or fails.
   */
  strategy?: 'auto' | 'share';
}

/** Downloads a Blob through a temporary object URL and a temporary anchor element. */
export const downloadFile = (blob: Blob, fileName: string): void => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);

  try {
    link.click();
  } finally {
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }
};

/**
 * Saves a Blob via the native share sheet (Web Share Level 2) or a browser download, returning which
 * happened. Downloads whenever sharing is unsupported or fails for any reason other than the user
 * explicitly dismissing the share sheet (`'cancelled'`).
 */
export const shareOrDownloadFile = async (blob: Blob, options: ShareOrDownloadOptions): Promise<SaveFileOutcome> => {
  const { fileName, type = blob.type, shareAlternatives = [], strategy = 'auto' } = options;
  const shouldTryShare = strategy === 'share' || isMobileDevice();

  if (shouldTryShare && typeof navigator.canShare === 'function' && typeof navigator.share === 'function') {
    const candidates = [{ fileName, type }, ...shareAlternatives];

    for (const candidate of candidates) {
      const candidateFile = new File([blob], candidate.fileName, { type: candidate.type });

      try {
        if (!navigator.canShare({ files: [candidateFile] })) {
          continue;
        }

        // Only `files`: WebKit adds a non-empty `title` as an extra text item beside the file.
        await navigator.share({ files: [candidateFile] });
        return 'shared';
      } catch (error) {
        const shareError = error as { name?: string; message?: string } | null;
        // Chromium/WebKit label user dismissal with "cancel" in an AbortError; other AbortErrors
        // ("Share failed", internal share errors) or rejections mean sharing failed, so fall back to download.
        if (shareError?.name === 'AbortError' && /cancel/i.test(shareError.message ?? '')) {
          return 'cancelled';
        }
        break;
      }
    }
  }

  downloadFile(blob, fileName);
  return 'downloaded';
};
