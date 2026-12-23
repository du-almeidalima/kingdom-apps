import { downloadFile } from './save-file';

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

  afterEach(() => {
    jest.restoreAllMocks();
    document.body.querySelectorAll('a[download]').forEach((el) => el.remove());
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
});
