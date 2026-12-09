import { AutoRepairResult, RepairActionItem, SyntaxErrorItem } from '../types/studio';

export type LexMode =
  | 'code'
  | 'single'
  | 'double'
  | 'template'
  | 'line_comment'
  | 'block_comment'
  | 'regex';

export interface LexStackItem {
  kind: 'brace' | 'paren' | 'bracket' | 'template' | 'template_interp';
  openChar: '{' | '(' | '[' | '`' | '${';
  closeChar: '}' | ')' | ']' | '`';
  line: number;
  col: number;
  charIndex: number;
  statementKeywordBefore?: string;
}

export interface JavaScriptScanResult {
  modeAtEof: LexMode;
  hasTrailingBackslash: boolean;
  stringOpenPos: { line: number; col: number; quote: "'" | '"' } | null;
  blockCommentOpenPos: { line: number; col: number } | null;
  regexOpenPos: { line: number; col: number } | null;
  unclosedStack: LexStackItem[];
  errors: SyntaxErrorItem[];
  eofLine: number;
  eofCol: number;
  codeSkeleton: string;
}

const REGEX_PRECEDING_KEYWORDS = new Set([
  'return',
  'throw',
  'case',
  'delete',
  'void',
  'typeof',
  'await',
  'yield',
  'in',
  'instanceof',
  'of',
  'new',
  'else',
  'do',
  'export',
  'default',
]);

const REGEX_PRECEDING_CHARS = new Set([
  '(',
  '[',
  '{',
  ',',
  ';',
  ':',
  '?',
  '=',
  '!',
  '&',
  '|',
  '^',
  '~',
  '+',
  '-',
  '*',
  '/',
  '%',
  '<',
  '>',
  '}',
]);

/**
 * Shared deterministic JavaScript/ESM lexical scanner.
 * Properly tracks strings (' / "), template literals (` with nested ${...}),
 * line & block comments (// and /* ... *\/), regex literals (/.../g), and bracket stack.
 */
export function scanJavaScriptStructure(code: string): JavaScriptScanResult {
  const errors: SyntaxErrorItem[] = [];
  const stack: LexStackItem[] = [];
  const skeletonChars: string[] = [];

  let line = 1;
  let col = 1;
  let i = 0;
  const len = code.length;

  let mode: LexMode = 'code';
  let hasTrailingBackslash = false;
  let stringOpenPos: { line: number; col: number; quote: "'" | '"' } | null = null;
  let blockCommentOpenPos: { line: number; col: number } | null = null;
  let regexOpenPos: { line: number; col: number } | null = null;
  let inRegexCharClass = false;

  let canStartRegex = true;
  let currentWord = '';
  let lastWordBeforeOpen = '';

  const flushWord = () => {
    if (!currentWord) return;
    lastWordBeforeOpen = currentWord;
    canStartRegex = REGEX_PRECEDING_KEYWORDS.has(currentWord);
    currentWord = '';
  };

  while (i < len) {
    const ch = code[i];
    const next = i + 1 < len ? code[i + 1] : '';

    if (ch === '\n') {
      if (mode === 'line_comment') {
        mode = 'code';
      } else if (mode === 'regex') {
        // Regex literals cannot span unescaped raw newlines; recover cleanly
        mode = 'code';
        inRegexCharClass = false;
        canStartRegex = true;
      }
      if (mode === 'code') {
        flushWord();
      }
      skeletonChars.push('\n');
      line += 1;
      col = 1;
      i += 1;
      continue;
    }

    if (mode === 'line_comment') {
      skeletonChars.push(' ');
      i += 1;
      col += 1;
      continue;
    }

    if (mode === 'block_comment') {
      if (ch === '*' && next === '/') {
        skeletonChars.push('  ');
        mode = 'code';
        blockCommentOpenPos = null;
        i += 2;
        col += 2;
      } else {
        skeletonChars.push(' ');
        i += 1;
        col += 1;
      }
      continue;
    }

    if (mode === 'single' || mode === 'double') {
      const quoteChar = mode === 'single' ? "'" : '"';
      if (ch === '\\') {
        if (i + 1 >= len) {
          hasTrailingBackslash = true;
          skeletonChars.push(' ');
          i += 1;
          col += 1;
        } else if (next === '\r' && code[i + 2] === '\n') {
          skeletonChars.push('  \n');
          line += 1;
          col = 1;
          i += 3;
        } else if (next === '\n') {
          skeletonChars.push(' \n');
          line += 1;
          col = 1;
          i += 2;
        } else {
          skeletonChars.push('  ');
          i += 2;
          col += 2;
        }
        continue;
      }
      if (ch === quoteChar) {
        mode = 'code';
        stringOpenPos = null;
        canStartRegex = false;
      }
      skeletonChars.push(' ');
      i += 1;
      col += 1;
      continue;
    }

    if (mode === 'regex') {
      skeletonChars.push(' ');
      if (ch === '\\') {
        if (i + 1 >= len) {
          hasTrailingBackslash = true;
          i += 1;
          col += 1;
        } else {
          i += 2;
          col += 2;
        }
        continue;
      }
      if (ch === '[') {
        inRegexCharClass = true;
      } else if (ch === ']') {
        inRegexCharClass = false;
      } else if (ch === '/' && !inRegexCharClass) {
        mode = 'code';
        regexOpenPos = null;
        inRegexCharClass = false;
        canStartRegex = false;
        i += 1;
        col += 1;
        while (i < len && /[a-zA-Z]/.test(code[i])) {
          skeletonChars.push(' ');
          i += 1;
          col += 1;
        }
        continue;
      }
      i += 1;
      col += 1;
      continue;
    }

    if (mode === 'template') {
      if (ch === '\\') {
        if (i + 1 >= len) {
          hasTrailingBackslash = true;
          skeletonChars.push(' ');
          i += 1;
          col += 1;
        } else if (next === '\r' && code[i + 2] === '\n') {
          skeletonChars.push('  \n');
          line += 1;
          col = 1;
          i += 3;
        } else if (next === '\n') {
          skeletonChars.push(' \n');
          line += 1;
          col = 1;
          i += 2;
        } else {
          skeletonChars.push('  ');
          i += 2;
          col += 2;
        }
        continue;
      }
      if (ch === '$' && next === '{') {
        stack.push({
          kind: 'template_interp',
          openChar: '${',
          closeChar: '}',
          line,
          col,
          charIndex: i,
        });
        skeletonChars.push('${');
        mode = 'code';
        canStartRegex = true;
        currentWord = '';
        i += 2;
        col += 2;
        continue;
      }
      if (ch === '`') {
        const top = stack[stack.length - 1];
        if (top && top.kind === 'template') {
          stack.pop();
        }
        mode = 'code';
        canStartRegex = false;
        skeletonChars.push('`');
        i += 1;
        col += 1;
        continue;
      }
      skeletonChars.push(' ');
      i += 1;
      col += 1;
      continue;
    }

    // mode === 'code'
    if (/[A-Za-z0-9_$]/.test(ch)) {
      currentWord += ch;
      skeletonChars.push(ch);
      i += 1;
      col += 1;
      continue;
    }

    flushWord();

    if (/\s/.test(ch)) {
      skeletonChars.push(ch);
      i += 1;
      col += 1;
      continue;
    }

    if (ch === '/' && next === '/') {
      mode = 'line_comment';
      skeletonChars.push('  ');
      i += 2;
      col += 2;
      continue;
    }

    if (ch === '/' && next === '*') {
      mode = 'block_comment';
      blockCommentOpenPos = { line, col };
      skeletonChars.push('  ');
      i += 2;
      col += 2;
      continue;
    }

    if (ch === '/' && canStartRegex) {
      mode = 'regex';
      regexOpenPos = { line, col };
      inRegexCharClass = false;
      skeletonChars.push(' ');
      i += 1;
      col += 1;
      continue;
    }

    if (ch === "'") {
      mode = 'single';
      stringOpenPos = { line, col, quote: "'" };
      skeletonChars.push("'");
      i += 1;
      col += 1;
      continue;
    }

    if (ch === '"') {
      mode = 'double';
      stringOpenPos = { line, col, quote: '"' };
      skeletonChars.push('"');
      i += 1;
      col += 1;
      continue;
    }

    if (ch === '`') {
      stack.push({
        kind: 'template',
        openChar: '`',
        closeChar: '`',
        line,
        col,
        charIndex: i,
      });
      mode = 'template';
      skeletonChars.push('`');
      i += 1;
      col += 1;
      continue;
    }

    skeletonChars.push(ch);

    if (ch === '{') {
      stack.push({
        kind: 'brace',
        openChar: '{',
        closeChar: '}',
        line,
        col,
        charIndex: i,
      });
      canStartRegex = true;
      lastWordBeforeOpen = '';
    } else if (ch === '(') {
      stack.push({
        kind: 'paren',
        openChar: '(',
        closeChar: ')',
        line,
        col,
        charIndex: i,
        statementKeywordBefore: lastWordBeforeOpen,
      });
      canStartRegex = true;
      lastWordBeforeOpen = '';
    } else if (ch === '[') {
      stack.push({
        kind: 'bracket',
        openChar: '[',
        closeChar: ']',
        line,
        col,
        charIndex: i,
      });
      canStartRegex = true;
      lastWordBeforeOpen = '';
    } else if (ch === '}' || ch === ')' || ch === ']') {
      const top = stack[stack.length - 1];
      if (!top || top.kind === 'template') {
        errors.push({ line, column: col, text: `סוגר מיותר '${ch}' ללא פתיחה מתאימה` });
      } else if (top.closeChar !== ch) {
        errors.push({
          line,
          column: col,
          text: `חוסר התאמה בסוגריים: נמצא '${ch}', צפוי '${top.closeChar}' (נפתח בשורה ${top.line})`,
        });
        stack.pop();
      } else {
        stack.pop();
        if (top.kind === 'template_interp') {
          mode = 'template';
        }
      }
      canStartRegex = ch === '}';
      lastWordBeforeOpen = '';
    } else {
      canStartRegex = REGEX_PRECEDING_CHARS.has(ch);
      lastWordBeforeOpen = '';
    }

    i += 1;
    col += 1;
  }

  if (mode === 'single' || mode === 'double') {
    errors.push({
      line: stringOpenPos?.line ?? line,
      column: stringOpenPos?.col ?? col,
      text: `מחרוזת טקסט פתוחה (${mode === 'single' ? "'" : '"'}) לא נסגרה עד סוף הקובץ`,
    });
  } else if (mode === 'template') {
    const topTmpl = [...stack].reverse().find((s) => s.kind === 'template');
    errors.push({
      line: topTmpl?.line ?? line,
      column: topTmpl?.col ?? col,
      text: 'מחרוזת Template Literal (`) פתוחה לא נסגרה עד סוף הקובץ',
    });
  } else if (mode === 'block_comment') {
    errors.push({
      line: blockCommentOpenPos?.line ?? line,
      column: blockCommentOpenPos?.col ?? col,
      text: 'הערת בלוק /* ... */ לא סגורה בסוף הקובץ',
    });
  } else if (mode === 'regex') {
    errors.push({
      line: regexOpenPos?.line ?? line,
      column: regexOpenPos?.col ?? col,
      text: 'ביטוי RegExp (/.../) לא סגור בסוף הקובץ',
    });
  }

  for (const unclosed of stack) {
    if (unclosed.kind === 'template') continue;
    errors.push({
      line: unclosed.line,
      column: unclosed.col,
      text:
        unclosed.kind === 'template_interp'
          ? `ביטוי \${...} שנפתח בשורה ${unclosed.line} לא נסגר (חסר '}')`
          : `סוגר '${unclosed.openChar}' שנפתח בשורה ${unclosed.line} לא נסגר (חסר '${unclosed.closeChar}')`,
    });
  }

  return {
    modeAtEof: mode,
    hasTrailingBackslash,
    stringOpenPos,
    blockCommentOpenPos,
    regexOpenPos,
    unclosedStack: stack,
    errors,
    eofLine: line,
    eofCol: col,
    codeSkeleton: skeletonChars.join(''),
  };
}

function buildSafeBootCompletionBlock(skeleton: string): {
  snippet: string;
  addedExpressListen: boolean;
  addedWhatsAppBoot: boolean;
} {
  const hasAppListen = /\bapp\s*\.\s*listen\s*\(/.test(skeleton);
  const hasWhatsAppInit =
    /\bnew\s+(?:__NoaWAClient|Client)\s*\(/.test(skeleton) ||
    /\binitWhatsAppClients\s*\(/.test(skeleton) ||
    /\b__bootNoaWhatsApp\s*\(/.test(skeleton) ||
    /\bclientNoa\s*\.\s*initialize\s*\(/.test(skeleton);

  if (hasAppListen && hasWhatsAppInit) {
    return { snippet: '', addedExpressListen: false, addedWhatsAppBoot: false };
  }

  const hasAppDecl = /\b(?:const|let|var)\s+app\b/.test(skeleton);
  const hasHealthRoute = /\bapp\s*\.\s*get\s*\(\s*['"]\/health['"]/.test(skeleton);
  const hasClientNoaDecl = /\b(?:let|var|const)\s+clientNoa\b/.test(skeleton);
  const hasIsNoaReadyDecl = /\b(?:let|var|const)\s+isNoaReady\b/.test(skeleton);

  const lines: string[] = [
    '',
    '// ==============================================================================',
    '// [Auto-Repair] בלוק אתחול בטוח של Express + whatsapp-web.js (הושלם אוטומטית)',
    '// ==============================================================================',
    "import { createRequire as __noaBootCreateRequire } from 'module';",
    "const __noaBootReq = typeof require === 'function' ? require : __noaBootCreateRequire(import.meta.url);",
    "const __noaBootExpress = __noaBootReq('express');",
    "const __noaBootCors = __noaBootReq('cors');",
    'const __noaBootPort = Number(process.env.BRIDGE_PORT || process.env.PORT || 3001);',
  ];

  if (!hasAppDecl) {
    lines.push('const app = __noaBootExpress();');
    lines.push('app.use(__noaBootCors());');
    lines.push("app.use(__noaBootExpress.json({ limit: '25mb' }));");
  }

  if (!hasClientNoaDecl) {
    lines.push('let clientNoa = null;');
  }
  if (!hasIsNoaReadyDecl) {
    lines.push('let isNoaReady = false;');
  }

  lines.push("let __noaLatestQrDataUrl = '';");

  if (!hasHealthRoute) {
    lines.push('');
    lines.push("app.get('/health', (_req, res) => {");
    lines.push('  res.json({');
    lines.push('    ok: true,');
    lines.push("    service: 'noa-server-2',");
    lines.push("    isNoaReady: typeof isNoaReady !== 'undefined' ? isNoaReady : false");
    lines.push('  });');
    lines.push('});');
  }

  const addedWhatsAppBoot = !hasWhatsAppInit;
  if (addedWhatsAppBoot) {
    lines.push('');
    lines.push('function __bootNoaWhatsApp() {');
    lines.push("  const __noaQrcodeTerminal = __noaBootReq('qrcode-terminal');");
    lines.push("  const __noaQRCode = __noaBootReq('qrcode');");
    lines.push("  const { Client: __NoaWAClient, LocalAuth: __NoaLocalAuth } = __noaBootReq('whatsapp-web.js');");
    lines.push('');
    lines.push('  clientNoa = new __NoaWAClient({');
    lines.push("    authStrategy: new __NoaLocalAuth({ clientId: 'noa-saban-session' }),");
    lines.push('    puppeteer: {');
    lines.push("      headless: (process.env.HEADLESS || 'true') === 'true',");
    lines.push("      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']");
    lines.push('    }');
    lines.push('  });');
    lines.push('');
    lines.push("  clientNoa.on('qr', async (qr) => {");
    lines.push('    __noaQrcodeTerminal.generate(qr, { small: true });');
    lines.push('    try {');
    lines.push('      __noaLatestQrDataUrl = await __noaQRCode.toDataURL(qr);');
    lines.push('    } catch (_) {}');
    lines.push('  });');
    lines.push('');
    lines.push("  clientNoa.on('ready', () => {");
    lines.push('    isNoaReady = true;');
    lines.push("    console.log('✅ נועה AI מחוברת לוואטסאפ ומוכנה לעבודה!');");
    lines.push("    if (typeof startNoaTasksEngine === 'function') startNoaTasksEngine();");
    lines.push('  });');
    lines.push('');
    lines.push("  clientNoa.on('message', async (msg) => {");
    lines.push('    try {');
    lines.push('      if (!msg || !msg.body) return;');
    lines.push("      if (String(msg.from || '').includes('@g.us')) return;");
    lines.push("      if (typeof isHarelBlocked === 'function' && (isHarelBlocked(msg.from) || isHarelBlocked(msg.author))) return;");
    lines.push("      if (typeof isRamiSender === 'function' && typeof isRamiCommand === 'function' && isRamiSender(msg) && isRamiCommand(msg.body)) {");
    lines.push("        if (typeof handleRamiControlCommand === 'function') await handleRamiControlCommand(msg);");
    lines.push('        return;');
    lines.push('      }');
    lines.push("      if (typeof handleCustomerAgentMessage === 'function') await handleCustomerAgentMessage(msg);");
    lines.push('    } catch (err) {');
    lines.push("      console.error('❌ שגיאה בטיפול בהודעה:', err.message);");
    lines.push('    }');
    lines.push('  });');
    lines.push('');
    lines.push('  clientNoa.initialize().catch((err) => {');
    lines.push("    console.error('❌ אתחול WhatsApp נכשל:', err.message);");
    lines.push('  });');
    lines.push('}');
  }

  const addedExpressListen = !hasAppListen;
  if (addedExpressListen) {
    lines.push('');
    lines.push("app.listen(__noaBootPort, '0.0.0.0', () => {");
    lines.push('  console.log(`🚀 שרת נועה AI פעיל על פורט ${__noaBootPort}`);');
    if (addedWhatsAppBoot) {
      lines.push("  if (process.env.DISABLE_WHATSAPP_BOOT !== 'true') {");
      lines.push('    __bootNoaWhatsApp();');
      lines.push('  }');
    }
    lines.push('});');
  } else if (addedWhatsAppBoot) {
    lines.push('');
    lines.push("if (process.env.DISABLE_WHATSAPP_BOOT !== 'true') {");
    lines.push('  __bootNoaWhatsApp();');
    lines.push('}');
  }

  return {
    snippet: lines.join('\n'),
    addedExpressListen,
    addedWhatsAppBoot,
  };
}

/**
 * Deterministic Auto-Repair & Syntax Sanitizer for Node.js ESM (.mjs) files.
 * 1. Closes dangling backslashes, unterminated comments, regex literals, and open quotes (' / " / ` + ${...}).
 * 2. Unwinds unclosed brackets ({, (, [) in exact reverse LIFO order with line & col diagnostics.
 * 3. Completes truncated trailing expressions (like trailing ., =, +, empty ${...}, headerless if/const).
 * 4. Appends safe Express app.listen + whatsapp-web.js boot block if missing (never duplicating existing blocks).
 */
export function autoRepairServerCode(
  rawCode: string,
  options?: { ensureBootBlock?: boolean }
): AutoRepairResult {
  const ensureBootBlock = options?.ensureBootBlock ?? true;
  const normalizedInput = String(rawCode || '').replace(/\r\n/g, '\n');
  const initialScan = scanJavaScriptStructure(normalizedInput);

  if (!normalizedInput.trim()) {
    return {
      originalCode: normalizedInput,
      repairedCode: normalizedInput,
      wasRepaired: false,
      repairs: [],
      rawErrorsBeforeRepair: [],
      appendedBootBlocks: { addedExpressListen: false, addedWhatsAppBoot: false },
    };
  }

  let repaired = normalizedInput;
  const repairs: RepairActionItem[] = [];

  // Step 1: Handle dangling trailing escape backslash inside string/template/regex
  if (
    initialScan.hasTrailingBackslash &&
    (initialScan.modeAtEof === 'single' ||
      initialScan.modeAtEof === 'double' ||
      initialScan.modeAtEof === 'template' ||
      initialScan.modeAtEof === 'regex')
  ) {
    repaired += '\\';
    repairs.push({
      id: `escape-${repairs.length}`,
      category: 'string',
      line: initialScan.eofLine,
      column: initialScan.eofCol,
      addedSnippet: '\\',
      description: `הושלם תו escape בודד (\\) בסוף שורה ${initialScan.eofLine} כדי למנוע בריחת מרכאות הסגירה`,
    });
  }

  // Step 2: Close active EOF string, block comment, or regex literal
  if (initialScan.modeAtEof === 'block_comment') {
    repaired += ' */';
    repairs.push({
      id: `comment-${repairs.length}`,
      category: 'comment',
      line: initialScan.blockCommentOpenPos?.line,
      column: initialScan.blockCommentOpenPos?.col,
      addedSnippet: ' */',
      description: `נסגרה הערת בלוק /* ... */ (נפתחה בשורה ${initialScan.blockCommentOpenPos?.line ?? initialScan.eofLine})`,
    });
  } else if (initialScan.modeAtEof === 'regex') {
    repaired += '/';
    repairs.push({
      id: `regex-${repairs.length}`,
      category: 'expression',
      line: initialScan.regexOpenPos?.line,
      column: initialScan.regexOpenPos?.col,
      addedSnippet: '/',
      description: `נסגר ביטוי RegExp פתוח (נפתח בשורה ${initialScan.regexOpenPos?.line ?? initialScan.eofLine})`,
    });
  } else if (initialScan.modeAtEof === 'single' || initialScan.modeAtEof === 'double') {
    const q = initialScan.modeAtEof === 'single' ? "'" : '"';
    repaired += q;
    repairs.push({
      id: `quote-${repairs.length}`,
      category: 'string',
      line: initialScan.stringOpenPos?.line,
      column: initialScan.stringOpenPos?.col,
      addedSnippet: q,
      description: `נסגרה מחרוזת פתוחה (${q}) בסוף הקובץ (נפתחה בשורה ${initialScan.stringOpenPos?.line ?? initialScan.eofLine}, עמודה ${initialScan.stringOpenPos?.col ?? 1})`,
    });
  }

  // Step 3: Repair incomplete trailing expression in code mode before LIFO bracket unwinding
  if (initialScan.modeAtEof === 'code') {
    const trimmedRight = repaired.replace(/[ \t\n]+$/, '');
    const lastLine = trimmedRight.split('\n').pop() || '';
    const topItem = initialScan.unclosedStack[initialScan.unclosedStack.length - 1];

    if (
      topItem?.kind === 'template_interp' &&
      repaired.slice(topItem.charIndex + 2).trim() === ''
    ) {
      repaired += "''";
      repairs.push({
        id: `expr-interp-${repairs.length}`,
        category: 'template',
        line: topItem.line,
        column: topItem.col,
        addedSnippet: "''",
        description: `הושלם ערך ריק ('') בתוך ביטוי \${...} שנקטע בשורה ${topItem.line}`,
      });
    } else if (/^\s*const\s+[A-Za-z_$][A-Za-z0-9_$]*\s*$/.test(lastLine)) {
      repaired += ' = undefined;';
      repairs.push({
        id: `expr-const-${repairs.length}`,
        category: 'expression',
        line: initialScan.eofLine,
        addedSnippet: ' = undefined;',
        description: `הושלמה אתחלת משתנה const שנקטעה בשורה ${initialScan.eofLine}`,
      });
    } else if (/(?<!\.)\.\s*$/.test(trimmedRight) && /[A-Za-z0-9_$)\]]\.\s*$/.test(trimmedRight)) {
      const lastDotIdx = repaired.lastIndexOf('.');
      repaired = repaired.slice(0, lastDotIdx) + repaired.slice(lastDotIdx + 1);
      repairs.push({
        id: `expr-dot-${repairs.length}`,
        category: 'expression',
        line: initialScan.eofLine,
        addedSnippet: '(הסרת . תלויה)',
        description: `הוסרה נקודה תלויה (.) שנקטעה לפני מאפיין בשורה ${initialScan.eofLine}`,
      });
    } else if (/=>\s*$/.test(trimmedRight)) {
      repaired += ' {}';
      repairs.push({
        id: `expr-arrow-${repairs.length}`,
        category: 'expression',
        line: initialScan.eofLine,
        addedSnippet: ' {}',
        description: `הושלם גוף פונקציית חץ (=> {}) בשורה ${initialScan.eofLine}`,
      });
    } else if (/\bthrow\s*$/.test(trimmedRight)) {
      repaired += " new Error('truncated')";
      repairs.push({
        id: `expr-throw-${repairs.length}`,
        category: 'expression',
        line: initialScan.eofLine,
        addedSnippet: " new Error('truncated')",
        description: `הושלמה פקודת throw שנקטעה בשורה ${initialScan.eofLine}`,
      });
    } else if (/\bawait\s*$/.test(trimmedRight)) {
      repaired += ' null';
      repairs.push({
        id: `expr-await-${repairs.length}`,
        category: 'expression',
        line: initialScan.eofLine,
        addedSnippet: ' null',
        description: `הושלם ביטוי await שנקטע בשורה ${initialScan.eofLine}`,
      });
    } else if (
      /(?:===|!==|==|!=|&&|\|\||\?\?|\+=|-=|\*=|\/=|=|\+|\*)\s*$/.test(trimmedRight) ||
      (/:\s*$/.test(trimmedRight) && !/\b(?:case\s+[^:\n]+|default)\s*:\s*$/.test(lastLine))
    ) {
      const addedVal = /\+\s*$/.test(trimmedRight) ? " ''" : ' null';
      repaired += addedVal;
      repairs.push({
        id: `expr-op-${repairs.length}`,
        category: 'expression',
        line: initialScan.eofLine,
        addedSnippet: addedVal.trim(),
        description: `הושלם ערך לאחר אופרטור קטוע בסוף שורה ${initialScan.eofLine}`,
      });
    }
  }

  // Step 4: Unwind open stack in exact reverse (LIFO) order:
  // Handles `[` -> `]`, `(` -> `)`, `${` -> `}`, `` ` `` -> `` ` ``, `{` -> `}`
  const stackToClose = [...initialScan.unclosedStack].reverse();
  const controlKeywordsNeedingBody = new Set(['if', 'for', 'while', 'catch', 'with', 'switch']);
  let addedAnyClosingBracket = false;

  for (let idx = 0; idx < stackToClose.length; idx++) {
    const item = stackToClose[idx];

    if (item.kind === 'template_interp') {
      // Check if expression inside ${...} became empty after earlier adjustments
      if (idx === 0 && initialScan.modeAtEof === 'code') {
        const inside = repaired.slice(item.charIndex + 2).trim();
        if (!inside) {
          repaired += "''";
        }
      }
      repaired += '}';
      repairs.push({
        id: `interp-close-${repairs.length}`,
        category: 'template',
        line: item.line,
        column: item.col,
        addedSnippet: '}',
        description: `נסגר ביטוי \${...} פתוח משורה ${item.line}, עמודה ${item.col} באמצעות '}'`,
      });
      addedAnyClosingBracket = true;
    } else if (item.kind === 'template') {
      repaired += '`';
      repairs.push({
        id: `tmpl-close-${repairs.length}`,
        category: 'template',
        line: item.line,
        column: item.col,
        addedSnippet: '`',
        description: `נסגר Template Literal (\`) פתוח משורה ${item.line}, עמודה ${item.col}`,
      });
      addedAnyClosingBracket = true;
    } else if (item.kind === 'bracket') {
      repaired += ']';
      repairs.push({
        id: `bracket-close-${repairs.length}`,
        category: 'bracket',
        line: item.line,
        column: item.col,
        addedSnippet: ']',
        description: `נסגר סוגר מרובע '[' משורה ${item.line}, עמודה ${item.col} באמצעות ']'`,
      });
      addedAnyClosingBracket = true;
    } else if (item.kind === 'paren') {
      repaired += ')';
      repairs.push({
        id: `paren-close-${repairs.length}`,
        category: 'bracket',
        line: item.line,
        column: item.col,
        addedSnippet: ')',
        description: `נסגר סוגר עגול '(' משורה ${item.line}, עמודה ${item.col} באמצעות ')'`,
      });
      if (
        item.statementKeywordBefore &&
        controlKeywordsNeedingBody.has(item.statementKeywordBefore)
      ) {
        repaired += ' {}';
        repairs.push({
          id: `ctrl-body-${repairs.length}`,
          category: 'expression',
          line: item.line,
          addedSnippet: ' {}',
          description: `הושלם בלוק גוף ריק '{}' עבור פקודת ${item.statementKeywordBefore} משורה ${item.line}`,
        });
      }
      addedAnyClosingBracket = true;
    } else if (item.kind === 'brace') {
      repaired += addedAnyClosingBracket ? '\n}' : '\n}';
      repairs.push({
        id: `brace-close-${repairs.length}`,
        category: 'bracket',
        line: item.line,
        column: item.col,
        addedSnippet: '}',
        description: `נסגר סוגר מסולסל '{' משורה ${item.line}, עמודה ${item.col} באמצעות '}'`,
      });
      addedAnyClosingBracket = true;
    }
  }

  // Step 5: Safe Express app.listen & whatsapp-web.js boot completion (without duplicates)
  let addedExpressListen = false;
  let addedWhatsAppBoot = false;

  if (ensureBootBlock) {
    const postBraceScan = scanJavaScriptStructure(repaired);
    const bootCompletion = buildSafeBootCompletionBlock(postBraceScan.codeSkeleton);
    if (bootCompletion.snippet) {
      repaired = `${repaired.replace(/\s+$/, '')}\n${bootCompletion.snippet}\n`;
      addedExpressListen = bootCompletion.addedExpressListen;
      addedWhatsAppBoot = bootCompletion.addedWhatsAppBoot;

      if (addedExpressListen) {
        repairs.push({
          id: `boot-express-${repairs.length}`,
          category: 'boot',
          addedSnippet: 'app.listen(...)',
          description: 'הושלם בלוק Express (/health + app.listen) בטוח בסוף הקובץ ללא כפילויות',
        });
      }
      if (addedWhatsAppBoot) {
        repairs.push({
          id: `boot-wa-${repairs.length}`,
          category: 'boot',
          addedSnippet: '__bootNoaWhatsApp()',
          description:
            'הושלם אתחול whatsapp-web.js (clientNoa + QR + הגנת @g.us וחסימת הראל) בסוף הקובץ',
        });
      }
    }
  }

  return {
    originalCode: normalizedInput,
    repairedCode: repaired,
    wasRepaired: repairs.length > 0,
    repairs,
    rawErrorsBeforeRepair: initialScan.errors,
    appendedBootBlocks: {
      addedExpressListen,
      addedWhatsAppBoot,
    },
  };
}
