/**
 * Makes an element's children match new markup and leaves alone what already does. The page is still built from
 * strings, but whatever the reader is using stays the same element: a field keeps its half-typed number, a button its
 * focus, a list stays open, and a click counts even if the page is drawn between the press and the release.
 */

/** What tells an element from its siblings, in the order the markup names things. */
const NAMES = ['id', 'data-k', 'data-act', 'data-v', 'data-file', 'data-n', 'data-sec', 'data-fam'];
const keyOf = (n: Node): string => (n instanceof Element ? `${n.nodeName}|${NAMES.map((a) => n.getAttribute(a) ?? '').join('|')}` : n.nodeName);

function children(host: Node, want: Node): void {
  let old = host.firstChild;
  for (const next of [...want.childNodes]) {
    const key = keyOf(next);
    let same = old;
    while (same && keyOf(same) !== key) same = same.nextSibling;
    if (!same) {
      host.insertBefore(next, old);
      continue;
    }
    // what stands before it is not in the new markup
    while (old !== same) {
      const gone: ChildNode = old!;
      old = gone.nextSibling;
      gone.remove();
    }
    old = same.nextSibling;
    update(same, next as ChildNode);
  }
  while (old) {
    const gone: ChildNode = old;
    old = gone.nextSibling;
    gone.remove();
  }
}

function update(old: ChildNode, next: ChildNode): void {
  if (old.isEqualNode(next)) return;
  if (!(old instanceof Element) || !(next instanceof Element)) {
    old.nodeValue = next.nodeValue;
    return;
  }
  // a drawing is replaced whole: nothing in it holds the focus, and the ghost and the hover marks go with it
  if (old instanceof SVGElement) {
    old.replaceWith(next);
    return;
  }
  for (const a of [...old.attributes]) if (!next.hasAttribute(a.name)) old.removeAttribute(a.name);
  for (const a of next.attributes) if (old.getAttribute(a.name) !== a.value) old.setAttribute(a.name, a.value);
  children(old, next);
}

/** A number being typed: the field has the focus, and what it shows is not what the page was drawn with. */
const typing = (el: Element | null): el is HTMLInputElement => el instanceof HTMLInputElement && (el.value !== el.defaultValue || el.validity.badInput);

export function morph(host: HTMLElement, html: string): void {
  const busy = typing(document.activeElement) ? document.activeElement : null;
  const t = document.createElement('template');
  t.innerHTML = html;
  children(host, t.content);
  // the markup says what every field holds, whatever was typed or picked there before; except where a number is typed now
  for (const el of host.querySelectorAll('input')) {
    if (el === busy) continue;
    if (el.type === 'checkbox') el.checked = el.defaultChecked;
    else if (el.value !== el.defaultValue || el.validity.badInput) el.value = el.defaultValue;
  }
  for (const o of host.querySelectorAll('option')) if (o.defaultSelected && !o.selected) o.selected = true;
}
