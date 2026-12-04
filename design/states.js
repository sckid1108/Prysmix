const page = document.querySelector('main');
const snip = document.querySelector('button[title="Snip a region"]');
if (snip) snip.onclick = () => location.assign('snip.html');
if (page.classList.contains('snip-selection')) {
  page.onpointerup = event => {
    if (event.button === 0) location.assign('snip-copied.html');
  };
  page.oncontextmenu = event => {
    event.preventDefault();
    location.assign('image-zoom.html');
  };
  document.onkeydown = event => {
    if (event.key === 'Escape') location.assign('image-zoom.html');
    if (event.key === 'Enter') location.assign('snip-copied.html');
  };
}

const backdrop = document.querySelector('.shade');
if (backdrop) {
  backdrop.addEventListener('click', event => {
    if (event.target === backdrop) location.replace('file-open.html');
  });
}
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && (backdrop || document.querySelector('.help-menu'))) {
    location.replace('file-open.html');
  }
  if (event.key === 'F1' && !backdrop && document.querySelector('a[href="help-menu.html"], .help-menu')) {
    event.preventDefault();
    location.assign('keys.html');
  }
});
