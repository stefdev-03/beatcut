import { makeBackgroundThumbnail } from './thumbnail';

describe('makeBackgroundThumbnail', () => {
  it('returns null when no difficulty names a background in the archive', async () => {
    expect(await makeBackgroundThumbnail({}, [null])).toBeNull();
    expect(await makeBackgroundThumbnail({}, ['bg.jpg'])).toBeNull();
  });

  it('returns null instead of throwing when the image cannot be decoded', async () => {
    const files = { 'bg.jpg': new Uint8Array([1, 2, 3]) };
    expect(await makeBackgroundThumbnail(files, ['bg.jpg'])).toBeNull();
  });
});
