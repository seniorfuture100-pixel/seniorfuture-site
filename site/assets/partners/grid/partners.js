(() => {
  'use strict';

  const script = document.currentScript;
  const base = new URL('.', script.src);
  // Imweb moves code-widget scripts to the end of the page.
  const walls = document.querySelectorAll('.r3-logowall');
  if (walls.length !== 1) return;
  const previousWall = walls[0];

  function loadImage(url, alt = '') {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.alt = alt;
      image.decoding = 'async';
      image.onload = () => image.decode().then(() => resolve(image), reject);
      image.onerror = reject;
      image.src = url;
    });
  }

  function loadStyles() {
    return new Promise((resolve, reject) => {
      const stylesheet = document.createElement('link');
      stylesheet.rel = 'stylesheet';
      stylesheet.href = new URL('partners.css', base).href;
      stylesheet.onload = resolve;
      stylesheet.onerror = reject;
      document.head.append(stylesheet);
    });
  }

  function usePreviousMark(name, bounds, atlas) {
    const [left, top, right, bottom] = bounds;
    const width = right - left;
    const height = bottom - top;
    const mark = document.createElement('span');
    mark.className = 'sf-partner-logos__mark';
    mark.setAttribute('role', 'img');
    mark.setAttribute('aria-label', name);
    mark.style.setProperty('--sf-mark-ratio', width / height);
    // The selection boxes are measured on the 1280px-wide atlas preview.
    mark.style.backgroundImage = `url("${atlas}")`;
    mark.style.backgroundSize = `${1280 / width * 100}% ${575 / height * 100}%`;
    mark.style.backgroundPosition = `${left / (1280 - width) * 100}% ${(top - 72.5) / (575 - height) * 100}%`;
    return mark;
  }

  async function render() {
    const atlas = previousWall.querySelector('.r3-logowall__img').src;
    const response = await fetch(new URL('partners.json', base));
    if (!response.ok) return;
    const partners = await response.json();
    const [tiles] = await Promise.all([
      Promise.all(partners.map(async ({ name, file, inset, bounds, scale }) => {
        const tile = document.createElement('li');
        if (scale) tile.style.setProperty('--sf-logo-transform', `scale(${scale})`);
        if (bounds) {
          tile.append(usePreviousMark(name, bounds, atlas));
          return tile;
        }

        const image = await loadImage(new URL(file, base).href, name);
        if (inset) {
          const mark = document.createElement('span');
          mark.className = 'sf-partner-logos__mark sf-partner-logos__inset';
          mark.style.cssText = inset;
          mark.style.setProperty('--sf-mark-ratio', mark.style.getPropertyValue('--ratio'));
          mark.append(image);
          tile.append(mark);
        } else {
          tile.append(image);
        }
        return tile;
      })),
      loadImage(atlas),
      loadStyles(),
    ]);

    const grid = document.createElement('ul');
    grid.className = 'sf-partner-logos';
    grid.setAttribute('role', 'list');
    grid.setAttribute('aria-label', '함께한 기업·기관');
    grid.append(...tiles);
    previousWall.replaceWith(grid);
  }

  // If the CDN is unavailable, keep the original wall and its labels visible.
  const start = () => render().catch(() => {});
  const observer = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting)) {
      observer.disconnect();
      start();
    }
  }, { rootMargin: '450px' });
  observer.observe(previousWall);
})();
