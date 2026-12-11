import type { RamiCalendarEvent } from '../types/studio';

export const RAMI_CALENDAR_EMAIL = 'rami.msarwa1@gmail.com';
const GOOGLE_CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3';

export interface GoogleCalendarFetchResult {
  ok: boolean;
  status: number;
  calendarIdUsed: string;
  events: RamiCalendarEvent[];
  reason?: 'no_token' | 'unauthorized' | 'permission_denied' | 'not_found' | 'network_error';
  message?: string;
}

export interface GoogleCalendarMutationResult {
  ok: boolean;
  status: number;
  googleEventId?: string;
  event?: RamiCalendarEvent;
  reason?: 'no_token' | 'unauthorized' | 'permission_denied' | 'network_error';
  message?: string;
}

interface GoogleCalendarRawEvent {
  id?: string;
  summary?: string;
  description?: string;
  status?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  attendees?: Array<{ displayName?: string; email?: string }>;
  extendedProperties?: {
    private?: Record<string, string>;
  };
}

function extractPhoneDigits(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('05') && digits.length === 10) return `972${digits.slice(1)}`;
  return digits;
}

function parseLinkMetaFromGoogleEvent(ev: GoogleCalendarRawEvent): {
  contactPhoneKey: string;
  chatId: string;
  participantName: string;
} {
  const priv = ev.extendedProperties?.private || {};
  const desc = String(ev.description || '');

  let contactPhoneKey = priv.contactPhoneKey || '';
  let chatId = priv.chatId || '';
  let participantName = priv.participantName || '';

  if (!contactPhoneKey) {
    const phoneMatch = desc.match(/(?:contactPhoneKey|phone|טלפון)\s*[:=]\s*([0-9+\-\s]{7,20})/i);
    if (phoneMatch?.[1]) {
      contactPhoneKey = extractPhoneDigits(phoneMatch[1]);
    }
  }
  if (!chatId && contactPhoneKey) {
    chatId = `${contactPhoneKey}@c.us`;
  }
  if (!participantName && Array.isArray(ev.attendees) && ev.attendees.length > 0) {
    participantName = ev.attendees[0].displayName || ev.attendees[0].email || '';
  }
  if (!participantName) {
    const summaryMatch = String(ev.summary || '').match(/—\s*([^()]+)$/);
    participantName = summaryMatch?.[1]?.trim() || String(ev.summary || 'לקוח / פגישה');
  }

  return {
    contactPhoneKey,
    chatId,
    participantName,
  };
}

function mapGoogleRawEvent(ev: GoogleCalendarRawEvent): RamiCalendarEvent {
  const startIso = ev.start?.dateTime || ev.start?.date || new Date().toISOString();
  const endIso = ev.end?.dateTime || ev.end?.date || startIso;
  const linked = parseLinkMetaFromGoogleEvent(ev);
  const statusRaw = String(ev.status || 'confirmed');
  const status: RamiCalendarEvent['status'] =
    statusRaw === 'cancelled'
      ? 'cancelled'
      : statusRaw === 'tentative'
      ? 'tentative'
      : 'confirmed';

  return {
    id: `gcal_${String(ev.id || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '_')}`,
    title: String(ev.summary || 'פגישה ללא כותרת').slice(0, 200),
    startIso,
    endIso,
    participantName: linked.participantName.slice(0, 120),
    contactPhoneKey: linked.contactPhoneKey.slice(0, 64),
    chatId: linked.chatId.slice(0, 128),
    status,
    contextScope: ev.extendedProperties?.private?.contextScope === 'personal' ? 'personal' : 'business',
    source: 'google_calendar',
    googleEventId: String(ev.id || '').slice(0, 128),
    notes: String(ev.description || '').slice(0, 1000),
    updatedAt: new Date().toISOString(),
  };
}

export async function fetchRamiGoogleCalendarEvents(
  accessToken: string | null,
  calendarId: string = RAMI_CALENDAR_EMAIL
): Promise<GoogleCalendarFetchResult> {
  if (!accessToken) {
    return {
      ok: false,
      status: 401,
      calendarIdUsed: calendarId,
      events: [],
      reason: 'no_token',
      message: 'נדרשת התחברות עם Google ואישור הרשאת יומן כדי למשוך אירועים חיים.',
    };
  }

  const now = Date.now();
  const timeMin = new Date(now - 2 * 86400_000).toISOString();
  const timeMax = new Date(now + 21 * 86400_000).toISOString();
  const url = `${GOOGLE_CALENDAR_API_BASE}/calendars/${encodeURIComponent(
    calendarId
  )}/events?singleEvents=true&orderBy=startTime&maxResults=40&timeMin=${encodeURIComponent(
    timeMin
  )}&timeMax=${encodeURIComponent(timeMax)}`;

  try {
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      signal: AbortSignal.timeout(8000),
    });

    if (res.status === 401) {
      return {
        ok: false,
        status: 401,
        calendarIdUsed: calendarId,
        events: [],
        reason: 'unauthorized',
        message: 'פג תוקף אסימון Google Calendar — יש להתחבר מחדש כדי לרענן גישה.',
      };
    }

    if (res.status === 403 || res.status === 404) {
      return {
        ok: false,
        status: res.status,
        calendarIdUsed: calendarId,
        events: [],
        reason: res.status === 403 ? 'permission_denied' : 'not_found',
        message: `לחשבון המחובר אין הרשאת קריאה/שיתוף ליומן ${calendarId} (HTTP ${res.status}). מציג תור פגישות מסונכרן מ-Firestore ושרת נועה.`,
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        calendarIdUsed: calendarId,
        events: [],
        reason: 'network_error',
        message: `Google Calendar החזיר שגיאה HTTP ${res.status}`,
      };
    }

    const json = (await res.json()) as { items?: GoogleCalendarRawEvent[] };
    const items = Array.isArray(json.items) ? json.items : [];
    return {
      ok: true,
      status: res.status,
      calendarIdUsed: calendarId,
      events: items.map(mapGoogleRawEvent),
    };
  } catch (err: unknown) {
    return {
      ok: false,
      status: 0,
      calendarIdUsed: calendarId,
      events: [],
      reason: 'network_error',
      message: err instanceof Error ? err.message : 'שגיאת תקשורת מול Google Calendar',
    };
  }
}

export async function createRamiGoogleCalendarEvent(
  accessToken: string | null,
  input: {
    title: string;
    startIso: string;
    endIso: string;
    participantName: string;
    contactPhoneKey: string;
    chatId: string;
    contextScope: 'business' | 'personal';
    notes: string;
  },
  calendarId: string = RAMI_CALENDAR_EMAIL
): Promise<GoogleCalendarMutationResult> {
  if (!accessToken) {
    return {
      ok: false,
      status: 401,
      reason: 'no_token',
      message: 'אין אסימון Google Calendar פעיל — הפגישה תישמר בסנכרון נועה ו-Firestore בלבד.',
    };
  }

  const descriptionLines = [
    input.notes.trim(),
    `contactPhoneKey: ${input.contactPhoneKey}`,
    `chatId: ${input.chatId}`,
    `participantName: ${input.participantName}`,
  ].filter(Boolean);

  const payload = {
    summary: input.title.trim(),
    description: descriptionLines.join('\n'),
    start: {
      dateTime: input.startIso,
      timeZone: 'Asia/Jerusalem',
    },
    end: {
      dateTime: input.endIso,
      timeZone: 'Asia/Jerusalem',
    },
    extendedProperties: {
      private: {
        contactPhoneKey: input.contactPhoneKey,
        chatId: input.chatId,
        participantName: input.participantName,
        contextScope: input.contextScope,
        source: 'noa_studio',
      },
    },
  };

  try {
    const res = await fetch(
      `${GOOGLE_CALENDAR_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(8000),
      }
    );

    if (res.status === 401) {
      return {
        ok: false,
        status: 401,
        reason: 'unauthorized',
        message: 'פג תוקף גישת Google Calendar. הפגישה נשמרה ב-Firestore.',
      };
    }

    if (res.status === 403 || res.status === 404) {
      return {
        ok: false,
        status: res.status,
        reason: 'permission_denied',
        message: `אין הרשאת כתיבה ליומן ${calendarId} (HTTP ${res.status}) — הפגישה נשמרה ב-Firestore ותוכן השיחה קושר.`,
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        reason: 'network_error',
        message: `כתיבה ל-Google Calendar נכשלה (HTTP ${res.status})`,
      };
    }

    const created = (await res.json()) as GoogleCalendarRawEvent;
    return {
      ok: true,
      status: res.status,
      googleEventId: created.id,
      event: mapGoogleRawEvent(created),
    };
  } catch (err: unknown) {
    return {
      ok: false,
      status: 0,
      reason: 'network_error',
      message: err instanceof Error ? err.message : 'שגיאת רשת מול Google Calendar',
    };
  }
}
