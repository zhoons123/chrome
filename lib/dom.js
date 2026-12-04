// 외부 데이터를 안전하게 넣기 위한 작은 DOM 도우미.
// 문자열은 항상 textContent로 들어가므로 innerHTML을 쓰지 않아도 된다. (XSS 방지)

/**
 * el('div', { class: 'a', onclick: fn }, '글자', childNode, [더 많은 자식])
 */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
    else if (value === true) node.setAttribute(key, '');
    else node.setAttribute(key, value);
  }
  append(node, children);
  return node;
}

function append(node, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

/** 자식을 모두 지우고 새로 채운다 */
export function replaceChildren(node, ...children) {
  node.replaceChildren();
  append(node, children);
}

/** 숫자 → "1,640.00" */
export function formatNumber(n, digits = 2) {
  if (n === null || n === undefined) return '-';
  return n.toLocaleString('ko-KR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
