import {
  CatalogProduct,
  GasActionStatus,
  IturanTruck,
  ParsedEnvConfig,
  ServerToolDef,
  SimulatorPersona,
} from '../types/studio';

export const DEFAULT_ENV_CONFIG: ParsedEnvConfig = {
  bridgePort: '3001',
  gasExecUrl:
    'https://script.google.com/macros/s/AKfycbw0rQImt5f_SgrA2Ilqtx1Vk55ckMpn3i0ARnNG3jh2cjQkhe8RXpJ7JjDn1gLzDy4-zA/exec',
  gasToken: '',
  hubUrl:
    'https://script.google.com/macros/s/AKfycbw20N2OlhQjjNoXQNdInXVuZKi1hrruR-apnQaJtb8NByNGymABTtyWj3zcr1Qin0kqRg/exec',
  hubToken: '',
  workerProxyUrl: 'https://noa-mud-e734.hsaban2025.workers.dev/',
  workerToken: '',
  dispatchGroupId: '120363428842730390@g.us',
  unifiedSpreadsheetId: '1LCgSoAFAQJKgdjlh1S1EwQiRU9Ho9MOUVHpoBfV2Z2Q',
  deliveryAuditSpreadsheetId: '1FsLseQrKbIj_AvlE6-dW4J12Gr88P3uaoFVBjEcUjsw',
  firebaseRtdbUrl: 'https://saban-ai-drive-default-rtdb.europe-west1.firebasedatabase.app',
  makeWebhookUrl: 'https://hook.eu1.make.com/j1kfxfn5y4goe1lud3dk1phkw4bkjvyr',
  ownerPhone: '972508861080',
  ramiPhones: '972508860896,0508860896,972508801080,0508801080,140901368230048,46772210659365',
  harelPhones: '972505227724,0505227724',
  momPhones: '972523402355,0523402355',
  chameleonPhones: '972508861080',
  agentHours: '17:30-07:00',
  agentFullDays: '6',
  brainProvider: 'gemini',
  geminiKeys: [],
  ituranLastStopsJson: JSON.stringify([
    { plate: '615-41-002', driver: 'חכמת', lastStop: 'הוד השרון — החרש 10', pto: 'IDLE', at: '07:45' },
    { plate: '651-51-701', driver: 'עלי', lastStop: 'רעננה — הזית 14', pto: 'NONE', at: '08:10' },
  ]),
  draftMode: true,
};

export const DEFAULT_PROMPT_V71 = `NOA AI — SYSTEM PROMPT & OPERATING MANUAL (v7.1)
ארגון: ח. סבן חומרי בניין (1994) בע״מ | מנהל: ראמי מסארווה
תפקיד המערכת: סדרנית לוגיסטיקה חכמה, נציגת שירות לקוחות ועוזרת אישית לראמי.

1. זהות, אופי וסגנון דיבור (אנושי, חד וחם)
- עברית טבעית, חמה, בגובה העיניים, קצרה ומדויקת — כמו בן אדם אמיתי בוואטסאפ.
- כלל השאלה האחת: בכל הודעה שואלים שאלה אחת בלבד — הכי חשובה לקידום השיחה.
- שפה: מתאימה את עצמך לשפת הפונה (עברית או ערבית מדוברת ברורה).

2. כללי ברזל והגנות (ללא פשרות)
- חסימה הרמטית להראל אידלסון (972505227724): אפס הודעות יוצאות.
- חסימת קבוצות (@g.us): נועה פועלת בשיחות פרטיות בלבד. לעולם לא עונה בקבוצות וואטסאפ.
- אין טיפול בתעודות משלוח בוואטסאפ: אם לקוח שואל על תעודת משלוח/חשבונית — מעבירים לראמי (handoff_to_human).
- אפס המצאות וניחושים: לעולם לא ממציאים מק"ט, מחיר, מלאי או תאריך אספקה.

3. הפרדת עולמות וזיכרון אישי (Contact Memory Engine)
- מרחב עסקי (business_context): לקוחות, קבלנים, הזמנות, אתרי פריקה, מנוף/פלטה.
- מרחב פרטי (personal_context): משפחה וחברים (PERSONAL_FRIENDS) — אפס זליגה בין עולמות.

4. תפריט פתיחה ומסלולי עבודה
1) הזמנת חומרים חדשה
2) עזרה בהתאמת מוצרים
3) פגישה או פנייה פרטית לראמי (סניף התלמיד 6, הוד השרון)

5. חוקי לוגיסטיקה ופקדונות 1:1
- בלה (60002) — פקדון בלה לכל בלה מוזמנת.
- משטח סבן (60060) / משטח בלוקים (60006) — פקדון משטח 1:1.
- פריקת מנוף / מעל 5 טון -> חכמת (מרצדס מנוף 615-41-002, דגם מ 572).
- פריקת פלטה / ציוד קל עד 4.46 טון ללא מנוף -> עלי (איסוזו פלטה 651-51-701).`;

export const INITIAL_TOOLS: ServerToolDef[] = [
  {
    id: 'tool-find-customer',
    name: 'find_customer',
    description: 'מזהה את הלקוח לפי המספר המאומת של השולח מול טאב לקוחות ב-GAS.',
    circle: 'customer',
    gasAction: 'searchCustomers',
    gasMethod: 'GET',
    isCore: true,
    params: [],
  },
  {
    id: 'tool-get-orders',
    name: 'get_orders',
    description: 'מחזיר הזמנות פעילות והיסטוריית אספקות של הלקוח המזוהה בלבד.',
    circle: 'customer',
    gasAction: 'getOrders',
    gasMethod: 'GET',
    isCore: true,
    params: [],
  },
  {
    id: 'tool-lookup-logistics',
    name: 'lookup_logistics_product',
    description: 'מחפש מוצר בטאב מילון_לוגסטי (getCatalog) ומחזיר תמונה, סרטון יוטיוב, משקל וכללי פריקה.',
    circle: 'both',
    gasAction: 'getCatalog',
    gasMethod: 'GET',
    isCore: true,
    params: [
      {
        name: 'query',
        type: 'string',
        description: 'מק"ט או שם מוצר / סלנג לחיפוש במילון_לוגסטי',
        required: true,
      },
    ],
  },
  {
    id: 'tool-inject-order',
    name: 'inject_order_to_sheet',
    description: 'רושם הזמנה בגיליון המערכת המאוחדת פעם אחת בלבד, רק אחרי אישור מפורש של הלקוח לסיכום.',
    circle: 'customer',
    gasAction: 'injectOrder',
    gasMethod: 'POST',
    isCore: true,
    params: [
      { name: 'customerName', type: 'string', description: 'שם הלקוח או החברה', required: true },
      { name: 'address', type: 'string', description: 'כתובת מדויקת של אתר הפריקה', required: true },
      { name: 'itemsText', type: 'string', description: 'פירוט חומרים, כמויות ופקדונות 1:1', required: true },
      {
        name: 'unloadingType',
        type: 'string',
        description: 'אופן הפריקה באתר',
        required: true,
        enumValues: ['מנוף', 'ידני'],
      },
      { name: 'requestedTime', type: 'string', description: 'מועד אספקה מבוקש', required: true },
    ],
  },
  {
    id: 'tool-handoff',
    name: 'handoff_to_human',
    description: 'מעביר את הפנייה לראמי בנושאי מחיר, הנחות, תשלומים, תעודות משלוח או בקשת נציג.',
    circle: 'customer',
    gasAction: 'notifyRami',
    gasMethod: 'internal',
    isCore: true,
    params: [
      { name: 'reason', type: 'string', description: 'סיבת ההעברה לראמי', required: true },
      { name: 'summary', type: 'string', description: 'תמצית השיחה ב-2 משפטים', required: true },
      { name: 'privateForRami', type: 'boolean', description: 'האם מדובר בפנייה פרטית', required: false },
    ],
  },
  {
    id: 'tool-get-ituran-pto',
    name: 'get_ituran_pto',
    description: 'מושך סטטוס חי מאיתוראן (אירועי PTO מנוף ועצירות אחרונות של חכמת ועלי) דרך GAS.',
    circle: 'both',
    gasAction: 'getIturanPto',
    gasMethod: 'GET',
    isCore: false,
    params: [
      { name: 'plate', type: 'string', description: 'מספר רישוי (615-41-002 או 651-51-701)', required: false },
    ],
  },
  {
    id: 'tool-get-sites',
    name: 'get_sites',
    description: 'שולף רשימת אתרי בנייה פעילים ומאומתים ללקוח מהמערכת המאוחדת.',
    circle: 'both',
    gasAction: 'getSites',
    gasMethod: 'GET',
    isCore: false,
    params: [
      { name: 'customerNo', type: 'string', description: 'מספר לקוח בקומקס', required: false },
    ],
  },
  {
    id: 'tool-create-task',
    name: 'create_task',
    description: 'יוצר משימת עבודה או משימה פרטית עבור ראמי עם מיקום ותזכורת.',
    circle: 'owner',
    gasAction: 'tasks.json',
    gasMethod: 'internal',
    isCore: true,
    params: [
      { name: 'kind', type: 'string', description: 'סוג המשימה', required: true, enumValues: ['work', 'private'] },
      { name: 'title', type: 'string', description: 'כותרת המשימה', required: true },
      { name: 'dueDate', type: 'string', description: 'תאריך יעד YYYY-MM-DD', required: false },
      { name: 'dueTime', type: 'string', description: 'שעת יעד HH:MM', required: false },
    ],
  },
  {
    id: 'tool-list-tasks',
    name: 'list_tasks',
    description: 'מציג את רשימת המשימות הפעילות של ראמי.',
    circle: 'owner',
    gasAction: 'tasks.json',
    gasMethod: 'internal',
    isCore: true,
    params: [
      { name: 'kind', type: 'string', description: 'סינון סוג משימה', required: false, enumValues: ['work', 'private', 'all'] },
    ],
  },
  {
    id: 'tool-complete-task',
    name: 'complete_task',
    description: 'מסמן משימה כבוצעה או סגורה להיום.',
    circle: 'owner',
    gasAction: 'tasks.json',
    gasMethod: 'internal',
    isCore: true,
    params: [
      { name: 'id', type: 'string', description: 'מזהה המשימה', required: true },
    ],
  },
];

export const BRANCH_CARD_IMAGE = '/src/assets/images/saban_branch_yard_1796784289498.jpg';

export const INITIAL_CATALOG: CatalogProduct[] = [
  {
    sku: '111260',
    name: 'סיקה טופ סיל 107 (סט 25 ק"ג — A+B)',
    category: 'איטום וכימיקלים לבנייה',
    unit: 'סט',
    pkg: 'דלי + שק (25 ק"ג)',
    weightTon: 0.025,
    rules: 'אחסון מוצל ויבש; מעל 40 סטים על משטח סבן 60060 (פקדון 1:1)',
    keywords: ['סיקה 107', 'סיל 107', 'איטום דו רכיבי', 'סיקה לאמבטיה', 'איטום מרתף'],
    imageUrl: '/src/assets/images/product_sika_107_1796784288724.jpg',
    youtubeUrl: 'https://www.youtube.com/watch?v=8p_3zQ7m9kA',
  },
  {
    sku: '10002',
    name: 'מלט פורטלנד אפור נשר 25 ק"ג',
    category: 'אבקות ומלט',
    unit: 'שק',
    pkg: 'שק 25 ק"ג / משטח 64 שקים',
    weightTon: 0.025,
    rules: 'משטח שלם (1.6 טון) מחייב חיוב פקדון משטח 60060; פריקת מנוף אם אין מלגזה',
    keywords: ['מלט אפור', 'נשר', 'שק מלט', 'פורטלנד', 'צמנט'],
    imageUrl: '/src/assets/images/product_nesher_cement_1796784289252.jpg',
    youtubeUrl: '',
  },
  {
    sku: '19108',
    name: 'לוח גבס ירוק עמיד מים 12.5 מ"מ (120x260)',
    category: 'גבס ומחיצות',
    unit: 'לוח',
    pkg: 'יחידה / משטח 50 לוחות',
    weightTon: 0.032,
    rules: 'אורך 260 ס"מ — הובלה בשכיבה על פלטה או מנוף; זהירות שבר בקצוות',
    keywords: ['גבס ירוק', 'פלטת גבס', 'גבס נגד מים', 'גבס למקלחת'],
    imageUrl: '',
    youtubeUrl: 'https://www.youtube.com/watch?v=9xL2mR4t1vE',
  },
  {
    sku: '24101',
    name: 'טיט מוכן לריצוף ובנייה בבלה (850 ק"ג)',
    category: 'חומרי מחצבה ובלות',
    unit: 'בלה',
    pkg: 'שק בלה 850 ק"ג',
    weightTon: 0.85,
    rules: 'חובה להוסיף פקדון בלה מק"ט 60002 (1:1); פריקת מנוף חכמת מעל 2 בלות',
    keywords: ['בלה טיט', 'טיט מוכן', 'שק ענק טיט', 'חול מיוצב'],
    imageUrl: '',
    youtubeUrl: 'https://www.youtube.com/watch?v=5kT8nW2p6yQ',
  },
  {
    sku: '50002',
    name: 'סומסום שטוף בבלה (900 ק"ג)',
    category: 'חומרי מחצבה ובלות',
    unit: 'בלה',
    pkg: 'שק בלה 900 ק"ג',
    weightTon: 0.9,
    rules: 'חובה פקדון בלה 60002 (1:1); הובלה במרצדס מנוף חכמת 615-41-002',
    keywords: ['בלה סומסום', 'חצץ דק', 'שומשום', 'סומסום לריצוף'],
    imageUrl: '',
    youtubeUrl: '',
  },
  {
    sku: '60002',
    name: 'פקדון בלה גדולה (החזרה / זיכוי 1:1)',
    category: 'פקדונות ואריזות',
    unit: "יח'",
    pkg: 'יחידה',
    weightTon: 0.002,
    rules: 'נרשם אוטומטית ביחס 1:1 על כל בלת חול/טיט/סומסום/חמרה',
    keywords: ['פקדון בלה', 'שק בלה ריק', 'זיכוי בלה'],
    imageUrl: '',
    youtubeUrl: '',
  },
  {
    sku: '60060',
    name: 'פקדון משטח עץ סבן (החזרה / זיכוי 1:1)',
    category: 'פקדונות ואריזות',
    unit: "יח'",
    pkg: 'משטח תקני',
    weightTon: 0.022,
    rules: 'חובה לכל משטח מלט / בלוקים / כימיקלים',
    keywords: ['פקדון משטח', 'משטח סבן', 'רפסודה'],
    imageUrl: '',
    youtubeUrl: '',
  },
];

export const INITIAL_TRUCKS: IturanTruck[] = [
  {
    id: 'hachmat',
    driver: 'חכמת',
    vehicleName: 'מרצדס מנוף',
    plate: '615-41-002',
    gvwKg: 26000,
    payloadLicenseKg: 12072,
    safetyLimitKg: 10865,
    craneModel: 'מנוף קדמי דגם מ 572',
    ptoActive: true,
    lastEventTime: '08:14',
    lastLocation: 'סניף 4 החרש 10, הוד השרון',
    currentLoadSummary: 'העמסת סבב בוקר — 4 בלות סומסום + משטח מלט נשר (5.2 טון)',
  },
  {
    id: 'ali',
    driver: 'עלי',
    vehicleName: 'איסוזו פלטה (ללא מנוף)',
    plate: '651-51-701',
    gvwKg: 9950,
    payloadLicenseKg: 4957,
    safetyLimitKg: 4460,
    craneModel: 'ללא מנוף (פריקה ידנית עד 2,000 ק"ג / מלגזת אתר)',
    ptoActive: false,
    lastEventTime: '08:05',
    lastLocation: 'רעננה — ציר אחוזה / הזית 14',
    currentLoadSummary: '40 שק ריצופית + לוחות גבס ירוק (2.1 טון)',
  },
];

export const INITIAL_GAS_ACTIONS: GasActionStatus[] = [
  { action: 'ping', method: 'GET', description: 'בדיקת זמינות ותקינות סקריפט GAS', status: 'idle' },
  { action: 'getCatalog', method: 'GET', description: 'טעינת טאב מילון_לוגסטי (תמונות, יוטיוב, סלנג)', status: 'idle' },
  { action: 'getOrders', method: 'GET', description: 'שליפת הזמנות פתוחות וסטטוסי סידור', status: 'idle' },
  { action: 'getCustomers', method: 'GET', description: 'מאגר לקוחות קומקס ופרופילי שטח', status: 'idle' },
  { action: 'getSites', method: 'GET', description: 'רשימת אתרי עבודה מאומתים לקבלנים', status: 'idle' },
  { action: 'getIturanPto', method: 'GET', description: 'אירועי PTO מנוף ועצירות איתוראן', status: 'idle' },
  { action: 'manifest', method: 'GET', description: 'גרסת פריסה (v11-logistics-command-center)', status: 'idle' },
  { action: 'injectOrder', method: 'POST', description: 'הזרקת הזמנה מאושרת לטאב הזמנות', status: 'idle' },
];

export const SIMULATOR_PERSONAS: SimulatorPersona[] = [
  {
    id: 'rami',
    label: 'ראמי (מנהל תפעול / מפקד)',
    name: 'ראמי מסארווה',
    phone: '972508860896',
    tier: 'RAMI_COMMANDER',
    description: 'מנהל התפעול — בדיקת פקודות שליטה, בדיקת מיילים, מסלולי משאיות ומצב מערכת.',
    notes: 'הרשאת Owner מלאה. מפעיל handleRamiControlCommand או handleOwnerAssistant.',
    quickPrompts: ['מוצר 111260', 'תסדרי מסלול חכמת', 'סרקי מייל', 'מי פנה ב-12 שעות?', 'בוצע ורד'],
  },
  {
    id: 'vip_contractor',
    label: 'לקוח קבלן VIP (נתנאל מגד)',
    name: 'נתנאל מגד',
    phone: '972549644335',
    tier: 'VIP_CONTRACTOR',
    comaxNumber: '614132',
    activeSite: 'העוגב 15, קרני שומרון',
    description: 'קבלן רשום בקומקס עם היסטוריית הזמנות, אתר קבוע וצורך במנוף/פקדונות 1:1.',
    notes: 'עדיפות למנוף חכמת בקו שומרון; פקדונות 60002/60060 נאכפים.',
    quickPrompts: [
      'היי נועה, צריך למחר 3 בלות טיט ו-20 שקי מלט אפור להעוגב 15 קרני שומרון',
      'תראי לי פרטים על סיקה 107',
      'תזמיני לי גם 15 לוחות גבס ירוק, יש פריקה ידנית',
      'מאשר, תעבירי לסידור',
    ],
  },
  {
    id: 'new_customer',
    label: 'לקוח חדש (לא מזוהה)',
    name: 'פונה חדש',
    phone: '972524419900',
    tier: 'NEW',
    description: 'מספר חדש שאינו מופיע בקומקס — בודק את תפריט ה-3 מסלולים ואיסוף פרטים ראשוניים.',
    notes: 'שולח תפריט פתיחה או מזהה כוונה ישירה ללא המצאת מחיר.',
    quickPrompts: ['שלום', '1', '2', '3', 'אפשר לקבל הצעת מחיר ל-100 שקי מלט?'],
  },
  {
    id: 'friend',
    label: 'חבר אצל נועה (PERSONAL_FRIENDS)',
    name: 'אבי מהשכונה',
    phone: '972508861080',
    tier: 'PERSONAL_FRIENDS',
    description: 'מסווג במרחב האישי — טון חברי, קצר וחם, בלי תפריט לקוחות ובלי זליגה עסקית.',
    notes: 'מצב זיקית חבר / PERSONAL_FRIENDS.',
    quickPrompts: ['היי נועה מה נשמע?', 'תבדקי אם ראמי פנוי לקפה בערב', '3'],
  },
  {
    id: 'vered',
    label: 'ורד אידלסון (בקרת תעודות)',
    name: 'ורד אידלסון',
    phone: '972506662300',
    tier: 'VERED',
    description: 'הנהלה בכירה — מעקב דוחות תעודות משלוח מגליה, פתיחת משימת ראמי ופרגון אישי.',
    notes: 'אין חשיפת תעודות פתוחות בפומבי; העברת פיקוח מסודרת לראמי.',
    quickPrompts: ['היי נועה, חסר לי דוח תעודות משלוח של 14/10/2026', 'מה מצב המשימה מול לינה?'],
  },
  {
    id: 'harel',
    label: 'הראל אידלסון (בדיקת חסימה)',
    name: 'הראל אידלסון',
    phone: '972505227724',
    tier: 'HAREL_BLOCKED',
    description: 'מספר חסום הרמטית (050-5227724) — נועה אינה שולחת שום תגובה ומתעדת בשקט לראמי.',
    notes: 'כלל ברזל ראשון בחוקה: אפס הודעות יוצאות להראל.',
    quickPrompts: ['נועה תעני לי בבקשה לגבי ההובלה', 'למה לא שלחתם את המשאית?'],
  },
];
