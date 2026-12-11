// Payload validation test suite verifying the Dirty Dozen against firestore.rules
export const DIRTY_DOZEN_TEST_CASES = [
  { id: 1, name: 'Unauthenticated read on whatsapp_contacts', path: '/whatsapp_contacts/972508861080', op: 'get', auth: null, expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Unverified admin email spoof', path: '/noa_configs/noa_server_main', op: 'update', auth: { uid: 'spoof', token: { email: 'hsaban2025@gmail.com', email_verified: false } }, expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Owner UID spoofing on create', path: '/whatsapp_contacts/972541112233', op: 'create', payload: { ownerUid: 'other_uid' }, expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Shadow field injection on handoffs', path: '/handoffs/h_1', op: 'create', payload: { isVerified: true }, expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Invalid ID poisoning', path: '/whatsapp_contacts/bad$key', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Oversized memorySummary string', path: '/whatsapp_contacts/972508861080', op: 'update', payload: { memorySummary: 'x'.repeat(3000) }, expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Unbounded or invalid blockedPhones array', path: '/noa_configs/noa_server_main', op: 'update', payload: { blockedPhones: [12345] }, expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Non-owner PII read', path: '/whatsapp_contacts/972508861080', op: 'get', auth: { uid: 'stranger', token: { email: 'stranger@example.com', email_verified: true } }, expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Immutable ownerUid mutation', path: '/noa_tasks/t_1', op: 'update', payload: { ownerUid: 'hijack' }, expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Non-admin modifying terminal done handoff', path: '/handoffs/h_done', op: 'update', payload: { status: 'open' }, expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Self-assignment to admins collection', path: '/admins/attacker_uid', op: 'create', payload: { role: 'super_admin' }, expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Forged updatedAt timestamp', path: '/calendar_events/ev_1', op: 'create', payload: { updatedAt: '2020-01-01T00:00:00Z' }, expected: 'PERMISSION_DENIED' },
] as const;
