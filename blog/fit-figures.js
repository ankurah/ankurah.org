// Gives each `<iframe data-fit-figure>` of a post the height that its figure needs, now and whenever that changes.

for (const frame of document.querySelectorAll('iframe[data-fit-figure]')) fitFigureFrame(frame);

function fitFigureFrame(frame) {
  const observer = new ResizeObserver(([{ target }]) => {
    const height = Math.ceil(target.getBoundingClientRect().height);
    if (height) frame.style.height = `${height}px`;
  });

  function followFigure() {
    observer.disconnect(); // a frame that loads again holds another figure
    const root = figureRootIn(frame);
    if (root) observer.observe(root, { box: 'border-box' });
  }

  followFigure();
  frame.addEventListener('load', followFigure);
}

function figureRootIn(frame) {
  return frame.contentDocument?.querySelector('main');
}
