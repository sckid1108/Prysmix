import { expect, it } from 'vitest';
import { api } from '../../src/backend/main';
import { pictureRect } from '../../src/frontend/page-picture';

it("a region's place in a page picture is whole pixels, inside the picture", () => {
  expect(pictureRect({ x: 10, y: 20, width: 100, height: 50 }, 1.25, 1280, 960)).toEqual({ x: 13, y: 25, width: 125, height: 63 });
  // To the window's own edge, where rounding could reach one pixel past it.
  expect(pictureRect({ x: 1000.5, y: 700, width: 23.5, height: 68 }, 1.499, 1535, 1151)).toEqual({ x: 1500, y: 1049, width: 35, height: 102 });
});

it('the backend gives the picture itself, and refuses where tinyjs can take none', async () => {
  const taken = { snapshotData: () => Promise.resolve({ data: 'iVBOR', width: 2, height: 1 }) };
  expect(await api.pagePicture({}, { win: taken })).toBe('iVBOR');
  await expect(api.pagePicture({}, { win: {} })).rejects.toThrow("can't take a picture");
});
