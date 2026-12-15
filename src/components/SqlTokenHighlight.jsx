import React, { useMemo } from 'react';
import { TOKEN_TYPES, tokenizeSql } from '../engine/sqlTokenizer.js';

/**
 * Renders SQL syntax highlighting purely via React <span> elements (Zero dangerouslySetInnerHTML).
 */
export const SqlTokenHighlight = React.memo(function SqlTokenHighlight({ code, dialect }) {
  const tokens = useMemo(() => {
    const { tokens: lexed } = tokenizeSql(code || '', dialect);
    return lexed;
  }, [code, dialect]);

  if (!code) {
    return <span className="tok-comment">-- Paste, type, or drop a .sql file here...</span>;
  }

  return (
    <>
      {tokens.map((tok, idx) => {
        if (tok.type === TOKEN_TYPES.WHITESPACE) {
          return <React.Fragment key={idx}>{tok.value}</React.Fragment>;
        }
        return (
          <span key={idx} className={`tok-${tok.type}`}>
            {tok.value}
          </span>
        );
      })}
      {code.endsWith('\n') ? '\n' : null}
    </>
  );
});
