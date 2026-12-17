/**
 * ui/toast.js
 * 轻量全局轻提示组件
 */

const container = document.getElementById('toastContainer');

export function showToast(message, type = 'default', duration = 2600) {
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast${type !== 'default' ? ` toast--${type}` : ''}`;
  el.textContent = message;
  container.appendChild(el);

  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(-6px)';
    el.style.transition = 'opacity 180ms ease, transform 180ms ease';
    setTimeout(() => el.remove(), 200);
  }, duration);
}
