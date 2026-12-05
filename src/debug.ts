/**
 * Dev-only crash reporter: a blank stage means an exception fired early.
 *
 * It is a small corner chip, never a full-width banner, and it is not mounted
 * in production builds — the file path that used to smear across the library
 * came from here, not from the interface.
 */
export function installErrorSurface(): void {
  if (!import.meta.env.DEV) return;

  let chip: HTMLDivElement | null = null;
  let body: HTMLPreElement | null = null;
  let count = 0;

  /** Drop the machine-specific part of a path, keep the project-relative one. */
  const clean = (value: string): string => value.replace(/[A-Za-z]:\\[^\s:)"']*\\/g, '');

  const mount = (): void => {
    if (chip) return;
    chip = document.createElement('div');
    chip.id = 'dev-error';
    chip.style.cssText =
      'position:fixed;right:12px;bottom:12px;z-index:9999;max-width:min(520px,60vw);' +
      'background:#0c2740;color:#ffffff;border:3px solid #ffd23f;border-radius:12px;' +
      'box-shadow:0 5px 0 rgba(8,34,54,0.45);overflow:hidden;' +
      "font:12px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace";

    const head = document.createElement('div');
    head.style.cssText =
      'display:flex;align-items:center;gap:8px;padding:6px 8px;background:#10548a;' +
      "color:#ffd23f;font-weight:700;letter-spacing:1px;cursor:pointer";
    const title = document.createElement('span');
    title.textContent = 'DEV ERROR';
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = 'X';
    close.setAttribute('aria-label', 'Dismiss error');
    close.style.cssText =
      'margin-left:auto;background:none;border:0;color:#ffffff;font:inherit;cursor:pointer';
    close.addEventListener('click', (e) => {
      e.stopPropagation();
      chip?.remove();
      chip = null;
      body = null;
      count = 0;
    });
    head.append(title, close);

    body = document.createElement('pre');
    body.style.cssText = 'margin:0;padding:8px 10px;max-height:28vh;overflow:auto;white-space:pre-wrap';
    head.addEventListener('click', () => {
      if (body) body.hidden = !body.hidden;
    });

    chip.append(head, body);
    document.body.appendChild(chip);
  };

  const show = (msg: string): void => {
    // The console keeps the full stack; the chip stays short and readable.
    console.error('[nookplay]', msg);
    mount();
    if (!body) return;
    count += 1;
    const entry = `#${count} ${clean(msg)}`.slice(0, 1200);
    body.textContent = body.textContent ? `${entry}\n\n---\n${body.textContent}`.slice(0, 4000) : entry;
  };

  window.addEventListener('error', (e) => {
    const where = e.filename ? `\n${clean(e.filename)}:${e.lineno}:${e.colno}` : '';
    show(`${e.message}${where}`);
  });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason as Error | string | undefined;
    show(`Unhandled rejection: ${r instanceof Error ? r.message : String(r)}`);
  });
}
