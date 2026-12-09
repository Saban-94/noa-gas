import { SyntaxValidationResult } from '../types/studio';
import { scanJavaScriptStructure } from './autoRepairEngine';

/**
 * Validates JavaScript/ESM source code in the browser by using the shared
 * regex-aware JS/ESM lexical scanner (handles strings, template literals with ${...},
 * comments, regex literals, and bracket balance).
 */
export function validateJavaScriptSyntax(code: string, modulesCount = 7): SyntaxValidationResult {
  const scan = scanJavaScriptStructure(code);
  const lines = code.split('\n').length;
  const skeleton = scan.codeSkeleton;

  return {
    valid: scan.errors.length === 0,
    errors: scan.errors,
    source: 'local',
    stats: {
      lines,
      chars: code.length,
      modulesCount,
      hasEnvLoader: code.includes('.env') && code.includes('process.env'),
      hasGetGasConnector:
        (code.includes('GET_CAPABLE_ACTIONS') && code.includes("method: 'GET'")) ||
        code.includes('callSabanBackend'),
      hasHarelBlock: code.includes('isHarelBlocked') || code.includes('HAREL_PHONES'),
      hasGroupSilence: code.includes('@g.us'),
      hasAppListen: /\bapp\s*\.\s*listen\s*\(/.test(skeleton),
      hasWhatsAppBoot:
        code.includes('whatsapp-web.js') &&
        (/\bnew\s+(?:__NoaWAClient|Client)\s*\(/.test(skeleton) ||
          code.includes('clientNoa') ||
          code.includes('initWhatsAppClients')),
    },
  };
}
