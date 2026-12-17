/**
 * ui/pills.js
 * 通用单选胶囊选择器渲染工具
 */

export function renderPillSelector(container, options, selectedValue, onSelect) {
  container.innerHTML = '';
  for (const option of options) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `pill-option${option === selectedValue ? ' is-selected' : ''}`;
    btn.textContent = option;
    btn.dataset.value = option;
    btn.setAttribute('aria-pressed', option === selectedValue ? 'true' : 'false');
    btn.addEventListener('click', () => {
      for (const sibling of container.querySelectorAll('.pill-option')) {
        const active = sibling === btn;
        sibling.classList.toggle('is-selected', active);
        sibling.setAttribute('aria-pressed', active ? 'true' : 'false');
      }
      onSelect(option);
    });
    container.appendChild(btn);
  }
}
