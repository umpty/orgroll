type Colour = readonly [red: number, green: number, blue: number];

const side = 24;
const leastColourful = 0.25;
const leastShare = 0.02;
// Darker than this, a selected button could not be seen on the dark page.
const leastLuminance = 0.08;

export function luminance(colour: Colour): number {
  const [red, green, blue] = colour.map((channel) => {
    const share = channel / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (red ?? 0) + 0.7152 * (green ?? 0) + 0.0722 * (blue ?? 0);
}

function isColourful(colour: Colour): boolean {
  const high = Math.max(...colour);
  return high > 0 && (high - Math.min(...colour)) / 255 >= leastColourful;
}

function lighten(colour: Colour): Colour {
  let light = colour;
  while (luminance(light) < leastLuminance) {
    light = [light[0] + 8, light[1] + 8, light[2] + 8];
  }
  return light;
}

/** The colour that a picture has most of, or nothing when it is black, white and grey. */
export function mainColour(pixels: Uint8ClampedArray): Colour | undefined {
  const groups = new Map<string, Colour[]>();
  for (let index = 0; index < pixels.length; index += 4) {
    const [red = 0, green = 0, blue = 0, alpha = 0] = pixels.subarray(index, index + 4);
    const colour: Colour = [red, green, blue];
    if (alpha > 200 && isColourful(colour)) {
      const group = colour.map((channel) => channel >> 5).join();
      groups.set(group, [...(groups.get(group) ?? []), colour]);
    }
  }
  const [largest = []] = [...groups.values()].sort((one, other) => other.length - one.length);
  if (largest.length < (pixels.length / 4) * leastShare) {
    return undefined;
  }
  const mean = (channel: 0 | 1 | 2) =>
    Math.round(largest.reduce((sum, colour) => sum + colour[channel], 0) / largest.length);
  return lighten([mean(0), mean(1), mean(2)]);
}

/** The colour of the owner, taken from its picture. */
export function readAccent(image: HTMLImageElement): Colour | undefined {
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (context === null) {
    return undefined;
  }
  try {
    context.drawImage(image, 0, 0, side, side);
    return mainColour(context.getImageData(0, 0, side, side).data);
  } catch {
    return undefined;
  }
}

/** Black or white, whichever reads best on the colour. */
export function isLight(colour: Colour): boolean {
  return luminance(colour) > 0.179;
}
