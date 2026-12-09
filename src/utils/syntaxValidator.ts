import { SyntaxErrorItem, SyntaxValidationResult } from '../types/studio';

/**
 * Validates JavaScript/ESM source code in the browser by lexing strings,
 * template literals (including nested ${...}), comments, and bracket balance.
 */
export function validateJavaScriptSyntax(code: string, modulesCount = 7): SyntaxValidationResult {
  const errors: SyntaxErrorItem[] = [];
  const stack: Array<{ char: string; expected: string; line: number; col: number }> = [];

  let line = 1;
  let col = 1;
  let i = 0;
  const len = code.length;

  let mode: 'code' | 'single' | 'double' | 'template' | 'line_comment' | 'block_comment' = 'code';
  const templateBraceDepth: number[] = [];

  while (i < len) {
    const ch = code[i];
    const next = i + 1 < len ? code[i + 1] : '';

    if (ch === '\n') {
      if (mode === 'line_comment') {
        mode = 'code';
      }
      line += 1;
      col = 1;
      i += 1;
      continue;
    }

    if (mode === 'line_comment') {
      i += 1;
      col += 1;
      continue;
    }

    if (mode === 'block_comment') {
      if (ch === '*' && next === '/') {
        mode = 'code';
        i += 2;
        col += 2;
      } else {
        i += 1;
        col += 1;
      }
      continue;
    }

    if (mode === 'single') {
      if (ch === '\\') {
        i += 2;
        col += 2;
        continue;
      }
      if (ch === "'") {
        mode = 'code';
      }
      i += 1;
      col += 1;
      continue;
    }

    if (mode === 'double') {
      if (ch === '\\') {
        i += 2;
        col += 2;
        continue;
      }
      if (ch === '"') {
        mode = 'code';
      }
      i += 1;
      col += 1;
      continue;
    }

    if (mode === 'template') {
      if (ch === '\\') {
        i += 2;
        col += 2;
        continue;
      }
      if (ch === '$' && next === '{') {
        stack.push({ char: '{', expected: '}', line, col });
        templateBraceDepth.push(stack.length);
        mode = 'code';
        i += 2;
        col += 2;
        continue;
      }
      if (ch === '`') {
        mode = 'code';
      }
      i += 1;
      col += 1;
      continue;
    }

    // Normal code mode
    if (ch === '/' && next === '/') {
      mode = 'line_comment';
      i += 2;
      col += 2;
      continue;
    }
    if (ch === '/' && next === '*') {
      mode = 'block_comment';
      i += 2;
      col += 2;
      continue;
    }
    if (ch === "'") {
      mode = 'single';
      i += 1;
      col += 1;
      continue;
    }
    if (ch === '"') {
      mode = 'double';
      i += 1;
      col += 1;
      continue;
    }
    if (ch === '`') {
      mode = 'template';
      i += 1;
      col += 1;
      continue;
    }

    if (ch === '{') {
      stack.push({ char: '{', expected: '}', line, col });
    } else if (ch === '(') {
      stack.push({ char: '(', expected: ')', line, col });
    } else if (ch === '[') {
      stack.push({ char: '[', expected: ']', line, col });
    } else if (ch === '}' || ch === ')' || ch === ']') {
      const top = stack[stack.length - 1];
      if (!top) {
        errors.push({ line, column: col, text: `סוגר מיותר '${ch}' ללא פתיחה מתאימה` });
      } else if (top.expected !== ch) {
        errors.push({
          line,
          column: col,
          text: `חוסר התאמה בסוגריים: נמצא '${ch}', צפוי '${top.expected}' (נפתח בשורה ${top.line})`,
        });
        stack.pop();
      } else {
        if (ch === '}' && templateBraceDepth.length > 0 && stack.length === templateBraceDepth[templateBraceDepth.length - 1]) {
          templateBraceDepth.pop();
          stack.pop();
          mode = 'template';
          i += 1;
          col += 1;
          continue;
        }
        stack.pop();
      }
    }

    i += 1;
    col += 1;
  }

  if (mode === 'single' || mode === 'double' || mode === 'template') {
    errors.push({ line, column: col, text: 'מחרוזת טקסט לא סגורה בסוף הקובץ' });
  }
  if (mode === 'block_comment') {
    errors.push({ line, column: col, text: 'הערת בלוק /* ... */ לא סגורה' });
  }
  for (const unclosed of stack) {
    errors.push({
      line: unclosed.line,
      column: unclosed.col,
      text: `סוגר '${unclosed.char}' שנפתח בשורה ${unclosed.line} לא נסגר (חסר '${unclosed.expected}')`,
    });
  }

  const lines = code.split('\n').length;

  return {
    valid: errors.length === 0,
    errors,
    source: 'local',
    stats: {
      lines,
      chars: code.length,
      modulesCount,
      hasEnvLoader: code.includes('.env') && code.includes('process.env'),
      hasGetGasConnector: code.includes('GET_CAPABLE_ACTIONS') && code.includes("method: 'GET'"),
      hasHarelBlock: code.includes('isHarelBlocked'),
      hasGroupSilence: code.includes('@g.us'),
      hasAppListen: /app\.listen\s*\(/.test(code),
      hasWhatsAppBoot: code.includes('whatsapp-web.js') && code.includes('new Client('),
    },
  };
}
