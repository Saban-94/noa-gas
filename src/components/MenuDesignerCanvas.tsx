import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCheck,
  CloudUpload,
  Code2,
  Copy,
  Download,
  FileSpreadsheet,
  Image as ImageIcon,
  Layers,
  Plus,
  RotateCcw,
  Send,
  Trash2,
} from 'lucide-react';
import type {
  FirebaseChatRecord,
  MenuDesignConfig,
  MenuRouteConfig,
  OperatorProfile,
} from '../types/studio';
import {
  extractDriveFileId,
  type StudioMediaAsset,
} from '../utils/mediaStudio';
import {
  createStudioMediaAsset,
  DEFAULT_MENU_DESIGN,
  generateMediaSheetCsv,
  generateNoaServerMenuSnippet,
  generateUpdatedMediaStudioMjs,
  MENU_PRESETS,
  renderMenuPreviewText,
} from '../utils/menuDesigner';
import { StudioCanvasImage } from './StudioCanvasImage';

interface MenuDesignerCanvasProps {
  menuDesign: MenuDesignConfig;
  mediaAssets: StudioMediaAsset[];
  operator: OperatorProfile;
  chats: FirebaseChatRecord[];
  fullServerCode: string;
  onChangeMenuDesign: (next: MenuDesignConfig) => void;
  onChangeMediaAssets: (next: StudioMediaAsset[]) => void;
  onApplyAndSaveToCloud: () => Promise<{ ok: boolean; error?: string; hotReloadRevision?: number }>;
  onSendDesignedMenuToChat: (
    chatId: string,
    menuText: string,
    heroAsset?: StudioMediaAsset
  ) => Promise<{ ok: boolean; error?: string }>;
  onDownloadFullServerCode: () => void;
  onOpenServerCodeStudio: () => void;
}

type DesignerSubTab = 'builder' | 'media_sheet' | 'server_code' | 'csv_export';

function renderWhatsAppFormattedLine(line: string): React.ReactNode {
  const parts = line.split(/(\*[^*]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <strong key={idx} className="font-bold text-slate-950">
          {part.slice(1, -1)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function triggerTextDownload(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const MenuDesignerCanvas: React.FC<MenuDesignerCanvasProps> = ({
  menuDesign,
  mediaAssets,
  operator,
  chats,
  fullServerCode,
  onChangeMenuDesign,
  onChangeMediaAssets,
  onApplyAndSaveToCloud,
  onSendDesignedMenuToChat,
  onDownloadFullServerCode,
  onOpenServerCodeStudio,
}) => {
  const safeMediaAssets = useMemo(
    () => (Array.isArray(mediaAssets) ? mediaAssets : []),
    [mediaAssets]
  );
  const safeChats = useMemo(() => (Array.isArray(chats) ? chats : []), [chats]);
  const safeRoutes = useMemo(
    () => (Array.isArray(menuDesign?.routes) ? menuDesign.routes : []),
    [menuDesign?.routes]
  );

  const [subTab, setSubTab] = useState<DesignerSubTab>('builder');
  const [previewKnownCustomer, setPreviewKnownCustomer] = useState<boolean>(true);
  const [previewCustomerName, setPreviewCustomerName] = useState<string>('משה קבלן');
  const [simulatedChoiceDigit, setSimulatedChoiceDigit] = useState<string | null>(null);
  const [targetChatId, setTargetChatId] = useState<string>(() => {
    const firstPrivate = safeChats.find(
      (c) => c.chatType === 'private' && !c.blocked && !c.phone.includes('505227724')
    );
    return firstPrivate?.chatId || safeChats[0]?.chatId || '';
  });

  const [isSaving, setIsSaving] = useState(false);
  const [isSendingToChat, setIsSendingToChat] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);

  // Add new media item state
  const [newMediaKey, setNewMediaKey] = useState('');
  const [newMediaLabel, setNewMediaLabel] = useState('');
  const [newMediaDesc, setNewMediaDesc] = useState('');
  const [newMediaUrl, setNewMediaUrl] = useState('');
  const [newMediaCategory, setNewMediaCategory] =
    useState<StudioMediaAsset['category']>('menu');
  const [newMediaSku, setNewMediaSku] = useState('');
  const [newMediaBadge, setNewMediaBadge] = useState('');
  const [newMediaAccent, setNewMediaAccent] = useState('#008069');

  const heroAsset = useMemo(
    () => safeMediaAssets.find((m) => m.key === menuDesign.heroMediaKey) || safeMediaAssets[0],
    [safeMediaAssets, menuDesign.heroMediaKey]
  );

  const orderSuccessAsset = useMemo(
    () => safeMediaAssets.find((m) => m.key === menuDesign.orderSuccessMediaKey),
    [safeMediaAssets, menuDesign.orderSuccessMediaKey]
  );

  const meetingSuccessAsset = useMemo(
    () => safeMediaAssets.find((m) => m.key === menuDesign.meetingSuccessMediaKey),
    [safeMediaAssets, menuDesign.meetingSuccessMediaKey]
  );

  const previewText = useMemo(
    () => renderMenuPreviewText(menuDesign, previewCustomerName, previewKnownCustomer),
    [menuDesign, previewCustomerName, previewKnownCustomer]
  );

  const simulatedRoute = useMemo(
    () =>
      simulatedChoiceDigit
        ? safeRoutes.find((r) => r.enabled && r.digit === simulatedChoiceDigit) || null
        : null,
    [safeRoutes, simulatedChoiceDigit]
  );

  const simulatedRouteAsset = useMemo(
    () =>
      simulatedRoute?.attachMediaKey
        ? safeMediaAssets.find((m) => m.key === simulatedRoute.attachMediaKey) || null
        : null,
    [simulatedRoute, safeMediaAssets]
  );

  const serverMenuSnippet = useMemo(
    () => generateNoaServerMenuSnippet(menuDesign, safeMediaAssets),
    [menuDesign, safeMediaAssets]
  );

  const mediaStudioMjsContent = useMemo(
    () => generateUpdatedMediaStudioMjs(menuDesign, safeMediaAssets),
    [menuDesign, safeMediaAssets]
  );

  const mediaSheetCsv = useMemo(() => generateMediaSheetCsv(safeMediaAssets), [safeMediaAssets]);

  const handleCopy = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(id);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleUpdateRoute = (routeId: string, patch: Partial<MenuRouteConfig>) => {
    onChangeMenuDesign({
      ...menuDesign,
      routes: safeRoutes.map((r) => (r.id === routeId ? { ...r, ...patch } : r)),
    });
  };

  const handleMoveRoute = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= safeRoutes.length) return;
    const copy = [...safeRoutes];
    const [moved] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, moved);
    onChangeMenuDesign({ ...menuDesign, routes: copy });
  };

  const handleAddRoute = () => {
    const nextNum = String(safeRoutes.length + 1);
    const emojiMap: Record<string, string> = {
      '1': '1️⃣',
      '2': '2️⃣',
      '3': '3️⃣',
      '4': '4️⃣',
      '5': '5️⃣',
      '6': '6️⃣',
    };
    const nextRoute: MenuRouteConfig = {
      id: `route_${Date.now()}`,
      digit: nextNum,
      emoji: emojiMap[nextNum] || '🔹',
      title: `מסלול ${nextNum} מותאם`,
      description: 'תיאור קצר של המסלול ללקוח',
      stageId: `CUSTOM_STAGE_${nextNum}`,
      followUpReply: `בחרת במסלול ${nextNum} — כתוב כאן מה תרצה שנבדוק עבורך.`,
      attachMediaKey: '',
      enabled: true,
    };
    onChangeMenuDesign({ ...menuDesign, routes: [...safeRoutes, nextRoute] });
  };

  const handleDeleteRoute = (routeId: string) => {
    if (safeRoutes.length <= 1) return;
    onChangeMenuDesign({
      ...menuDesign,
      routes: safeRoutes.filter((r) => r.id !== routeId),
    });
  };

  const handleAddMediaAsset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMediaKey.trim() || !newMediaUrl.trim()) return;
    const asset = createStudioMediaAsset({
      key: newMediaKey,
      label: newMediaLabel || newMediaKey,
      description: newMediaDesc || 'פריט מדיה שנוסף מקנבס עיצוב התפריט',
      url: newMediaUrl,
      category: newMediaCategory,
      sku: newMediaSku,
      badgeText: newMediaBadge || newMediaKey,
      accentColor: newMediaAccent,
    });
    const existingIdx = safeMediaAssets.findIndex((m) => m.key === asset.key);
    if (existingIdx >= 0) {
      onChangeMediaAssets(safeMediaAssets.map((m, i) => (i === existingIdx ? asset : m)));
    } else {
      onChangeMediaAssets([...safeMediaAssets, asset]);
    }
    setNewMediaKey('');
    setNewMediaLabel('');
    setNewMediaDesc('');
    setNewMediaUrl('');
    setNewMediaSku('');
    setNewMediaBadge('');
    setBanner({
      ok: true,
      text: `פריט המדיה ${asset.key} (${asset.isDrive ? 'נורמל מ-Drive ל-lh3' : 'קישור ישיר'}) נוסף לקנבס ולקוד השרת.`,
    });
  };

  const handleSaveCloudClick = async () => {
    setIsSaving(true);
    setBanner(null);
    const res = await onApplyAndSaveToCloud();
    setIsSaving(false);
    if (res.ok) {
      setBanner({
        ok: true,
        text: `התפריט והמדיה הוחלו על קוד השרת וסונכרנו לענן (Hot Reload #${res.hotReloadRevision || 1}).`,
      });
    } else {
      setBanner({ ok: false, text: res.error || 'השמירה לענן נחסמה' });
    }
  };

  const handleSendToChatClick = async () => {
    if (!targetChatId) return;
    setIsSendingToChat(true);
    setBanner(null);
    const targetChat = safeChats.find((c) => c.chatId === targetChatId);
    const personalizedText = renderMenuPreviewText(
      menuDesign,
      targetChat?.name || previewCustomerName,
      true
    );
    const res = await onSendDesignedMenuToChat(
      targetChatId,
      personalizedText,
      menuDesign.sendMediaWithMenu ? heroAsset : undefined
    );
    setIsSendingToChat(false);
    if (res.ok) {
      setBanner({
        ok: true,
        text: `התפריט המעוצב${menuDesign.sendMediaWithMenu && heroAsset ? ` + ${heroAsset.key}` : ''} נשלח לשיחה (${targetChat?.name || targetChatId}).`,
      });
    } else {
      setBanner({ ok: false, text: res.error || 'שליחת התפריט נכשלה' });
    }
  };

  const detectedPreviewDriveId = extractDriveFileId(newMediaUrl);
  const selectableChats = safeChats.filter(
    (c) => c.chatType === 'private' && !c.blocked && !c.phone.includes('505227724')
  );

  return (
    <div className="space-y-4">
      {/* Top Action & Sync Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              קנבס עיצוב תפריט וואטסאפ + מדיה לקובץ השרת והשיט של נועה
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              עיצוב תפריט המסלולים, הצמדת כרטיסי מדיה ממאגר_מדיה (Google Drive / GitHub), וסנכרון חי ישירות לתוך קוד השרת של נועה
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value=""
              onChange={(e) => {
                const preset = MENU_PRESETS.find((p) => p.id === e.target.value);
                if (preset) {
                  onChangeMenuDesign(preset.config);
                  setSimulatedChoiceDigit(null);
                  setBanner({ ok: true, text: `נטענה תבנית: ${preset.label}` });
                }
              }}
              aria-label="טעינת תבנית תפריט מוכנה"
              className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 cursor-pointer"
            >
              <option value="" disabled>
                טען תבנית מוכנה...
              </option>
              {MENU_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                onChangeMenuDesign(DEFAULT_MENU_DESIGN);
                setSimulatedChoiceDigit(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>איפוס לברירת מחדל</span>
            </button>

            <button
              type="button"
              onClick={handleSaveCloudClick}
              disabled={!operator.canEditCloud || isSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              <span>{isSaving ? 'מסנכרן...' : 'החל על קוד השרת ושמור בענן'}</span>
            </button>
          </div>
        </div>

        {/* Sub-navigation & Quick Dispatch Bar */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setSubTab('builder')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === 'builder'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-blue-600" />
              <span>עיצוב תפריט ומסלולים</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('media_sheet')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === 'media_sheet'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5 text-[#008069]" />
              <span>מדיה ומאגר_מדיה ({safeMediaAssets.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('server_code')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === 'server_code'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Code2 className="w-3.5 h-3.5 text-indigo-600" />
              <span>קוד לקובץ השרת של נועה</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('csv_export')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === 'csv_export'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              <span>ייצוא לשיט (CSV)</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={targetChatId}
              onChange={(e) => setTargetChatId(e.target.value)}
              aria-label="בחירת שיחת יעד לשליחת התפריט"
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
            >
              {selectableChats.map((c) => (
                <option key={c.chatId} value={c.chatId}>
                  {c.name} ({c.phone})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleSendToChatClick}
              disabled={!operator.canSendManual || !targetChatId || isSendingToChat}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#008069] rounded-lg hover:bg-[#016A57] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isSendingToChat ? 'שולח...' : 'שלח תפריט לשיחה בסימולטור'}</span>
            </button>
          </div>
        </div>
      </div>

      {banner && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs border flex items-center justify-between gap-3 ${
            banner.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-red-50 border-red-200 text-red-950'
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="font-semibold hover:underline cursor-pointer"
          >
            סגור
          </button>
        </div>
      )}

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Right/Editor Column */}
        <div className="xl:col-span-7 space-y-4">
          {subTab === 'builder' && (
            <>
              {/* Hero Media Attachment Selector */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      1. כרטיס המדיה הראשי שמוצמד לתפריט הפתיחה
                    </h3>
                    <p className="text-xs text-slate-500">
                      נשלח ב-WhatsApp באמצעות <span className="font-mono">MessageMedia.fromUrl</span> ביחד עם טקסט התפריט
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={menuDesign.sendMediaWithMenu}
                      onChange={(e) =>
                        onChangeMenuDesign({ ...menuDesign, sendMediaWithMenu: e.target.checked })
                      }
                      className="rounded border-slate-300 text-[#008069]"
                    />
                    <span>צרף תמונת מדיה לתפריט</span>
                  </label>
                </div>

                {safeMediaAssets.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-lg">
                    אין נתונים להצגה כרגע
                  </div>
                ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {safeMediaAssets.map((asset) => {
                    const selected = menuDesign.heroMediaKey === asset.key;
                    return (
                      <button
                        key={asset.key}
                        type="button"
                        onClick={() =>
                          onChangeMenuDesign({
                            ...menuDesign,
                            heroMediaKey: asset.key,
                            sendMediaWithMenu: true,
                          })
                        }
                        className={`text-right rounded-lg border overflow-hidden transition-colors cursor-pointer ${
                          selected
                            ? 'border-[#008069] ring-2 ring-[#008069]/20 bg-emerald-50/40'
                            : 'border-slate-200 hover:border-slate-300 bg-white'
                        }`}
                      >
                        <div className="relative h-20 bg-slate-100">
                          <StudioCanvasImage
                            src={asset.rawUrl}
                            alt={asset.label}
                            assetKey={asset.key}
                            badgeText={asset.badgeText}
                            accentColor={asset.accentColor}
                            className="w-full h-20 object-cover"
                          />
                        </div>
                        <div className="p-2">
                          <div className="text-[11px] font-semibold text-slate-900 truncate">
                            {asset.label}
                          </div>
                          <div className="text-[10px] font-mono text-slate-500 truncate" dir="ltr">
                            {asset.key}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
                )}
              </div>

              {/* Header / Greeting / Footer Editor */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  2. כותרת, ברכת פתיחה ומילות טריגר (0 / תפריט / שלום)
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="font-medium text-slate-700">כותרת ראשית</span>
                    <input
                      type="text"
                      value={menuDesign.headerTitle}
                      onChange={(e) =>
                        onChangeMenuDesign({ ...menuDesign, headerTitle: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="font-medium text-slate-700">
                      משפט פתיחה ללקוח מוכר (השתמש ב-<span className="font-mono">{'{{name}}'}</span>)
                    </span>
                    <input
                      type="text"
                      value={menuDesign.greetingKnownTemplate}
                      onChange={(e) =>
                        onChangeMenuDesign({
                          ...menuDesign,
                          greetingKnownTemplate: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="font-medium text-slate-700">משפט פתיחה לאורח / מספר חדש</span>
                    <input
                      type="text"
                      value={menuDesign.greetingGuest}
                      onChange={(e) =>
                        onChangeMenuDesign({ ...menuDesign, greetingGuest: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="font-medium text-slate-700">משפט הכוונה מעל המסלולים</span>
                    <input
                      type="text"
                      value={menuDesign.introSubtitle}
                      onChange={(e) =>
                        onChangeMenuDesign({ ...menuDesign, introSubtitle: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="font-medium text-slate-700">שורת הנעה לפעולה בתחתית</span>
                    <input
                      type="text"
                      value={menuDesign.footerPrompt}
                      onChange={(e) =>
                        onChangeMenuDesign({ ...menuDesign, footerPrompt: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="font-medium text-slate-700">מילות מפתח להקפצת תפריט (מופרדות ב-|)</span>
                    <input
                      type="text"
                      value={menuDesign.triggerKeywords}
                      onChange={(e) =>
                        onChangeMenuDesign({ ...menuDesign, triggerKeywords: e.target.value })
                      }
                      className="w-full px-3 py-2 font-mono text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-500"
                    />
                  </label>
                </div>
              </div>

              {/* Routes Builder */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      3. מסלולי התפריט ({safeRoutes.filter((r) => r.enabled).length} פעילים)
                    </h3>
                    <p className="text-xs text-slate-500">
                      כל מסלול משייך ספרת בחירה, Stage בשרת, מענה אוטומטי וכרטיס מדיה ממאגר_מדיה
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddRoute}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>הוסף מסלול</span>
                  </button>
                </div>

                <div className="space-y-3">
                  {safeRoutes.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-lg">
                      אין נתונים להצגה כרגע
                    </div>
                  ) : (
                    safeRoutes.map((route, idx) => (
                    <div
                      key={route.id}
                      className={`border rounded-xl p-3 space-y-2.5 ${
                        route.enabled ? 'border-slate-200 bg-slate-50/50' : 'border-slate-200 bg-slate-100/70 opacity-75'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={route.enabled}
                              onChange={(e) =>
                                handleUpdateRoute(route.id, { enabled: e.target.checked })
                              }
                              className="rounded border-slate-300 text-blue-600"
                            />
                            <span>
                              {route.emoji} מסלול {route.digit}
                            </span>
                          </label>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="text-[11px] font-mono text-slate-500" dir="ltr">
                            {route.stageId}
                          </span>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleMoveRoute(idx, -1)}
                            disabled={idx === 0}
                            title="העלה למעלה"
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-white disabled:opacity-40 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveRoute(idx, 1)}
                            disabled={idx === safeRoutes.length - 1}
                            title="הורד למטה"
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-white disabled:opacity-40 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteRoute(route.id)}
                            disabled={safeRoutes.length <= 1}
                            title="מחק מסלול"
                            className="p-1.5 text-red-500 hover:text-red-700 rounded-md hover:bg-red-50 disabled:opacity-40 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs">
                        <label className="sm:col-span-2 space-y-1">
                          <span className="text-[11px] text-slate-500">ספרה</span>
                          <input
                            type="text"
                            value={route.digit}
                            onChange={(e) => handleUpdateRoute(route.id, { digit: e.target.value })}
                            className="w-full px-2.5 py-1.5 font-mono text-center bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="sm:col-span-2 space-y-1">
                          <span className="text-[11px] text-slate-500">אמוג׳י</span>
                          <input
                            type="text"
                            value={route.emoji}
                            onChange={(e) => handleUpdateRoute(route.id, { emoji: e.target.value })}
                            className="w-full px-2.5 py-1.5 text-center bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="sm:col-span-4 space-y-1">
                          <span className="text-[11px] text-slate-500">כותרת המסלול</span>
                          <input
                            type="text"
                            value={route.title}
                            onChange={(e) => handleUpdateRoute(route.id, { title: e.target.value })}
                            className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                        <label className="sm:col-span-4 space-y-1">
                          <span className="text-[11px] text-slate-500">תיאור קצר בסוגריים</span>
                          <input
                            type="text"
                            value={route.description}
                            onChange={(e) =>
                              handleUpdateRoute(route.id, { description: e.target.value })
                            }
                            className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg"
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        <label className="space-y-1">
                          <span className="text-[11px] text-slate-500">מזהה שלב בשרת (Stage ID)</span>
                          <input
                            type="text"
                            dir="ltr"
                            value={route.stageId}
                            onChange={(e) =>
                              handleUpdateRoute(route.id, { stageId: e.target.value })
                            }
                            className="w-full px-2.5 py-1.5 font-mono bg-white border border-slate-200 rounded-lg"
                          />
                        </label>

                        <label className="space-y-1">
                          <span className="text-[11px] text-slate-500">כרטיס מדיה מצורף בבחירת מסלול</span>
                          <select
                            value={route.attachMediaKey || ''}
                            onChange={(e) =>
                              handleUpdateRoute(route.id, { attachMediaKey: e.target.value })
                            }
                            className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg"
                          >
                            <option value="">טקסט בלבד (ללא תמונה)</option>
                            {safeMediaAssets.map((m) => (
                              <option key={m.key} value={m.key}>
                                {m.label} ({m.key})
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      <label className="block space-y-1 text-xs">
                        <span className="text-[11px] text-slate-500">
                          תגובת נועה אוטומטית כשהלקוח משיב &ldquo;{route.digit}&rdquo;
                        </span>
                        <textarea
                          rows={2}
                          value={route.followUpReply}
                          onChange={(e) =>
                            handleUpdateRoute(route.id, { followUpReply: e.target.value })
                          }
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg resize-y"
                        />
                      </label>
                    </div>
                  ))
                  )}
                </div>
              </div>

              {/* Outcome Media Bindings */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  4. שיוך כרטיסי מדיה לאישור הזמנה ופגישה
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="font-medium text-slate-700">כרטיס אישור הזמנה לסידור</span>
                    <select
                      value={menuDesign.orderSuccessMediaKey}
                      onChange={(e) =>
                        onChangeMenuDesign({ ...menuDesign, orderSuccessMediaKey: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                    >
                      {safeMediaAssets.map((m) => (
                        <option key={m.key} value={m.key}>
                          {m.label} ({m.key})
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="font-medium text-slate-700">כרטיס תיאום פגישה עם ראמי</span>
                    <select
                      value={menuDesign.meetingSuccessMediaKey}
                      onChange={(e) =>
                        onChangeMenuDesign({
                          ...menuDesign,
                          meetingSuccessMediaKey: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                    >
                      {safeMediaAssets.map((m) => (
                        <option key={m.key} value={m.key}>
                          {m.label} ({m.key})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
            </>
          )}

          {subTab === 'media_sheet' && (
            <div className="space-y-4">
              {/* Add new media item to מאגר_מדיה */}
              <form
                onSubmit={handleAddMediaAsset}
                className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      הוסף / עדכן פריט במאגר_מדיה (Google Drive או GitHub Raw)
                    </h3>
                    <p className="text-xs text-slate-500">
                      הדבק קישור Google Drive רגיל (<span className="font-mono">/file/d/.../view</span>) והמערכת תמיר אותו אוטומטית ל-<span className="font-mono">lh3.googleusercontent.com</span>
                    </p>
                  </div>
                  {detectedPreviewDriveId && (
                    <span className="text-[11px] font-mono text-emerald-700">
                      Drive ID זוהה: {detectedPreviewDriveId}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  <label className="space-y-1">
                    <span className="text-slate-700 font-medium">מזהה מפתח (KEY)</span>
                    <input
                      type="text"
                      dir="ltr"
                      required
                      value={newMediaKey}
                      onChange={(e) => setNewMediaKey(e.target.value)}
                      placeholder="PROMO_SUMMER_CARD"
                      className="w-full px-2.5 py-2 font-mono bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-700 font-medium">שם תצוגה</span>
                    <input
                      type="text"
                      value={newMediaLabel}
                      onChange={(e) => setNewMediaLabel(e.target.value)}
                      placeholder="כרטיס מבצע קיץ לקבלנים"
                      className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-700 font-medium">קטגוריה</span>
                    <select
                      value={newMediaCategory}
                      onChange={(e) =>
                        setNewMediaCategory(e.target.value as StudioMediaAsset['category'])
                      }
                      className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                    >
                      <option value="menu">פתיחה ותפריט (menu)</option>
                      <option value="hero">קנבס ראשי (hero)</option>
                      <option value="product">מוצר קטלוג (product)</option>
                      <option value="branch">סניף (branch)</option>
                      <option value="order_success">אישור הזמנה (order_success)</option>
                      <option value="meeting_success">אישור פגישה (meeting_success)</option>
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs">
                  <label className="sm:col-span-6 space-y-1">
                    <span className="text-slate-700 font-medium">קישור תמונה (Drive / GitHub)</span>
                    <input
                      type="url"
                      dir="ltr"
                      required
                      value={newMediaUrl}
                      onChange={(e) => setNewMediaUrl(e.target.value)}
                      placeholder="https://drive.google.com/file/d/.../view"
                      className="w-full px-2.5 py-2 font-mono bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="sm:col-span-2 space-y-1">
                    <span className="text-slate-700 font-medium">מק״ט (אופציונלי)</span>
                    <input
                      type="text"
                      dir="ltr"
                      value={newMediaSku}
                      onChange={(e) => setNewMediaSku(e.target.value)}
                      placeholder="10002"
                      className="w-full px-2.5 py-2 font-mono bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="sm:col-span-2 space-y-1">
                    <span className="text-slate-700 font-medium">תגית</span>
                    <input
                      type="text"
                      value={newMediaBadge}
                      onChange={(e) => setNewMediaBadge(e.target.value)}
                      placeholder="תפריט חדש"
                      className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="sm:col-span-2 space-y-1">
                    <span className="text-slate-700 font-medium">צבע מסגרת</span>
                    <input
                      type="color"
                      value={newMediaAccent}
                      onChange={(e) => setNewMediaAccent(e.target.value)}
                      className="w-full h-9 p-1 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <input
                    type="text"
                    value={newMediaDesc}
                    onChange={(e) => setNewMediaDesc(e.target.value)}
                    placeholder="תיאור קצר לשימוש התמונה בשיט ובשרת..."
                    className="flex-1 min-w-[220px] px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#008069] rounded-lg hover:bg-[#016A57] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>הוסף למאגר המדיה</span>
                  </button>
                </div>
              </form>

              {/* Media Grid */}
              {safeMediaAssets.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 bg-white border border-dashed border-slate-200 rounded-xl">
                  אין נתונים להצגה כרגע
                </div>
              ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {safeMediaAssets.map((asset) => {
                  const isHero = menuDesign.heroMediaKey === asset.key;
                  return (
                    <div
                      key={asset.key}
                      className={`bg-white border rounded-xl overflow-hidden flex flex-col ${
                        isHero ? 'border-[#008069]' : 'border-slate-200'
                      }`}
                    >
                      <div className="relative h-36 bg-slate-100">
                        <StudioCanvasImage
                          src={asset.rawUrl}
                          alt={asset.label}
                          assetKey={asset.key}
                          badgeText={asset.badgeText}
                          accentColor={asset.accentColor}
                          className="w-full h-36 object-cover"
                        />
                      </div>
                      <div className="p-3 space-y-2 text-xs flex-1 flex flex-col">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                          <span className="font-mono font-semibold text-blue-700" dir="ltr">
                            {asset.key}
                          </span>
                          <span>
                            {asset.isDrive ? 'Google Drive · lh3' : 'GitHub Raw'} · {asset.badgeText}
                          </span>
                        </div>
                        <div className="font-semibold text-slate-900">{asset.label}</div>
                        <div className="text-[11px] text-slate-600 flex-1">{asset.description}</div>

                        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              onChangeMenuDesign({
                                ...menuDesign,
                                heroMediaKey: asset.key,
                                sendMediaWithMenu: true,
                              })
                            }
                            className={`px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
                              isHero
                                ? 'bg-[#008069] text-white'
                                : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                            }`}
                          >
                            {isHero ? 'נבחר ככרטיס התפריט' : 'קבע ככרטיס תפריט'}
                          </button>

                          <div className="flex items-center gap-2">
                            <a
                              href={asset.imageUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[11px] font-medium text-blue-700 hover:underline"
                            >
                              תמונה ישירה ↗
                            </a>
                            {safeMediaAssets.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  onChangeMediaAssets(
                                    safeMediaAssets.filter((m) => m.key !== asset.key)
                                  )
                                }
                                title="הסר פריט"
                                className="text-red-500 hover:text-red-700 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              )}
            </div>
          )}

          {subTab === 'server_code' && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    קוד מוכן להטמעה בקובץ השרת של נועה (<span className="font-mono">noa_server_v2_3.mjs</span>)
                  </h3>
                  <p className="text-xs text-slate-500">
                    הקוד כולל את כל מפתחות <span className="font-mono">MEDIA_URLS</span> המנורמלים + פונקציית <span className="font-mono">buildDesignedMenuText</span> + ניתוב המסלולים
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopy('snippet', serverMenuSnippet)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 cursor-pointer"
                  >
                    {copiedKey === 'snippet' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === 'snippet' ? 'הועתק!' : 'העתק בלוק תפריט ומדיה'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      triggerTextDownload(
                        'media_studio.mjs',
                        mediaStudioMjsContent,
                        'text/javascript;charset=utf-8'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>הורד media_studio.mjs</span>
                  </button>

                  <button
                    type="button"
                    onClick={onDownloadFullServerCode}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#008069] rounded-lg hover:bg-[#016A57] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>הורד קובץ שרת מלא (.mjs)</span>
                  </button>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
                <span>
                  קובץ השרת המלא בסטודיו ({fullServerCode.split('\n').length} שורות) כבר מסונכרן אוטומטית עם התפריט והמדיה שעיצבת.
                </span>
                <button
                  type="button"
                  onClick={onOpenServerCodeStudio}
                  className="font-semibold text-blue-700 hover:underline cursor-pointer"
                >
                  פתח בעורך קוד השרת המלא ←
                </button>
              </div>

              <pre
                dir="ltr"
                className="bg-slate-950 text-slate-100 p-4 rounded-xl text-[11px] font-mono overflow-x-auto max-h-[520px] leading-relaxed"
              >
                {serverMenuSnippet}
              </pre>
            </div>
          )}

          {subTab === 'csv_export' && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    טבלת <span className="font-mono">מאגר_מדיה</span> לשיט המאוחד של נועה
                  </h3>
                  <p className="text-xs text-slate-500">
                    מוכן להעתקה או הורדה כ-CSV לתוך גיליון <span className="font-mono">בדיקת_תעודות_משלוח / מאגר_מדיה</span>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopy('csv', mediaSheetCsv)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 cursor-pointer"
                  >
                    {copiedKey === 'csv' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === 'csv' ? 'CSV הועתק!' : 'העתק CSV'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      triggerTextDownload(
                        'noa_media_sheet.csv',
                        '\uFEFF' + mediaSheetCsv,
                        'text/csv;charset=utf-8'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#008069] rounded-lg hover:bg-[#016A57] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>הורד CSV לשיט</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-right text-xs border-collapse tabular-nums">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">key</th>
                      <th className="py-2.5 px-3 font-semibold">תצוגה</th>
                      <th className="py-2.5 px-3 font-semibold">קטגוריה</th>
                      <th className="py-2.5 px-3 font-semibold">מקור</th>
                      <th className="py-2.5 px-3 font-semibold">קישור ישיר מנורמל</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {safeMediaAssets.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-xs text-slate-500">
                          אין נתונים להצגה כרגע
                        </td>
                      </tr>
                    ) : (
                      safeMediaAssets.map((m) => (
                        <tr key={m.key} className="hover:bg-slate-50">
                          <td className="py-2 px-3 font-mono text-[11px] font-semibold text-blue-700" dir="ltr">
                            {m.key}
                          </td>
                          <td className="py-2 px-3 font-medium text-slate-900">{m.label}</td>
                          <td className="py-2 px-3 text-slate-600">{m.badgeText}</td>
                          <td className="py-2 px-3 text-slate-600">
                            {m.isDrive ? 'Drive → lh3' : 'GitHub'}
                          </td>
                          <td className="py-2 px-3 font-mono text-[10px] text-slate-500 max-w-[260px] truncate" dir="ltr">
                            {m.imageUrl}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Left/Sticky Interactive WhatsApp Live Menu Canvas */}
        <div className="xl:col-span-5 space-y-3 xl:sticky xl:top-5">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {/* Preview Controls */}
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
              <div className="text-xs font-semibold text-slate-900">
                תצוגת WhatsApp Canvas בזמן אמת
              </div>

              <div className="flex items-center gap-2 text-xs">
                <div className="inline-flex p-0.5 bg-slate-200/70 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setPreviewKnownCustomer(true)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                      previewKnownCustomer ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    לקוח מוכר
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewKnownCustomer(false)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                      !previewKnownCustomer ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    לקוח חדש
                  </button>
                </div>

                {previewKnownCustomer && (
                  <input
                    type="text"
                    value={previewCustomerName}
                    onChange={(e) => setPreviewCustomerName(e.target.value)}
                    aria-label="שם לקוח לדוגמה בתצוגה"
                    className="w-24 px-2 py-1 text-[11px] bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-500"
                  />
                )}
              </div>
            </div>

            {/* Authentic WhatsApp Header */}
            <div className="bg-[#008069] text-white px-4 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center font-bold text-sm">
                  נ
                </div>
                <div>
                  <div className="text-sm font-semibold leading-tight">נועה AI · ח. סבן חומרי בניין</div>
                  <div className="text-[11px] text-emerald-100">
                    תצוגת תפריט פתיחה · {menuDesign.sendMediaWithMenu && heroAsset ? heroAsset.key : 'טקסט בלבד'}
                  </div>
                </div>
              </div>
              <span className="text-[11px] text-emerald-100 font-mono">WhatsApp Live</span>
            </div>

            {/* Authentic WhatsApp Chat Canvas */}
            <div
              className="p-4 space-y-3 bg-[#EFEAE2] min-h-[430px] max-h-[600px] overflow-y-auto"
              style={{
                backgroundImage:
                  'radial-gradient(rgba(15, 23, 42, 0.045) 1px, transparent 1px)',
                backgroundSize: '18px 18px',
              }}
            >
              {/* Simulated Incoming Greeting */}
              <div className="flex justify-start">
                <div className="max-w-[82%] bg-white rounded-xl rounded-tr-sm px-3 py-2 shadow-sm border border-black/5 text-xs text-slate-900">
                  <div className="text-[10px] font-semibold text-blue-700 mb-0.5">
                    {previewKnownCustomer ? previewCustomerName : 'מספר חדש'} · לקוח
                  </div>
                  <div>שלום, תפריט</div>
                  <div className="text-[10px] text-slate-400 text-left mt-1 tabular-nums">09:12</div>
                </div>
              </div>

              {/* Live Designed Menu Bubble with Attached Media Card */}
              <div className="flex justify-end">
                <div className="max-w-[90%] bg-[#D9FDD3] rounded-xl rounded-tl-sm p-2 shadow-sm border border-emerald-900/10 text-xs text-slate-900 space-y-2">
                  <div className="flex items-center justify-between gap-2 px-1">
                    <span className="text-[10px] font-semibold text-[#008069]">נועה AI · תפריט פתיחה</span>
                    <span className="text-[10px] text-slate-500 font-mono" dir="ltr">
                      {menuDesign.sendMediaWithMenu && heroAsset ? heroAsset.key : 'TEXT_ONLY'}
                    </span>
                  </div>

                  {menuDesign.sendMediaWithMenu && heroAsset && (
                    <div className="rounded-lg overflow-hidden border border-emerald-900/10 bg-white">
                      <StudioCanvasImage
                        src={heroAsset.rawUrl}
                        alt={heroAsset.label}
                        assetKey={heroAsset.key}
                        badgeText={heroAsset.badgeText}
                        accentColor={heroAsset.accentColor}
                        className="w-full h-40 object-cover"
                      />
                    </div>
                  )}

                  <div className="px-1.5 space-y-1 leading-relaxed text-[12.5px] whitespace-pre-wrap">
                    {previewText.split('\n').map((line, i) => (
                      <div key={i}>{renderWhatsAppFormattedLine(line)}</div>
                    ))}
                  </div>

                  <div className="px-1.5 flex items-center justify-end gap-1 text-[10px] text-slate-500 tabular-nums">
                    <span>09:12</span>
                    <CheckCheck className="w-3.5 h-3.5 text-sky-600" />
                  </div>
                </div>
              </div>

              {/* Interactive Route Simulation Reply */}
              {simulatedRoute && (
                <>
                  <div className="flex justify-start">
                    <div className="max-w-[78%] bg-white rounded-xl rounded-tr-sm px-3 py-2 shadow-sm border border-black/5 text-xs text-slate-900">
                      <div className="text-[10px] font-semibold text-blue-700 mb-0.5">
                        {previewKnownCustomer ? previewCustomerName : 'לקוח'} · בחירה
                      </div>
                      <div className="font-semibold">{simulatedRoute.digit}</div>
                      <div className="text-[10px] text-slate-400 text-left mt-1 tabular-nums">09:13</div>
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <div className="max-w-[90%] bg-[#D9FDD3] rounded-xl rounded-tl-sm p-2 shadow-sm border border-emerald-900/10 text-xs text-slate-900 space-y-2">
                      <div className="flex items-center justify-between gap-2 px-1">
                        <span className="text-[10px] font-semibold text-[#008069]">
                          נועה AI · מעבר לשלב {simulatedRoute.stageId}
                        </span>
                      </div>

                      {simulatedRouteAsset && (
                        <div className="rounded-lg overflow-hidden border border-emerald-900/10 bg-white">
                          <StudioCanvasImage
                            src={simulatedRouteAsset.rawUrl}
                            alt={simulatedRouteAsset.label}
                            assetKey={simulatedRouteAsset.key}
                            badgeText={simulatedRouteAsset.badgeText}
                            accentColor={simulatedRouteAsset.accentColor}
                            className="w-full h-32 object-cover"
                          />
                        </div>
                      )}

                      <div className="px-1.5 leading-relaxed text-[12px] whitespace-pre-wrap">
                        {simulatedRoute.followUpReply
                          .split('\n')
                          .map((line, i) => (
                            <div key={i}>{renderWhatsAppFormattedLine(line)}</div>
                          ))}
                      </div>

                      <div className="px-1.5 flex items-center justify-end gap-1 text-[10px] text-slate-500 tabular-nums">
                        <span>09:13</span>
                        <CheckCheck className="w-3.5 h-3.5 text-sky-600" />
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Interactive Route Quick-Tester Strip */}
            <div className="p-3 bg-white border-t border-slate-200 space-y-2">
              <div className="text-[11px] font-semibold text-slate-600">
                בדיקת לחיצת לקוח בתפריט:
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setSimulatedChoiceDigit(null)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                    simulatedChoiceDigit === null
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  0 · תפריט ראשי
                </button>
                {safeRoutes
                  .filter((r) => r.enabled)
                  .map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setSimulatedChoiceDigit(r.digit)}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                        simulatedChoiceDigit === r.digit
                          ? 'bg-[#008069] text-white border-[#008069]'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {r.emoji} {r.title}
                    </button>
                  ))}
              </div>
            </div>
          </div>

          {/* Linked Outcome Cards Preview */}
          <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
            <div className="text-xs font-semibold text-slate-900">
              כרטיסי אישור מקושרים בסיום מסלול
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {orderSuccessAsset && (
                <div className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50">
                  <StudioCanvasImage
                    src={orderSuccessAsset.rawUrl}
                    alt={orderSuccessAsset.label}
                    assetKey={orderSuccessAsset.key}
                    badgeText={orderSuccessAsset.badgeText}
                    accentColor={orderSuccessAsset.accentColor}
                    className="w-full h-20 object-cover"
                  />
                  <div className="p-2 text-[11px] bg-white">
                    <div className="font-semibold text-slate-900 truncate">
                      {orderSuccessAsset.label}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500" dir="ltr">
                      {orderSuccessAsset.key}
                    </div>
                  </div>
                </div>
              )}
              {meetingSuccessAsset && (
                <div className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50">
                  <StudioCanvasImage
                    src={meetingSuccessAsset.rawUrl}
                    alt={meetingSuccessAsset.label}
                    assetKey={meetingSuccessAsset.key}
                    badgeText={meetingSuccessAsset.badgeText}
                    accentColor={meetingSuccessAsset.accentColor}
                    className="w-full h-20 object-cover"
                  />
                  <div className="p-2 text-[11px] bg-white">
                    <div className="font-semibold text-slate-900 truncate">
                      {meetingSuccessAsset.label}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500" dir="ltr">
                      {meetingSuccessAsset.key}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
