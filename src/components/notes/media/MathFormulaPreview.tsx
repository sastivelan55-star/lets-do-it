import { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

interface MathFormulaPreviewProps {
  expressions: string[];
  extraExpressions?: number;
  compact?: boolean;
}

function renderSafeLatex(expr: string, displayMode: boolean): string | null {
  try {
    return katex.renderToString(expr, {
      displayMode,
      throwOnError: true,
      strict: false,
      trust: false,
      output: 'htmlAndMathml',
      maxSize: 12,
      maxExpand: 400,
    });
  } catch {
    return null;
  }
}

export default function MathFormulaPreview({
  expressions,
  extraExpressions = 0,
  compact = false,
}: MathFormulaPreviewProps) {
  const rendered = useMemo(
    () =>
      expressions.map((expr) => ({
        raw: expr,
        html: renderSafeLatex(expr, !compact),
      })),
    [expressions, compact]
  );

  if (rendered.length === 0) return null;

  return (
    <div className="note-preview-block">
      {rendered.map((item, idx) =>
        item.html ? (
          <div
            key={idx}
            className="note-preview-math-box note-preview-math-katex"
            title={item.raw}
            onClick={(e) => e.stopPropagation()}
            dangerouslySetInnerHTML={{ __html: item.html }}
          />
        ) : (
          <div key={idx} className="note-preview-math-box" title="Formula source">
            <code>{item.raw}</code>
          </div>
        )
      )}
      {extraExpressions > 0 && (
        <span className="note-preview-more">+{extraExpressions} more equations</span>
      )}
    </div>
  );
}
