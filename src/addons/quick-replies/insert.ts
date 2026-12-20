import type { ReplyContext } from './context';
import { substitute } from './variables';

type Shadow = { start: number; end: number; value: string };

const touched = new WeakSet<HTMLTextAreaElement>();
const shadows = new WeakMap<HTMLTextAreaElement, Shadow>();
let lastFocused: HTMLTextAreaElement | null = null;

export function trackField(field: HTMLTextAreaElement): () => void {
  const mark = (): void => {
    touched.add(field);
    lastFocused = field;
  };
  if (document.activeElement === field) mark();
  field.addEventListener('focus', mark);
  return () => field.removeEventListener('focus', mark);
}

const visible = (field: HTMLTextAreaElement): boolean =>
  field.getClientRects().length > 0;

export function targetField(context: ReplyContext): HTMLTextAreaElement | null {
  const fields = context.fields().filter(visible);
  if (lastFocused && fields.includes(lastFocused)) return lastFocused;
  return fields[0] ?? null;
}

type Target = { start: number; end: number; prefix: string };

function blankLineBefore(value: string): string {
  if (!value) return '';
  const newlines = value.length - value.replace(/\n+$/, '').length;
  return '\n'.repeat(Math.max(0, 2 - newlines));
}

function target(field: HTMLTextAreaElement): Target {
  const shadow = shadows.get(field);
  const untouchedSinceInsert =
    shadow?.value === field.value &&
    field.selectionStart === shadow.end &&
    field.selectionEnd === shadow.end;
  if (shadow && untouchedSinceInsert)
    return { start: shadow.start, end: shadow.end, prefix: '' };
  if (!touched.has(field)) {
    const { value } = field;
    return {
      start: value.length,
      end: value.length,
      prefix: blankLineBefore(value),
    };
  }
  return { start: field.selectionStart, end: field.selectionEnd, prefix: '' };
}

export function insertTemplate(
  context: ReplyContext,
  field: HTMLTextAreaElement,
  body: string,
): void {
  const { start, end, prefix } = target(field);
  const text = prefix + substitute(body, context.variables, { field, start });
  field.value = field.value.slice(0, start) + text + field.value.slice(end);
  field.selectionStart = field.selectionEnd = start + text.length;
  shadows.set(field, {
    start: start + prefix.length,
    end: start + text.length,
    value: field.value,
  });
  field.dispatchEvent(new Event('input', { bubbles: true }));
  field.focus();
}
