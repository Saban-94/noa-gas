---
name: noa-gas-canvas-architect-v2
description: Complete architectural skill, integration specification, and developer continuation roadmap for Noa Gas — Canvas Architect v2 (ח. סבן חומרי בניין 1994 בע״מ). Covers the 4-layer modular UI, Firebase Realtime Database & SSE sync layer, WhatsApp Live Canvas simulator, Cloud Editor with Hot Reload & Version Rollback, RBAC security guardrails, and deterministic Auto-Repair for noa_server_2.mjs.
---

# Noa Gas — Canvas Architect v2 (`SKILL.md`)

**מערכת:** מרכז שליטה חי, עריכת ענן וסימולטור WhatsApp בזמן אמת עבור **"נועה AI"** — ח. סבן חומרי בניין (1994) בע״מ (הוד השרון)  
**מנהל מערכת ראשי (Owner):** ראמי מסארווה (`972508860896` / `972508861080`)  
**מחסן וצי:** סניף 4 החרש 10, הוד השרון | חכמת מרצדס מנוף (`615-41-002`, דגם מ 572) | עלי איסוזו פלטה (`651-51-701`)  

---

## 1. סקירה ארכיטקטונית ומפת המאגר (Repository Map)

היישום בנוי בארכיטקטורת Full-Stack TypeScript (React 19 + Vite 8 + Tailwind CSS v4 + Express 4 + `@google/genai`), בפורמט RTL עברי (Light Mode), ומאפשר פיתוח, בקרה והפעלה של שרת ה-WhatsApp הלוגיסטי (`noa_server_2.mjs`) מבלי לסכן שגיאות תחביר (`SyntaxError`) או התנגשויות בעבודה מקבילית.

```text
/
├── server.ts                              # שרת Express (Port 3000): SSE, Firebase RTDB Bridge, RBAC, Hot Reload, Gemini, esbuild, GAS
├── index.html                             # כניסת RTL (dir="rtl", lang="he") ופונטים (Heebo / JetBrains Mono)
├── metadata.json                          # הגדרות אפליקציה ויכולת Server-Side Gemini API
├── public/
│   ├── skills/noa-gas-architect/SKILL.md  # קובץ סקיל מלא זה (להורדה ולסוכני פיתוח)
│   └── assets/aistudio/
│       ├── noa_server_2_988b76d9.mjs      # קובץ השרת המקורי לבדיקה ושחזור Auto-Repair
│       ├── gas_connector_426e6d2e.mjs     # מחבר GAS מאוחד (GET לקריאה + POST לכתיבה)
│       └── prompt_v71_64f81415.md         # חוקת ההפעלה ופרומפט v7.1
└── src/
    ├── App.tsx                            # מעטפת ראשית, ניווט 4 מסכים, בורר RBAC וחיבור מצב גלובלי
    ├── types/studio.ts                    # חוזי TypeScript מלאים לשיחות, הודעות, גרסאות, כלים ותחביר
    ├── data/initialServerData.ts          # ברירות מחדל, 10 כלי מוח, חוקי התנהגות, פרופילי RBAC וקטלוג
    ├── services/
    │   └── firebaseRealtimeLayer.ts       # שכבת Real-time (SSE + RTDB fallback + Web Audio + ייצוא היסטוריה)
    ├── utils/
    │   ├── autoRepairEngine.ts            # מנוע תיקון תחביר דטרמיניסטי וסריקה לקסיקלית (LIFO + Boot)
    │   ├── syntaxValidator.ts             # אימות מבנה ESM וזיהוי הגנות ליבה
    │   ├── serverCodeBuilder.ts           # מחולל קוד שרת מלא (noa_server_2.mjs) ללא קיצורים + Hot Reload
    │   └── fileAnalyzer.ts                # מנתח קבצים (.mjs / .env / .md) וחילוץ כלים ומפתחות
    └── components/
        ├── WhatsAppLiveCanvas.tsx         # ממשק WhatsApp Web/App מלא, השתלטות, כתיבה מקבילית ו-Brain Trace
        ├── CloudEditorAndToolsStudio.tsx  # עורך ענן, כללי התנהגות, פרומפט, גרסאות Rollback וקוד שרת
        ├── AdminCommandDashboard.tsx      # לוח בקרה, התראות, GAS/Hub/Worker/Firebase, Gemini Keys ו-RBAC
        ├── ServerCodeCanvas.tsx           # עורך קוד לפי מודולים, מחולל כלים דינמי ודוח Auto-Repair
        └── FilesEnvLoader.tsx             # טעינת קבצים, הסתרת סודות וניקוי כפילויות .env
```

---

## 2. ארבע השכבות המודולריות (Core Architecture)

### א. `FirebaseRealtimeLayer` (`/src/services/firebaseRealtimeLayer.ts` + `/server.ts`)
שכבת סנכרון דו-כיוונית המנהלת את מצב המערכת בזמן אמת מול Firebase RTDB (`FIREBASE_RTDB_URL`) עם מנגנון Stream (`GET /api/realtime/stream` ב-SSE), שמירת שרת מקומית (`.data/noa-cloud-state.json`) ומטמון דפדפן (`localStorage`) כגיבוי אוטומטי במקרה ש-RTDB מאובטח ב-HTTP 401.

**סכמת הנתונים:**
- **`chats/{chatId}`**:
  - `chatId`, `phone`, `name`, `tier`, `comaxNumber`, `activeSite`
  - `chatType`: `'private' | 'dispatch_group'`
  - `unreadCount`: מונה הודעות שלא נקראו
  - `workMode`: `'auto' | 'takeover' | 'readonly' | 'parallel'`
  - `parallelRule`: `'silent_when_rami_writes' | 'assist_on_request' | 'fill_tools_only'`
- **`messages/{chatId}/{messageId}`**:
  - `text`, `productCard`, `trace` (רשימת כלים, סיווג, משאית מומלצת וזמן תגובה)
  - `meta`: `{ sender, role: 'customer' | 'noa' | 'rami' | 'system', timestamp, ts, readStatus: 'sent' | 'delivered' | 'read', acked, source, chatType, seenByNoa, blocked, blockReason }`
- **`cloudConfig/current` ו-`cloudConfig/versions/{versionId}`**:
  - שמירת `tools`, `behaviorRules`, `systemPrompt`, `hotReloadEnabled`, `defaultParallelRule`, מזהה גרסה (`versionNumber`), מחבר (`authorName`, `authorPhone`) ותקציר שינויים (`diffSummary`).

### ב. `WhatsAppLiveCanvas` (`/src/components/WhatsAppLiveCanvas.tsx`)
ממשק צ'אט וסימולטור חי המציג כל הודעה (מראמי, מנועה AI, מלקוח או מבקר ההגנה) בתצוגת **WhatsApp Canvas** תקנית:
1. **בועות שיחה אותנטיות (RTL Light Mode):**
   - רקע צ'אט `#EFEAE2`, בועות יוצאות מימין (`#D9FDD3` לראמי, `#E7F3FF` לנועה AI) עם זנב פינה ימנית, ובועות נכנסות משמאל (`#FFFFFF`) עם זנב פינה שמאלית.
   - פענוח עיצוב וואטסאפ (`*טקסט מודגש*` -> `<strong>`), שעה (`HH:MM`), שם שולח + טלפון, וסטטוס מסירה (`שלח ✓`, `נמסר ✓✓`, `נקרא ✓✓` בצבע כחול).
2. **תגיות הקשר ומקור על הבועה:**
   - `נועה AI` | `ראמי ידני` | `קבוצת סידור (האזנה שקטה)` | `השתלטות` | `צפייה בלבד` | `חסימת מענה (הראל)`.
3. **כרטיסון `Brain Trace` מתקפל משולב בועה:**
   - מוצג ישירות מתחת לבועות נועה/בקר, ומפרט איזה כלים מ-`noa_central_brain` / `runNoaUnifiedBrain` הופעלו, הטיעונים שנשלחו, זמן ריצה (`ms`), חוקי הברזל שנאכפו, והמלצת המשאית (`615-41-002` מול `651-51-701`).
4. **מצבי פעולה פר-שיחה וכתיבה מקבילית:**
   - **נועה אוטומטית (`auto`)**: נועה משיבה אוטומטית דרך `runNoaUnifiedBrain`.
   - **השתלטות ראמי (`takeover`)**: ראמי שולט בשיחה, ונועה מושתקת הרמטית עד לשחרור.
   - **כתיבה מקבילית (`parallel`)**: הודעות ראמי מסומנות ב-`seenByNoa`, ונועה פועלת לפי כלל ההתערבות (`לא מתערבת כשראמי כותב` / `מתערבת רק לבקשה / מק״ט` / `ממלאת כלים בלבד`).
   - **צפייה בלבד (`readonly`)**: ניטור פסיבי ללא התערבות בוט.
5. **התראות בזמן אמת וייצוא:**
   - פיד התראה ויזואלית בקפיצה, צליל התראה אופציונלי מבוסס Web Audio API עם כפתור השתקה, עדכון `badge` של הודעות שלא נקראו, חיפוש וסינון (`הכל`, `לא נקרא`, `השתלטות`, `קבוצת סידור`, `פרטי`), וייצוא שיחה מלא ל-`TXT` או `JSON`.

### ג. `CloudEditorAndToolsStudio` (`/src/components/CloudEditorAndToolsStudio.tsx`)
סביבת עבודה לעריכת מוח המערכת ללא צורך בעריכת קוד ידנית מסוכנת:
- עריכת **כללי התנהגות (`behaviorRules`)** כולל נעילת כללי ברזל (`חסימת הראל` ו`שקט בקבוצות @g.us`).
- עריכת **פרומפט ראשי (`prompt_v71.md`)** וכלי **`BRAIN_TOOLS`**.
- **שמירה בענן ו-Hot Reload (`POST /api/cloud-config`)**: יצירת תמונת גרסה חדשה, סנכרון מיידי לסימולטור, והפצת שינויים לשרת המקומי דרך `GET /api/hot-reload`.
- **היסטוריית גרסאות ושחזור בלחיצה (`POST /api/cloud-config/rollback`)**.
- **מחולל ומנקה תחביר (`ServerCodeCanvas` + `autoRepairEngine.ts`)**: מפיק את הקובץ המלא `noa_server_2.mjs` ללא קיצורים, סוגר אוטומטית מחרוזות/סוגריים שנקטעו בסדר LIFO, משלים `app.listen` ואתחול `whatsapp-web.js` במידת הצורך, ומאמת ב-`esbuild`.

### ד. `AdminCommandDashboard` (`/src/components/AdminCommandDashboard.tsx`)
לוח הפיקוד של ראמי הכולל:
- **בקרת גישה (RBAC)**: הבחנה מוחלטת בין **ראמי מסארווה (`972508860896`)** בעל הרשאה מלאה, **הראל אידלסון (`972505227724`)** במצב צפייה בלבד בלוח (וחסום ממענה בוט בוואטסאפ), וחסימת HTTP 403 לכל משתמש לא מורשה.
- **מטריצת חיבורים חיה (`POST /api/full-connect`)**: GAS ראשי (`doGet`/`doPost` v11), GAS Hub, Cloudflare Worker Proxy, ו-Firebase RTDB.
- **צריכת מפתחות Gemini API**: זיהוי מפתחות כפולים, מיסוך סודות בצד שרת, ומדידת זמני תגובה.
- **אינדקס רמת ידע לפי כלי**, **צי משאיות איתוראן (`getIturanPto`)**, וחיפוש חי בטאב **`מילון_לוגסטי` (`getCatalog`)**.

---

## 3. עקרונות כלים וחוקי ברזל (`noa_central_brain`)

| כלי מערכת | שיטת חיבור | תפקיד |
| :--- | :--- | :--- |
| `find_customer` | GAS `GET searchCustomers` | זיהוי קבלן/לקוח/חבר לפי מספר מאומת |
| `get_orders` | GAS `GET getOrders` | שליפת הזמנות פתוחות ואספקות |
| `lookup_logistics_product` | GAS `GET getCatalog` | שליפה מ`מילון_לוגסטי` כולל משקל, תמונה, יוטיוב וסלנג |
| `inject_order_to_sheet` | GAS `POST injectOrder` | רישום הזמנה מאושרת פעם אחת + שידור כרטיס לקבוצת הסידור |
| `handoff_to_human` | פנימי (`notifyRami`) | העברת בקשות מחיר, הנחות, תעודות משלוח ופניות פרטיות |
| `get_ituran_pto` | GAS `GET getIturanPto` | סטטוס PTO ועצירות של חכמת (`615-41-002`) ועלי (`651-51-701`) |
| `get_sites` | GAS `GET getSites` | אתרי בנייה פעילים לקבלן |
| `create_task` / `list_tasks` / `complete_task` | `tasks.json` | מנוע המשימות והתזכורות של ראמי |

**כללי ברזל דטרמיניסטיים (אינם ניתנים לביטול):**
1. **חסימה הרמטית להראל (`050-5227724`):** אפס הודעות יוצאות. כל פנייה נרשמת ומתועדת בשקט לראמי בלבד.
2. **שקט מוחלט בקבוצות (`@g.us`):** כולל קבוצת הסידור (`120363428842730390@g.us`) — האזנה ותיעוד בלבד.
3. **פקדון 1:1:** בלות (`60002`) ומשטחים (`60060`) נרשמים ביחס 1:1.
4. **בטיחות משקל:** מעל 4,460 ק״ג או פריקת מנוף -> חכמת (`615-41-002`); פריקה ידנית קלה -> עלי (`651-51-701`).

---

## 4. ממשק API של השרת המקומי (`/server.ts`)

- `GET /api/connection-snapshot` — קריאת משתני תצורה ממוסכים (ללא חשיפת מפתחות סודיים לדפדפן).
- `POST /api/full-connect` — בדיקת זמינות מקבילית ל-GAS, Hub, Worker, Firebase ומפתחות Gemini.
- `GET /api/realtime/stream` & `GET /api/realtime/state` — הזרמת אירועים חיה (SSE) ומצב שיחות/גרסאות.
- `POST /api/chats/:chatId/messages` & `PATCH /api/chats/:chatId` — שליחת הודעה ידנית/מדומה, עדכון מצבי `takeover`/`parallel`/`readonly` וסימון קריאה.
- `POST /api/cloud-config` & `POST /api/cloud-config/rollback` — שמירת גרסאות ענן, הפצת Hot Reload ושחזור גרסאות (RBAC מוגבל לראמי).
- `GET /api/hot-reload` — נקודת משיכה עבור `noa_server_2.mjs` המקומי לעדכון פרומפט ומצבי השתלטות ללא אתחול Node.
- `POST /api/simulate-chat` — סימולציית `runNoaUnifiedBrain` מול Gemini API + נתוני GAS חיים + אכיפת חוקי ברזל ומצבי שיחה.
- `POST /api/validate-syntax` — אימות תחביר ESM מלא באמצעות `esbuild.transform`.
- `GET /api/skill-download` — הורדת קובץ הסקיל (`SKILL.md`) ישירות.

---

## 5. צעדים עתידיים להמשך פיתוח הממשק (Roadmap)

### שלב P0 — חיבור ייצור מלא לוואטסאפ ול-Firebase מאובטח
1. **גשר WebSocket / Webhook דו-כיווני מ-`noa_server_2.mjs`:** חיבור אירועי `message_create` ו-`message_ack` של `whatsapp-web.js` ישירות ל-`POST /api/chats/:chatId/messages` בזמן אמת, ושליחת הודעות מראמי (`ראמי ידני`) דרך `POST /api/send` של השרת המקומי.
2. **אימות Firebase Admin / Service Account ב-`server.ts`:** החלפת קריאות REST אנונימיות ל-`FIREBASE_RTDB_URL` באימות Service Account (`firebase-admin`) כך שכתיבה וקריאה יעברו 100% גם תחת חוקי אבטחה סגורים (במקום HTTP 401 fallback).
3. **ניהול `.env` מאובטח:** להזין מפתחות סודיים (`GEMINI_API_KEY`, `WA_TOKEN`, `HUB_TOKEN`, `APPS_SCRIPT_TOKEN`) אך ורק בסביבת השרת / Secrets Manager ולא בקבצים סטטיים תחת `public/`.

### שלב P1 — הרחבת מנוע הסידור, המדיה והחישובים הלוגיסטיים
4. **מחשבון משקל וצי אינטראקטיבי ב-WhatsApp Canvas:** חישוב מצטבר חי מתוך בועות ההזמנה של סך הטונאז׳ (`משקל בטון * כמות`) והתרעה ויזואלית אם הזמנה חוצה את מגבלת עלי (`4,460 ק״ג`) ומצריכה העברה לחכמת (`10,865 ק״ג`).
5. **שליחת תמונות וסרטונים בלחיצה מ-`מילון_לוגסטי`:** כפתור "צרף כרטיס מוצר" ישירות בשורת הכתיבה של ראמי כדי לשלוח ללקוח מפרט + תמונה + סרטון יוטיוב בקליק.
6. **אשף הקמת תבניות הודעה והוראות נהגים לקבוצת הסידור:** כפתורים מהירים בקבוצת `120363428842730390@g.us` ליצירת כרטיס נסיעה מובנה עם קישור Waze לאתר הבנייה.

### שלב P2 — איכות, טלמטריה ובדיקות אוטומטיות
7. **טעינת היסטוריה מהירה מ-Firebase / GAS לפי Pagination:** תמיכה בשיחות ארוכות (מעל 500 הודעות) עם טעינה מדורגת ואינדקס חיפוש שרת.
8. **חבילת בדיקות אוטומטיות (Vitest + Playwright):** בדיקות רגרסיה ל-`autoRepairEngine.ts`, אימות שכל כלי מותאם שנוצר מתקמפל ב-`esbuild`, ובדיקות E2E ל-RBAC (`ראמי` מול `הראל` מול `לא מורשה`), `takeover` ו-`HAREL_HARD_BLOCK`.

### שלב P3 — מפת משאיות חיה ומולטי-סניף
9. **לוח מפה וטלמטריית איתוראן בזמן אמת:** שכבת מפה המציגה את מיקומי חכמת ועלי בזמן אמת מול אתרי הפריקה של הקבלנים (`getSites`) וסטטוס PTO מנוף פעיל.
10. **השוואת Diff חזותית בגרסאות ענן:** תצוגת שינויים שורה-מול-שורה (Side-by-Side Diff) לפני ביצוע `Rollback` ב-`CloudEditorAndToolsStudio`.
