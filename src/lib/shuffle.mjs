// Fisher-Yates shuffle. Returns a new array.
export function shuffle(input) {
  const arr = [...input];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Like shuffle, but if `avoidId` is the first element, swap it with a
// random non-`avoidId` element so the same ad doesn't repeat between
// the last ad of the previous cycle and the first ad of the new cycle.
export function shuffleAvoidFirst(input, avoidId) {
  if (input.length < 2 || avoidId == null) {
    return shuffle(input);
  }
  const out = shuffle(input);
  if (out[0]?.id === avoidId) {
    const swap = 1 + Math.floor(Math.random() * (out.length - 1));
    [out[0], out[swap]] = [out[swap], out[0]];
  }
  return out;
}
