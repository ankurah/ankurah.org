// Each letter stands for one entity with exactly one write. Visits follow
// references saved by the caller. Only the reader's cursor follows stream order.
export const shapes = {
  tree: {
    description: "A points to B and C. Only B points to D.",
    edges: ["AB", "AC", "BD"],
    visits: "ABCD",
  },
  diamond: {
    description: "A points to B and C. Both B and C point to D.",
    edges: ["AB", "AC", "BD", "CD"],
    visits: "ABCDD",
  },
  list: {
    description: "Four independent entities of the same type.",
    edges: [],
    visits: "ABCD",
  },
};

export function walk(shape, order, take) {
  const { visits } = shapes[shape];
  const live = new Set();
  const frames = [];
  let cursor = 0;
  let peak = 0;

  function record(visit, arrival) {
    const target = visits[visit];
    peak = Math.max(peak, live.size);
    frames.push({
      visit,
      target,
      arrival,
      pending: Boolean(arrival && arrival !== target),
      missing: !arrival && !live.has(target),
      cursor,
      peak,
      live: new Set(live),
    });
  }

  for (let visit = 0; visit < visits.length; visit++) {
    const target = visits[visit];
    if (live.has(target) || cursor === order.length) {
      record(visit);
    } else {
      // An arrival that satisfies the lookup is also the visit.
      while (!live.has(target) && cursor < order.length) {
        const arrival = order[cursor++];
        live.add(arrival);
        record(visit, arrival);
      }
    }
    // No other views or pending deliveries pin these entities.
    if (take) live.delete(target);
  }
  return frames;
}
