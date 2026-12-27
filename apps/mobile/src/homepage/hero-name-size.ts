// Spec 0106 AC-6: the drink of the day's name is as large as its length
// allows, so "Addison" fills the panel and "Original Bloody Mary" still fits.
// Measured in characters, since full width scripts take about twice the room.
const FULL_WIDTH = /[\u1100-\u11FF\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF\uFF00-\uFFEF]/u;

const displayLength = (name: string): number =>
  [...name].reduce((length, char) => length + (FULL_WIDTH.test(char) ? 2 : 1), 0);

export const heroNameSize = (name: string): number => {
  const length = displayLength(name);
  if (length <= 10) return 56;
  if (length <= 18) return 44;
  return 34;
};
