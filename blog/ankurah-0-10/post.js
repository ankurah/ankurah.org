const figure = document.querySelector('iframe');

function fitStream() {
  const content = figure.contentDocument?.querySelector('main');
  if (!content) return;
  new ResizeObserver(() => {
    const height = Math.ceil(content.getBoundingClientRect().height);
    if (height) figure.style.height = height + 'px';
  }).observe(content);
}
if (figure.contentDocument?.querySelector('main')) fitStream();
else figure.addEventListener('load', fitStream);
