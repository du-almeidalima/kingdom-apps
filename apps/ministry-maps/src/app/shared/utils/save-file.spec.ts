import { downloadFile, shareOrDownloadFile } from './save-file';
import { isMobileDevice } from './user-agent';

jest.mock('./user-agent', () => ({ ...jest.requireActual('./user-agent'), isMobileDevice: jest.fn() }));

const readBlobText = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });

describe('save-file', () => {
  const spyOnDownloads = () => {
    const urlLike = URL as unknown as {
      createObjectURL?: (blob: Blob) => string;
      revokeObjectURL?: (url: string) => void;
    };
    urlLike.createObjectURL ??= () => 'blob:mock';
    urlLike.revokeObjectURL ??= () => undefined;
    const createSpy = jest.spyOn(URL, 'createObjectURL').mockReturnValue('blob:file');
    const revokeSpy = jest.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

    const downloads: Array<{ fileName: string; href: string; inDomAtClick: boolean }> = [];
    const clickSpy = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloads.push({ fileName: this.download, href: this.href, inDomAtClick: this.isConnected });
    });

    return { downloads, createSpy, revokeSpy, clickSpy };
  };

  const stubWebShare = (canShare: unknown, share: unknown) => {
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: canShare });
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
  };

  afterEach(() => {
    jest.restoreAllMocks();
    document.body.querySelectorAll('a[download]').forEach((el) => el.remove());
    delete (navigator as Partial<Navigator>).canShare;
    delete (navigator as Partial<Navigator>).share;
  });

  describe('downloadFile', () => {
    it('appends, clicks and removes the anchor and revokes the object URL', () => {
      const { downloads, createSpy, revokeSpy, clickSpy } = spyOnDownloads();
      const blob = new Blob(['conteúdo'], { type: 'text/plain' });

      downloadFile(blob, 'relatorio.txt');

      expect(createSpy).toHaveBeenCalledWith(blob);
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(downloads).toEqual([{ fileName: 'relatorio.txt', href: 'blob:file', inDomAtClick: true }]);
      expect(document.body.querySelector('a[download]')).toBeNull();
      expect(revokeSpy).toHaveBeenCalledWith('blob:file');
    });

    it('still cleans up the anchor and object URL when click() throws', () => {
      const { revokeSpy } = spyOnDownloads();
      jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {
        throw new Error('blocked');
      });

      expect(() => downloadFile(new Blob(['x']), 'x.txt')).toThrow('blocked');
      expect(document.body.querySelector('a[download]')).toBeNull();
      expect(revokeSpy).toHaveBeenCalledWith('blob:file');
    });
  });

  describe('shareOrDownloadFile', () => {
    const blob = new Blob(['{"kind":"notes"}'], { type: 'application/x-notes' });
    const alternatives = [{ fileName: 'notas.txt', type: 'text/plain' }];

    it('downloads with fileName on desktop in default auto strategy without touching Web Share', async () => {
      jest.mocked(isMobileDevice).mockReturnValue(false);
      const { downloads } = spyOnDownloads();
      const canShare = jest.fn().mockReturnValue(true);
      const share = jest.fn().mockResolvedValue(undefined);
      stubWebShare(canShare, share);

      await expect(
        shareOrDownloadFile(blob, { fileName: 'notas.mmnotes', shareAlternatives: alternatives }),
      ).resolves.toBe('downloaded');

      expect(downloads.map((d) => d.fileName)).toEqual(['notas.mmnotes']);
      expect(canShare).not.toHaveBeenCalled();
      expect(share).not.toHaveBeenCalled();
    });

    it('also tries Web Share on desktop when strategy is "share"', async () => {
      jest.mocked(isMobileDevice).mockReturnValue(false);
      const { downloads } = spyOnDownloads();
      const canShare = jest.fn().mockReturnValue(true);
      const share = jest.fn().mockResolvedValue(undefined);
      stubWebShare(canShare, share);

      await expect(shareOrDownloadFile(blob, { fileName: 'notas.mmnotes', strategy: 'share' })).resolves.toBe('shared');

      expect(share).toHaveBeenCalledTimes(1);
      expect(downloads).toHaveLength(0);
    });

    it('shares a File built from blob, fileName and default blob.type with only { files: [file] }', async () => {
      jest.mocked(isMobileDevice).mockReturnValue(true);
      const { downloads } = spyOnDownloads();
      const canShare = jest.fn().mockReturnValue(true);
      const share = jest.fn().mockResolvedValue(undefined);
      stubWebShare(canShare, share);

      await expect(
        shareOrDownloadFile(blob, { fileName: 'notas.mmnotes', shareAlternatives: alternatives }),
      ).resolves.toBe('shared');

      expect(share).toHaveBeenCalledTimes(1);
      const payload = share.mock.calls[0][0] as ShareData;
      expect(Object.keys(payload)).toEqual(['files']);
      const shared = payload.files?.[0];
      expect(shared?.name).toBe('notas.mmnotes');
      expect(shared?.type).toBe('application/x-notes');
      expect(canShare).toHaveBeenCalledWith({ files: [shared] });
      if (shared) {
        expect(await readBlobText(shared)).toBe('{"kind":"notes"}');
      }
      expect(downloads).toHaveLength(0);
    });

    it('honours an explicit primary type override', async () => {
      jest.mocked(isMobileDevice).mockReturnValue(true);
      spyOnDownloads();
      const share = jest.fn().mockResolvedValue(undefined);
      stubWebShare(jest.fn().mockReturnValue(true), share);

      await shareOrDownloadFile(blob, { fileName: 'dados.json', type: 'application/octet-stream' });

      const shared = (share.mock.calls[0][0] as ShareData).files?.[0];
      expect(shared?.name).toBe('dados.json');
      expect(shared?.type).toBe('application/octet-stream');
    });

    it('tries shareAlternatives in order with the same blob content when canShare rejects earlier ones', async () => {
      jest.mocked(isMobileDevice).mockReturnValue(true);
      const { downloads } = spyOnDownloads();
      const alternatives = [
        { fileName: 'primeiro.txt', type: 'text/csv' },
        { fileName: 'segundo.txt', type: 'text/plain' },
      ];
      const canShare = jest.fn((data: ShareData) => data.files?.[0]?.type === 'text/plain');
      const share = jest.fn().mockResolvedValue(undefined);
      stubWebShare(canShare, share);

      await expect(
        shareOrDownloadFile(blob, { fileName: 'notas.mmnotes', shareAlternatives: alternatives }),
      ).resolves.toBe('shared');

      expect(canShare).toHaveBeenCalledTimes(3);
      const shared = (share.mock.calls[0][0] as ShareData).files?.[0];
      expect(shared?.name).toBe('segundo.txt');
      expect(shared?.type).toBe('text/plain');
      if (shared) {
        expect(await readBlobText(shared)).toBe('{"kind":"notes"}');
      }
      expect(downloads).toHaveLength(0);
    });

    it.each(['Share canceled', 'Abort due to cancellation of share.'])(
      'returns cancelled on user-dismissal AbortError "%s" without downloading or trying alternatives',
      async (message) => {
        jest.mocked(isMobileDevice).mockReturnValue(true);
        const { downloads } = spyOnDownloads();
        const canShare = jest.fn().mockReturnValue(true);
        const share = jest.fn().mockRejectedValue(new DOMException(message, 'AbortError'));
        stubWebShare(canShare, share);

        await expect(
          shareOrDownloadFile(blob, { fileName: 'notas.mmnotes', shareAlternatives: alternatives }),
        ).resolves.toBe('cancelled');

        expect(share).toHaveBeenCalledTimes(1);
        expect(downloads).toHaveLength(0);
      },
    );

    it.each([
      new DOMException('Share failed', 'AbortError'),
      new DOMException('Internal error: could not connect to Web Share interface.', 'AbortError'),
      new DOMException('', 'AbortError'),
    ])('downloads normally when share() rejects with non-cancellation AbortError "%s"', async (error) => {
      jest.mocked(isMobileDevice).mockReturnValue(true);
      const { downloads } = spyOnDownloads();
      stubWebShare(jest.fn().mockReturnValue(true), jest.fn().mockRejectedValue(error));

      await expect(
        shareOrDownloadFile(blob, { fileName: 'notas.mmnotes', shareAlternatives: alternatives }),
      ).resolves.toBe('downloaded');

      expect(downloads.map((d) => d.fileName)).toEqual(['notas.mmnotes']);
    });

    it('downloads normally when canShare throws synchronously on mobile', async () => {
      jest.mocked(isMobileDevice).mockReturnValue(true);
      const { downloads } = spyOnDownloads();
      stubWebShare(
        jest.fn(() => {
          throw new Error('unexpected');
        }),
        jest.fn(),
      );

      await expect(
        shareOrDownloadFile(blob, { fileName: 'notas.mmnotes', shareAlternatives: alternatives }),
      ).resolves.toBe('downloaded');

      expect(downloads.map((d) => d.fileName)).toEqual(['notas.mmnotes']);
    });

    it('downloads the original blob and fileName when canShare rejects every candidate on mobile', async () => {
      jest.mocked(isMobileDevice).mockReturnValue(true);
      const { downloads, createSpy } = spyOnDownloads();
      const canShare = jest.fn().mockReturnValue(false);
      const share = jest.fn();
      stubWebShare(canShare, share);

      await expect(
        shareOrDownloadFile(blob, { fileName: 'notas.mmnotes', shareAlternatives: alternatives }),
      ).resolves.toBe('downloaded');

      expect(canShare).toHaveBeenCalledTimes(2);
      expect(share).not.toHaveBeenCalled();
      expect(createSpy).toHaveBeenCalledWith(blob);
      expect(downloads.map((d) => d.fileName)).toEqual(['notas.mmnotes']);
    });

    it('downloads without sharing when Web Share APIs are missing on mobile', async () => {
      jest.mocked(isMobileDevice).mockReturnValue(true);
      const { downloads } = spyOnDownloads();
      stubWebShare(undefined, undefined);

      await expect(
        shareOrDownloadFile(blob, { fileName: 'notas.mmnotes', shareAlternatives: alternatives }),
      ).resolves.toBe('downloaded');

      expect(downloads.map((d) => d.fileName)).toEqual(['notas.mmnotes']);
    });

    it('downloads immediately when share() rejects with a non-AbortError instead of prompting again', async () => {
      jest.mocked(isMobileDevice).mockReturnValue(true);
      const { downloads } = spyOnDownloads();
      const canShare = jest.fn().mockReturnValue(true);
      const share = jest.fn().mockRejectedValue(new DOMException('Target failed', 'DataError'));
      stubWebShare(canShare, share);

      await expect(
        shareOrDownloadFile(blob, { fileName: 'notas.mmnotes', shareAlternatives: alternatives }),
      ).resolves.toBe('downloaded');

      expect(canShare).toHaveBeenCalledTimes(1);
      expect(share).toHaveBeenCalledTimes(1);
      expect(downloads.map((d) => d.fileName)).toEqual(['notas.mmnotes']);
    });
  });
});
