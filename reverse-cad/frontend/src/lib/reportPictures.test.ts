/**
 * Cropping a view of the model to the model: the box round what is not white.
 */
import { describe, expect, it } from "vitest";
import { inkBox } from "./reportPictures";

/** A white w × h picture with one rectangle of colour in it. */
function picture(w: number, h: number, ink?: { x: number; y: number; w: number; h: number }): Uint8ClampedArray {
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  if (ink) {
    for (let y = ink.y; y < ink.y + ink.h; y++) {
      for (let x = ink.x; x < ink.x + ink.w; x++) data.set([217, 182, 90, 255], (y * w + x) * 4);
    }
  }
  return data;
}

describe("where a picture stops being white", () => {
  it("is the box round the model, with a little air", () => {
    // a 100 × 50 model in a 400 × 300 frame: air = 4 % of 99 (rounded) + 2 = 6 px
    expect(inkBox(picture(400, 300, { x: 150, y: 120, w: 100, h: 50 }), 400, 300)).toEqual({ x: 144, y: 114, w: 112, h: 62 });
  });

  it("does not reach outside the picture", () => {
    expect(inkBox(picture(60, 40, { x: 0, y: 0, w: 60, h: 10 }), 60, 40)).toEqual({ x: 0, y: 0, w: 60, h: 14 });
  });

  it("is nothing for a picture that is white all over, and ignores a near-white haze", () => {
    expect(inkBox(picture(40, 30), 40, 30)).toBeNull();
    const haze = picture(40, 30);
    haze.set([250, 250, 249, 255], (10 * 40 + 10) * 4);
    expect(inkBox(haze, 40, 30)).toBeNull();
  });
});
