'use strict';

// The number of tasks on the icon in the taskbar or dock. Windows shows a small drawn picture over the icon,
// macOS and the Linux desktops that can do it show the number themselves.
const PICTURE = /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/;
const MOST_LETTERS = 60000;

function cleanCount(count, picture) {
  const isCount = Number.isInteger(count) && count >= 0 && count < 100000;
  const isPicture = picture === '' || (typeof picture === 'string' && picture.length <= MOST_LETTERS && PICTURE.test(picture));
  if (!isCount || !isPicture) throw new Error('This number of tasks cannot be shown.');
  return { count, picture };
}

function createTaskCount({ electron, platform = process.platform, getWindow }) {
  return {
    show(value, drawn) {
      const { count, picture } = cleanCount(value, drawn);
      if (platform !== 'win32') {
        electron.app.setBadgeCount(count);
        return;
      }
      const window = getWindow();
      if (!window || window.isDestroyed()) return;
      const image = count && picture ? electron.nativeImage.createFromDataURL(picture) : null;
      window.setOverlayIcon(image, image ? `${count} ${count === 1 ? 'task' : 'tasks'}` : '');
    }
  };
}

module.exports = { cleanCount, createTaskCount };
