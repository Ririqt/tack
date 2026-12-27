/* TACK-01 the character
 * A small thumbtack with a face, drawn in the pixels of the display. It greets
 * on the menu and points at things in the lesson.
 */
(function (root) {
  "use strict";

  const BODY = [
    "......######......",
    "....##......##....",
    "...#..........#...",
    "...#..........#...",
    "...#..........#...",
    "...#..........#...",
    "...#..........#...",
    "...#..........#...",
    "....##......##....",
    "......######......",
    ".......#..#.......",
    "....##########....",
    "........##........",
    "........##........",
    "........##........",
    "........#.........",
  ];
  const WIDTH = BODY[0].length;
  const mirror = (dots) => dots.concat(dots.map(([x, y]) => [WIDTH - 1 - x, y]));

  // Dots laid over the body, as [column, row].
  const EYES = mirror([[6, 3], [7, 3], [6, 4], [7, 4]]);
  const SHUT = mirror([[6, 4], [7, 4]]);
  const GLAD = mirror([[5, 4], [6, 3], [7, 4]]);
  const SMILE = mirror([[7, 6], [8, 7]]);
  const LAUGH = mirror([[7, 6], [8, 6], [8, 7]]);
  const LEFT_REST = [[3, 9], [2, 10], [1, 11]];
  const ARMS_DOWN = mirror([[3, 9], [2, 10], [2, 11], [2, 12], [2, 13]]);
  const ARMS_UP = mirror([[3, 9], [2, 8], [1, 7], [1, 6], [1, 5]]);

  // Two frames each: the dots, and how far the whole figure has moved down.
  const POSES = {
    wave: [
      [[...EYES, ...SMILE, ...LEFT_REST, [14, 9], [15, 8], [16, 7], [16, 6], [16, 5]], 0],
      [[...EYES, ...SMILE, ...LEFT_REST, [14, 9], [15, 9], [16, 8], [17, 7], [17, 6]], 0],
    ],
    down: [[[...EYES, ...SMILE, ...ARMS_DOWN], 0], [[...EYES, ...SMILE, ...ARMS_DOWN], 1]],
    up: [[[...EYES, ...SMILE, ...ARMS_UP], 1], [[...EYES, ...SMILE, ...ARMS_UP], 0]],
    happy: [[[...GLAD, ...LAUGH, ...ARMS_UP], 0], [[...GLAD, ...LAUGH, ...ARMS_DOWN], 1]],
  };
  const FRAME = 420; // ms
  const BLINK_EVERY = 8; // frames

  function outline(dots, drop) {
    const body = BODY.flatMap((row, y) => [...row].flatMap((dot, x) => (dot === "#" ? [[x, y]] : [])));
    return [...body, ...dots].map(([x, y]) => `M${x} ${y + drop}h1v1h-1z`).join("");
  }

  /** Draws the character into `element`. Give it a pose to start it, and null to stop it. */
  function createBuddy(element) {
    element.innerHTML =
      `<svg viewBox="0 0 ${WIDTH} ${BODY.length + 1}" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor"/></svg>`;
    const path = element.querySelector("path");
    const still = root.matchMedia("(prefers-reduced-motion: reduce)");
    let pose = null;
    let frame = 0;
    let timer = 0;

    function draw() {
      const [dots, drop] = POSES[pose][frame % 2];
      const blinks = frame % BLINK_EVERY === BLINK_EVERY - 1 && dots.includes(EYES[0]);
      path.setAttribute("d", outline(blinks ? [...dots.filter((dot) => !EYES.includes(dot)), ...SHUT] : dots, drop));
    }

    return {
      set(next) {
        if (next === pose) return;
        pose = next;
        clearInterval(timer);
        if (!pose) return;
        frame = 0;
        draw();
        timer = setInterval(() => {
          if (still.matches || document.hidden) return;
          frame += 1;
          draw();
        }, FRAME);
      },
    };
  }

  root.Tack = Object.assign(root.Tack || {}, { createBuddy });
})(window);
