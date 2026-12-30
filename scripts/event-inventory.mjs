import ts from 'typescript';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const files = [
  'src/pages/EventsPage.tsx',
  ...readdirSync('src/events')
    .filter((n) => n.endsWith('.tsx'))
    .map((n) => 'src/events/' + n),
  'src/components/ai/NovaChat.tsx',
];
const rows = [];
const clean = (x) =>
  x
    .replace(/\s+/g, ' ')
    .replaceAll('|', '\\|')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .slice(0, 120);
for (const file of files) {
  const src = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  function walk(node) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(src);
      if (
        /^(button|input|select|textarea|summary|a|form|dialog|Field|Form|Slot|Link|Copy|Info|View)$/.test(
          tag,
        )
      ) {
        const attrs = node.attributes.properties;
        const attr = (key) =>
          attrs.find((x) => x.name?.getText(src) === key)?.initializer?.getText(src);
        const body = ts.isJsxOpeningElement(node)
          ? node.parent.children.map((x) => x.getText(src)).join(' ')
          : '';
        const label =
          ['aria-label', 'title', 'name', 'placeholder', 'labels', 'data', 'id']
            .map(attr)
            .find(Boolean) ||
          body ||
          attr('value') ||
          tag;
        const handler =
          ['onClick', 'onChange', 'onSubmit', 'onCancel', 'href', 'submit', 'set', 'url']
            .filter(attr)
            .join(', ') ||
          (tag === 'summary'
            ? 'Native disclosure'
            : tag === 'button'
              ? 'Form submit'
              : ts.isJsxSpreadAttribute(attrs[0] || node)
                ? 'Field props'
                : 'Form / component');
        const line = src.getLineAndCharacterOfPosition(node.getStart(src)).line + 1;
        rows.push(
          '| [' +
            file.split('/').pop() +
            ':' +
            line +
            '](../' +
            file +
            '#L' +
            line +
            ') | ' +
            tag +
            ' | ' +
            clean(label) +
            ' | ' +
            handler +
            ' |',
        );
      }
    }
    ts.forEachChild(node, walk);
  }
  walk(src);
}
writeFileSync(
  'docs/EVENT_CONTROLS.md',
  [
    '# Orbit event controls',
    '',
    'This source inventory covers dashboard, capture, editor, calendar, workspace and Nova components. Repeated controls and data-driven fields share a source location. Component rows identify the call site. A handler listing alone does not demonstrate browser coverage.',
    '',
    '## Verification map',
    '',
    '| Flow | Coverage | Evidence |',
    '|---|---|---|',
    '| Dashboard and creation | PASS | [Browser scenarios](../e2e/events.mjs) for project links, reminders, tabs, history, search, sort, archive and restore |',
    '| Capture | PASS | [Browser scenarios](../e2e/capture.mjs) for image OCR, PDF, paste, drafts, duplicates, profile and offline retry |',
    '| Workspace | PASS | [Guest scenarios](../e2e/workspace.mjs) for assignments, uploads, restore, download, proof, offline mode, outcome and navigation |',
    '| Signed-in data | NOT TESTED | Real account storage, transfer cancellation, multi-device writes and cloud AI require separate integration runs |',
    '| Other individual actions | NOT TESTED | No blanket pass for every input, failure mode, browser permission or hardware combination |',
    '',
    '## Controls by source location',
    '',
    '| Location | Control | Accessible label, content or field source | Binding |',
    '|---|---|---|---|',
    ...rows,
    '',
  ].join('\n'),
);
console.log(rows.length + ' control locations');
