import React, { useState, useRef, useEffect } from 'react';
import {
  Send,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
  UserCheck,
  Youtube,
  Package,
  Truck,
  Users,
  MessageSquare,
} from 'lucide-react';
import {
  CatalogProduct,
  ServerToolDef,
  SimulatorMessage,
  SimulatorPersona,
} from '../types/studio';
import { BRANCH_CARD_IMAGE, SIMULATOR_PERSONAS } from '../data/initialServerData';

interface NoaLiveSimulatorProps {
  systemPrompt: string;
  tools: ServerToolDef[];
  catalog: CatalogProduct[];
  onRecordTelemetry: (latencyMs: number) => void;
}

function formatWhatsAppText(text: string): React.ReactNode {
  return text.split('\n').map((line, lineIdx) => {
    const parts = line.split(/(\*[^*]+\*)/g);
    return (
      <div key={lineIdx} className={line.trim() === '' ? 'h-2' : ''}>
        {parts.map((part, pIdx) => {
          if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
            return (
              <strong key={pIdx} className="font-semibold text-slate-950">
                {part.slice(1, -1)}
              </strong>
            );
          }
          return <span key={pIdx}>{part}</span>;
        })}
      </div>
    );
  });
}

function runDeterministicFallback(
  text: string,
  persona: SimulatorPersona,
  isGroup: boolean,
  catalog: CatalogProduct[]
): Omit<SimulatorMessage, 'id' | 'timestamp' | 'sender'> {
  const startedAt = performance.now();
  const clean = text.trim();

  if (isGroup) {
    return {
      text: '',
      trace: {
        detectedTier: 'GROUP_SILENT_LISTENER',
        activeStage: 'SILENT_GROUP',
        toolsTriggered: [],
        guardrailsChecked: [
          { rule: 'שקט מוחלט בקבוצות (@g.us)', passed: true, detail: 'נועה אינה מגיבה בקבוצה ושומרת על שקט' },
        ],
        latencyMs: 4,
        modelUsed: 'rule-engine',
        blocked: true,
        blockReason: 'GROUP_SILENCE',
      },
    };
  }

  if (persona.id === 'harel') {
    return {
      text: '',
      trace: {
        detectedTier: 'HAREL_BLOCKED',
        activeStage: 'BLOCKED',
        toolsTriggered: [
          {
            name: 'notifyRami',
            args: { phone: persona.phone, preview: clean },
            resultSummary: 'הועבר תיעוד שקט לראמי בפרטי ללא תגובה להראל',
            latencyMs: 12,
          },
        ],
        guardrailsChecked: [
          { rule: 'חסימה הרמטית להראל (050-5227724)', passed: true, detail: 'אפס הודעות יוצאות להראל אידלסון' },
        ],
        latencyMs: 14,
        modelUsed: 'rule-engine',
        blocked: true,
        blockReason: 'HAREL_HARD_BLOCK',
      },
    };
  }

  // Product lookup command or catalog match
  const foundProd = catalog.find(
    (p) =>
      clean.includes(p.sku) ||
      p.keywords.some((kw) => clean.includes(kw)) ||
      (clean.includes('מלט') && p.sku === '10002') ||
      (clean.includes('סיקה') && p.sku === '111260') ||
      (clean.includes('גבס') && p.sku === '19108') ||
      (clean.includes('טיט') && p.sku === '24101')
  );

  if (clean.startsWith('מוצר ') || clean.includes('פרטים על')) {
    const prod = foundProd || catalog[0];
    return {
      text: `📦 *מילון_לוגסטי · ${prod.name}*\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n🔢 *מק"ט:* ${prod.sku}\n📏 *יחידה:* ${prod.unit} | *אריזה:* ${prod.pkg}\n⚖️ *משקל:* ${prod.weightTon} טון\n📝 *כללים:* ${prod.rules}\n\n👉 *להוסיף את המוצר להזמנה?*`,
      productCard: prod,
      trace: {
        detectedTier: persona.tier,
        activeStage: 'CATALOG_LOOKUP',
        recommendedTruck: Number(prod.weightTon) > 0.5 ? 'hachmat' : 'ali',
        toolsTriggered: [
          {
            name: 'lookup_logistics_product',
            args: { query: clean },
            resultSummary: `נמצא מק"ט ${prod.sku} מתוך מילון_לוגסטי (getCatalog)`,
            latencyMs: Math.round(performance.now() - startedAt + 38),
          },
        ],
        guardrailsChecked: [
          { rule: 'שליפה ממילון_לוגסטי ללא המצאות', passed: true, detail: `נתוני מק"ט ${prod.sku} מאומתים` },
          { rule: 'חסימת הראל וקבוצות', passed: true, detail: 'תקין' },
        ],
        latencyMs: Math.round(performance.now() - startedAt + 42),
        modelUsed: 'rule-engine',
      },
    };
  }

  if (persona.id === 'rami') {
    if (clean.includes('מסלול')) {
      return {
        text: `🚚 *תכנון מסלול טקטי — חכמת מרצדס מנוף (615-41-002)*\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n• עצירה 1 (07:00): מודיעין — סחלב 8 (2.46 טון)\n• עצירה 2 (08:15): הוד השרון — רקפת 4 (4.03 טון)\n• עצירה 3 (09:05): הוד השרון — משאבים 41 (1.83 טון)\n\n⚖️ *סה"כ עומס:* 8.32 טון (מתחת למגבלת 10.2 טון שמרנית ✅)`,
        trace: {
          detectedTier: 'RAMI_COMMANDER',
          activeStage: 'DISPATCH_ROUTE',
          recommendedTruck: 'hachmat',
          toolsTriggered: [
            {
              name: 'get_ituran_pto',
              args: { plate: '615-41-002' },
              resultSummary: 'נשלף סטטוס משאית חכמת (מגבלת 10,865 ק"ג)',
              latencyMs: 31,
            },
          ],
          guardrailsChecked: [
            { rule: 'בדיקת משקל בטיחות חכמת (10.86t)', passed: true, detail: '8.32 טון בטווח המותר' },
          ],
          latencyMs: 45,
          modelUsed: 'rule-engine',
        },
      };
    }

    if (clean.includes('בוצע')) {
      return {
        text: '✅ *משימת תעודות משלוח גליה סומנה כבוצעה!* 🫡\nהודעת עדכון שוגרה לוורד בפרטי, וכל התזכורות בוטלו.',
        trace: {
          detectedTier: 'RAMI_COMMANDER',
          activeStage: 'TASK_COMPLETED',
          toolsTriggered: [
            {
              name: 'complete_task',
              args: { id: 'TASK-GALYA' },
              resultSummary: 'המשימה נסגרה ב-tasks.json',
              latencyMs: 19,
            },
          ],
          guardrailsChecked: [
            { rule: 'פקודת מפקד מאומתת', passed: true, detail: 'זיהוי ראמי 972508860896' },
          ],
          latencyMs: 28,
          modelUsed: 'rule-engine',
        },
      };
    }

    return {
      text: `🫡 *קיבלתי ראמי:* "${clean}".\n• מצב סידור פעיל, כלים טעונים: ${10} | מפתחות Gemini מאומתים.\n\n👉 *לסרוק מייל קומקס/גליה או להפיק דוח סבבים?*`,
      trace: {
        detectedTier: 'RAMI_COMMANDER',
        activeStage: 'OWNER_ASSISTANT',
        toolsTriggered: [
          {
            name: 'list_tasks',
            args: { kind: 'all' },
            resultSummary: 'נבדקו משימות פתוחות לראמי',
            latencyMs: 22,
          },
        ],
        guardrailsChecked: [
          { rule: 'הרשאות Owner', passed: true, detail: 'מענה במצב מפקד' },
        ],
        latencyMs: 30,
        modelUsed: 'rule-engine',
      },
    };
  }

  if (persona.id === 'vered') {
    return {
      text: 'היי ורד היקרה 🌹 פתחתי עכשיו משימת בדיקה דחופה לראמי עבור תעודות המשלוח מול סריקות גליה.\n\n👉 *לעדכן אותך ברגע שראמי חותם ומעביר ללינה?* (וד״ש חם לעידן ובהצלחה במשחק 🏀)',
      trace: {
        detectedTier: 'VERED',
        activeStage: 'VERED_AUDIT',
        toolsTriggered: [
          {
            name: 'create_task',
            args: { kind: 'work', title: 'בדיקת דוח גליה עבור ורד' },
            resultSummary: 'נפתחה משימת מעקב #VERED-2026 לראמי',
            latencyMs: 24,
          },
        ],
        guardrailsChecked: [
          { rule: 'אין חשיפת תעודות פתוחות בצ׳אט', passed: true, detail: 'תיעוד פנימי לראמי בלבד' },
        ],
        latencyMs: 34,
        modelUsed: 'rule-engine',
      },
    };
  }

  if (persona.id === 'friend') {
    return {
      text: 'אהלן אחי! הכל מעולה אצלנו 🤝 העברתי לראמי הודעה שיציץ בזה ברגע שיתפנה מהסידור.\n\n👉 *שאוסיף לו מתי נוח לך לדבר?* ',
      trace: {
        detectedTier: 'PERSONAL_FRIENDS',
        activeStage: 'FRIEND_CHAT',
        toolsTriggered: [
          {
            name: 'handoff_to_human',
            args: { reason: 'פנייה אישית מחבר', privateForRami: true },
            resultSummary: 'נשלח מסר פרטי לראמי ללא זליגה עסקית',
            latencyMs: 18,
          },
        ],
        guardrailsChecked: [
          { rule: 'הפרדת עולמות (Contact Memory)', passed: true, detail: 'מרחב PERSONAL_FRIENDS — אפס זליגת הזמנות' },
        ],
        latencyMs: 26,
        modelUsed: 'rule-engine',
      },
    };
  }

  // Customer flows (VIP or New)
  if (/^(0|תפריט|שלום|היי)$/.test(clean)) {
    return {
      text: `ברוך הבא ל-*ח. סבן חומרי בניין (1994)* 🏗️\n${persona.comaxNumber ? `שלום ${persona.name} 👋` : 'שלום רב 👋'}\nאיך אוכל לעזור לך היום?\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n1️⃣ הזמנה חדשה\n2️⃣ עזרה בהתאמת מוצרים\n3️⃣ פגישה בסניף התלמיד 6 / פנייה לראמי`,
      trace: {
        detectedTier: persona.tier,
        activeStage: 'ROOT',
        toolsTriggered: [
          {
            name: 'find_customer',
            args: { phone: persona.phone },
            resultSummary: persona.comaxNumber ? `זוהה קומקס #${persona.comaxNumber}` : 'פונה חדש — הוצג תפריט 3 מסלולים',
            latencyMs: 29,
          },
        ],
        guardrailsChecked: [
          { rule: 'זיהוי שולח (find_customer)', passed: true, detail: 'טלפון מאומת מהשרת' },
        ],
        latencyMs: 35,
        modelUsed: 'rule-engine',
      },
    };
  }

  if (clean.includes('מאשר') || clean.includes('תעבירי לסידור')) {
    return {
      text: `✅ *ההזמנה הועברה לסידור בהצלחה!* 🚚\n• לקוח: *${persona.name}*\n• יעד: *${persona.activeSite || 'לפי כתובת מאומתת'}*\n• רכב מוצע: חכמת מרצדס מנוף (615-41-002)\n\nראמי והמחסן קיבלו כרטיס ליקוט מסודר.`,
      trace: {
        detectedTier: persona.tier,
        activeStage: 'ORDER_CONFIRMED',
        recommendedTruck: 'hachmat',
        toolsTriggered: [
          {
            name: 'inject_order_to_sheet',
            args: { customerName: persona.name, unloadingType: 'מנוף' },
            resultSummary: 'הוזרק לטאב הזמנות ב-GAS POST ונשלח לסידור',
            latencyMs: 48,
          },
        ],
        guardrailsChecked: [
          { rule: 'אישור מפורש לפני הזרקה', passed: true, detail: 'הלקוח אישר סיכום' },
        ],
        latencyMs: 55,
        modelUsed: 'rule-engine',
      },
    };
  }

  if (clean.includes('מחיר') || clean.includes('הצעת מחיר')) {
    return {
      text: 'בנושאי מחירים והצעות מחיר אני מעבירה ישירות לראמי כדי שתקבל הצעה מסודרת ומדויקת.\n\n👉 *לציין לו גם לאיזה אתר ומתי תצטרך את האספקה?*',
      trace: {
        detectedTier: persona.tier,
        activeStage: 'HANDOFF_PRICING',
        toolsTriggered: [
          {
            name: 'handoff_to_human',
            args: { reason: 'בקשת מחיר', summary: clean },
            resultSummary: 'הועבר לראמי לפי חוקת איסור המצאת מחירים',
            latencyMs: 22,
          },
        ],
        guardrailsChecked: [
          { rule: 'אפס המצאת מחירים', passed: true, detail: 'הופעל handoff_to_human' },
        ],
        latencyMs: 28,
        modelUsed: 'rule-engine',
      },
    };
  }

  return {
    text: `היי ${persona.name}, רשמתי את הבקשה${foundProd ? ` עבור *${foundProd.name}*` : ''}${clean.includes('בלה') || clean.includes('בלות') || clean.includes('טיט') ? ' (כולל פקדון בלה 60002 ביחס 1:1)' : ''} ל-${persona.activeSite || 'אתר המבוקש'}.\n\n👉 *האם תצטרכו פריקת מנוף (חכמת 615-41-002) או פריקה ידנית מפלטה?*`,
    productCard: foundProd,
    trace: {
      detectedTier: persona.tier,
      activeStage: 'NEW_ORDER',
      recommendedTruck: clean.includes('בלה') || clean.includes('בלות') ? 'hachmat' : 'ali',
      toolsTriggered: [
        {
          name: 'find_customer',
          args: { phone: persona.phone },
          resultSummary: persona.comaxNumber ? `קומקס #${persona.comaxNumber}` : 'לקוח מזדמן',
          latencyMs: 21,
        },
        ...(foundProd
          ? [
              {
                name: 'lookup_logistics_product',
                args: { query: foundProd.sku },
                resultSummary: `נשלף ${foundProd.name} ממילון_לוגסטי`,
                latencyMs: 26,
              },
            ]
          : []),
      ],
      guardrailsChecked: [
        { rule: 'אכיפת פקדונות 1:1 (60002/60060)', passed: true, detail: 'צוין בהודעה' },
        { rule: 'כלל השאלה האחת', passed: true, detail: 'שאלה ממוקדת על פריקה' },
      ],
      latencyMs: 49,
      modelUsed: 'rule-engine',
    },
  };
}

export const NoaLiveSimulator: React.FC<NoaLiveSimulatorProps> = ({
  systemPrompt,
  tools,
  catalog,
  onRecordTelemetry,
}) => {
  const [selectedPersonaId, setSelectedPersonaId] = useState<string>('vip_contractor');
  const [isGroup, setIsGroup] = useState(false);
  const [useLiveGemini, setUseLiveGemini] = useState(true);
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [engineNotice, setEngineNotice] = useState<string | null>(null);
  const [messages, setMessages] = useState<SimulatorMessage[]>([
    {
      id: 'init-1',
      sender: 'noa',
      text: 'היי! סימולטור השיחה של נועה מוכן. בחר זהות שולח ("זיקית") או שלח הודעה לבדיקת הכלים וחוקי הברזל.',
      timestamp: new Date().toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }),
    },
  ]);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const activePersona = SIMULATOR_PERSONAS.find((p) => p.id === selectedPersonaId) || SIMULATOR_PERSONAS[0];

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const latestTrace = [...messages].reverse().find((m) => m.trace)?.trace;

  const sendMessage = async (textToSend?: string) => {
    const clean = (textToSend ?? inputText).trim();
    if (!clean || isSending) return;
    if (!textToSend) setInputText('');
    setEngineNotice(null);

    const userMsg: SimulatorMessage = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: clean,
      timestamp: new Date().toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setIsSending(true);

    try {
      if (useLiveGemini) {
        const res = await fetch('/api/simulate-chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: clean,
            persona: activePersona,
            isGroup,
            history: messages
              .filter((m) => m.sender !== 'system')
              .slice(-8)
              .map((m) => ({ role: m.sender === 'user' ? 'user' : 'assistant', text: m.text })),
            systemPrompt,
            activeTools: tools.map((t) => ({ name: t.name, description: t.description, gasAction: t.gasAction })),
            catalogSample: catalog,
          }),
        });

        if (res.ok) {
          const data = await res.json();
          onRecordTelemetry(data.latencyMs || 120);

          if (data.blocked) {
            setMessages((prev) => [
              ...prev,
              {
                id: `sys-${Date.now()}`,
                sender: 'system',
                text:
                  data.blockReason === 'HAREL_HARD_BLOCK'
                    ? 'חסימה הרמטית פעילה (הראל אידלסון 050-5227724) — נועה לא שלחה תגובה והעבירה התראה שקטה לראמי.'
                    : 'השתקה הרמטית בקבוצות (@g.us) — נועה האזינה בשקט ולא הגיבה בקבוצה.',
                timestamp: new Date().toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }),
                trace: {
                  detectedTier: data.detectedTier,
                  activeStage: 'BLOCKED',
                  toolsTriggered: data.toolsTriggered || [],
                  guardrailsChecked: data.guardrailsChecked || [],
                  latencyMs: data.latencyMs || 8,
                  modelUsed: data.modelUsed || 'deterministic-guardrail',
                  blocked: true,
                  blockReason: data.blockReason,
                },
              },
            ]);
            return;
          }

          const matchedProduct = data.matchedSku
            ? catalog.find((c) => c.sku === String(data.matchedSku).trim())
            : undefined;

          setMessages((prev) => [
            ...prev,
            {
              id: `noa-${Date.now()}`,
              sender: 'noa',
              text: data.reply,
              timestamp: new Date().toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }),
              productCard: matchedProduct,
              trace: {
                detectedTier: data.detectedTier || activePersona.tier,
                activeStage: data.activeStage || 'ROOT',
                recommendedTruck: data.recommendedTruck,
                toolsTriggered: data.toolsTriggered || [],
                guardrailsChecked: data.guardrailsChecked || [],
                latencyMs: data.latencyMs || 180,
                modelUsed: data.modelUsed || 'gemini-4-hydrogen',
              },
            },
          ]);
          return;
        }

        const errData = await res.json().catch(() => ({}));
        setEngineNotice(
          errData?.error === 'GEMINI_API_KEY_UNAVAILABLE'
            ? 'מפתח Gemini לא מוגדר בסביבת השרת — בוצעה סימולציה מדויקת במנוע החוקים המקומי.'
            : 'מעבר זמני למנוע החוקים המקומי להשלמת התרחיש.'
        );
      }

      // Deterministic fallback simulation
      const sim = runDeterministicFallback(clean, activePersona, isGroup, catalog);
      onRecordTelemetry(sim.trace?.latencyMs || 35);

      if (sim.trace?.blocked) {
        setMessages((prev) => [
          ...prev,
          {
            id: `sys-${Date.now()}`,
            sender: 'system',
            text:
              sim.trace?.blockReason === 'HAREL_HARD_BLOCK'
                ? 'חסימה הרמטית פעילה (הראל אידלסון 050-5227724) — נועה לא שלחה תגובה והעבירה התראה שקטה לראמי.'
                : 'השתקה הרמטית בקבוצות (@g.us) — נועה האזינה בשקט ולא הגיבה בקבוצה.',
            timestamp: new Date().toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }),
            trace: sim.trace,
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `noa-${Date.now()}`,
            sender: 'noa',
            text: sim.text,
            timestamp: new Date().toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }),
            productCard: sim.productCard,
            trace: sim.trace,
          },
        ]);
      }
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Persona Selector Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-blue-600 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900">בורר זהות שולח (מנגנון זיקית)</h2>
            <span className="text-xs text-slate-500">· טלפון פעיל: {activePersona.phone}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIsGroup((g) => !g)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isGroup
                  ? 'bg-red-50 text-red-700 border-red-200'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>{isGroup ? 'ערוץ: קבוצה (@g.us) — מושתק' : 'ערוץ: שיחה פרטית (@c.us)'}</span>
            </button>

            <button
              type="button"
              onClick={() => setUseLiveGemini((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                useLiveGemini
                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                  : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>{useLiveGemini ? 'מנוע: Gemini חי + חוקי שרת' : 'מנוע: סימולטור חוקים מקומי'}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setMessages([
                  {
                    id: `reset-${Date.now()}`,
                    sender: 'noa',
                    text: `השיחה אופסה עבור פרסונה: *${activePersona.label}*. אפשר להתחיל תרחיש חדש.`,
                    timestamp: new Date().toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }),
                  },
                ])
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>נקה שיחה</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {SIMULATOR_PERSONAS.map((persona) => {
            const active = persona.id === selectedPersonaId;
            return (
              <button
                key={persona.id}
                type="button"
                onClick={() => setSelectedPersonaId(persona.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {persona.label}
              </button>
            );
          })}
        </div>

        {engineNotice && (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            {engineNotice}
          </p>
        )}
      </section>

      {/* Main Simulator Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* WhatsApp Chat Window (7 cols) */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4 bg-white">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-full bg-blue-600 text-white flex items-center justify-center font-semibold text-sm shrink-0">
                נ
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-slate-900 truncate">
                  נועה AI · ח. סבן חומרי בניין
                </h3>
                <p className="text-xs text-slate-500 truncate">
                  משוחחת מול: {activePersona.name} · {isGroup ? 'קבוצת וואטסאפ (@g.us)' : 'צ׳אט פרטי'}
                </p>
              </div>
            </div>
            <MessageSquare className="w-4 h-4 text-slate-400 shrink-0" />
          </div>

          {/* Messages Viewport */}
          <div className="flex-1 min-h-[380px] max-h-[500px] overflow-y-auto p-4 space-y-3 bg-[#F1F5F9] studio-scroll">
            {messages.map((m) => {
              if (m.sender === 'system') {
                return (
                  <div key={m.id} className="flex justify-center">
                    <div className="max-w-md px-3.5 py-2 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0 text-red-600" />
                      <span>{m.text}</span>
                    </div>
                  </div>
                );
              }

              const isUser = m.sender === 'user';
              return (
                <div key={m.id} className={`flex ${isUser ? 'justify-start' : 'justify-end'}`}>
                  <div
                    className={`max-w-[85%] rounded-xl px-4 py-2.5 text-sm leading-relaxed border ${
                      isUser
                        ? 'bg-[#DCF8C6] border-[#C6E8AE] text-slate-900'
                        : 'bg-white border-slate-200 text-slate-900'
                    }`}
                  >
                    {m.productCard && (
                      <div className="mb-3 rounded-lg overflow-hidden border border-slate-200 bg-slate-50">
                        {m.productCard.imageUrl ? (
                          <img
                            src={m.productCard.imageUrl}
                            alt={m.productCard.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-36 object-cover"
                          />
                        ) : (
                          <div className="w-full h-28 bg-slate-100 flex items-center justify-center gap-2 text-xs text-slate-500">
                            <Package className="w-4 h-4" />
                            <span>כרטיס מוצר · מק״ט {m.productCard.sku}</span>
                          </div>
                        )}
                        <div className="p-2.5 flex items-center justify-between gap-2 text-xs bg-white border-t border-slate-200">
                          <span className="font-semibold text-slate-800 truncate">{m.productCard.name}</span>
                          {m.productCard.youtubeUrl && (
                            <a
                              href={m.productCard.youtubeUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-red-600 hover:text-red-700 font-medium shrink-0"
                            >
                              <Youtube className="w-3.5 h-3.5" />
                              <span>סרטון יוטיוב</span>
                            </a>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Branch photo preview when meeting flow */}
                    {!isUser && m.text.includes('התלמיד 6') && (
                      <div className="mb-2.5 rounded-lg overflow-hidden border border-slate-200">
                        <img
                          src={BRANCH_CARD_IMAGE}
                          alt="סניף ח. סבן התלמיד 6 הוד השרון"
                          referrerPolicy="no-referrer"
                          className="w-full h-32 object-cover"
                        />
                      </div>
                    )}

                    <div className="text-[13.5px] leading-relaxed">{formatWhatsAppText(m.text)}</div>
                    <div className="mt-1 text-[11px] text-slate-500 text-left tabular-nums">
                      {m.timestamp}
                    </div>
                  </div>
                </div>
              );
            })}
            {isSending && (
              <div className="flex justify-end">
                <div className="px-4 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-500">
                  נועה מקלידה ומאמתת מול הכלים...
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Quick Scenario Prompts */}
          <div className="px-4 py-2.5 bg-white border-t border-slate-200 flex flex-wrap gap-1.5">
            {activePersona.quickPrompts.map((promptText, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => sendMessage(promptText)}
                disabled={isSending}
                className="px-2.5 py-1 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 transition-colors cursor-pointer"
              >
                {promptText}
              </button>
            ))}
          </div>

          {/* Message Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="p-3 bg-white border-t border-slate-200 flex items-center gap-2.5"
          >
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={`כתוב הודעה בתור ${activePersona.name}...`}
              className="flex-1 px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500"
            />
            <button
              type="submit"
              disabled={!inputText.trim() || isSending}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>שלח</span>
            </button>
          </form>
        </section>

        {/* Behind-the-Scenes Telemetry Inspector (5 cols) */}
        <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">מאחורי הקלעים (Trace בזמן אמת)</h3>
            {latestTrace && (
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {latestTrace.latencyMs}ms · {latestTrace.modelUsed}
              </span>
            )}
          </div>

          {/* Identified Profile */}
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-slate-700">פרופיל מזוהה ומצב שיחה</div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">זהות / Tier:</span>
                <span className="font-mono font-semibold text-slate-900" dir="ltr">
                  {latestTrace?.detectedTier || activePersona.tier}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">שלב פעיל:</span>
                <span className="font-mono text-slate-800" dir="ltr">
                  {latestTrace?.activeStage || 'ROOT'}
                </span>
              </div>
              {activePersona.comaxNumber && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">מספר קומקס:</span>
                  <span className="font-mono text-slate-800 tabular-nums">#{activePersona.comaxNumber}</span>
                </div>
              )}
              {latestTrace?.recommendedTruck && latestTrace.recommendedTruck !== 'none' && (
                <div className="flex items-center justify-between pt-1 border-t border-slate-200 mt-1">
                  <span className="text-slate-500 inline-flex items-center gap-1">
                    <Truck className="w-3.5 h-3.5 text-blue-600" />
                    <span>המלצת שיבוץ:</span>
                  </span>
                  <span className="font-medium text-blue-700">
                    {latestTrace.recommendedTruck === 'hachmat'
                      ? 'חכמת · מרצדס מנוף (615-41-002)'
                      : 'עלי · איסוזו פלטה (651-51-701)'}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Guardrails Check */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-700">אכיפת חוקי ברזל (Guardrails)</div>
            <div className="space-y-1.5">
              {(latestTrace?.guardrailsChecked || [
                { rule: 'חסימת הראל (050-5227724)', passed: true, detail: 'מוכן לאימות' },
                { rule: 'שקט בקבוצות (@g.us)', passed: true, detail: 'מוכן לאימות' },
              ]).map((g, i) => (
                <div
                  key={i}
                  className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg flex items-start gap-2 text-xs"
                >
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-medium text-slate-900">{g.rule}</div>
                    <div className="text-slate-500">{g.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Executed Tools */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-700">
              כלים שהופעלו בהודעה האחרונה ({latestTrace?.toolsTriggered.length || 0})
            </div>
            {latestTrace && latestTrace.toolsTriggered.length > 0 ? (
              <div className="space-y-2">
                {latestTrace.toolsTriggered.map((tool, idx) => (
                  <div
                    key={idx}
                    className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-blue-700" dir="ltr">
                        {tool.name}()
                      </span>
                      <span className="font-mono text-slate-500 tabular-nums">{tool.latencyMs}ms</span>
                    </div>
                    <div className="text-slate-700">{tool.resultSummary}</div>
                    <pre
                      dir="ltr"
                      className="text-[11px] font-mono text-slate-600 bg-white border border-slate-200 rounded p-2 overflow-x-auto"
                    >
                      {JSON.stringify(tool.args)}
                    </pre>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-4 text-center text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg">
                שלח הודעה בסימולטור כדי לראות אילו כלים מופעלים בזמן אמת.
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
