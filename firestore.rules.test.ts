// Dirty Dozen Security Specification & Regression Vectors for firestore.rules
export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
  reason: string;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'PII Leak across user profiles',
    operation: 'get',
    path: '/users/victimUid',
    expected: 'PERMISSION_DENIED',
    reason: 'users/{userId} restricts read to isOwner(userId) || isAdmin().',
  },
  {
    id: 2,
    name: 'Shadow field privilege escalation on profile create',
    operation: 'create',
    path: '/users/attackerUid',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'attackerUid', role: 'admin', isAdmin: true },
    reason: 'isValidUserProfile enforces exact keys().hasOnly(...) allowlist.',
  },
  {
    id: 3,
    name: 'Identity spoofing in saved game ownerId',
    operation: 'create',
    path: '/users/attackerUid/games/g1',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'victimUid' },
    reason: 'isValidSavedGame mandates data.ownerId == userId == request.auth.uid.',
  },
  {
    id: 4,
    name: 'Payload exhaustion (>20KB PGN)',
    operation: 'create',
    path: '/users/attackerUid/games/g2',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'attackerUid', pgn: 'e4 '.repeat(12000) },
    reason: 'isValidSavedGame enforces data.pgn.size() <= 20000.',
  },
  {
    id: 5,
    name: 'Room ID poisoning',
    operation: 'create',
    path: `/rooms/${'A'.repeat(200)}`,
    expected: 'PERMISSION_DENIED',
    reason: 'isValidRoomCode enforces ^[A-Z0-9]{4,16}$.',
  },
  {
    id: 6,
    name: 'Unscoped private room list scraping',
    operation: 'list',
    path: '/rooms',
    expected: 'PERMISSION_DENIED',
    reason: 'allow list requires resource.data.isPublic == true or participant UID.',
  },
  {
    id: 7,
    name: 'Seat hijacking on occupied whiteUid',
    operation: 'update',
    path: '/rooms/AB12CD',
    expected: 'PERMISSION_DENIED',
    payload: { whiteUid: 'attackerUid' },
    reason: 'Action 1a requires existing().whiteUid == "".',
  },
  {
    id: 8,
    name: 'Out-of-turn move injection',
    operation: 'update',
    path: '/rooms/AB12CD',
    expected: 'PERMISSION_DENIED',
    payload: { turn: 'w', movesCount: 2 },
    reason: 'Action 2 mandates existing().turn matches caller UID.',
  },
  {
    id: 9,
    name: 'Post-terminal winner tampering',
    operation: 'update',
    path: '/rooms/AB12CD',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'resigned', winner: 'b' },
    reason: 'isRoomActiveStatus(existing().status) locks terminal documents.',
  },
  {
    id: 10,
    name: 'Client-forged createdAt timestamp',
    operation: 'create',
    path: '/rooms/ZX90QP',
    expected: 'PERMISSION_DENIED',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    reason: 'Rules enforce incoming().createdAt == request.time.',
  },
  {
    id: 11,
    name: 'Unverified email write attempt',
    operation: 'create',
    path: '/rooms/UNV123',
    expected: 'PERMISSION_DENIED',
    reason: 'isVerified() mandates request.auth.token.email_verified == true.',
  },
  {
    id: 12,
    name: 'Unauthorized chat post in foreign private room',
    operation: 'create',
    path: '/rooms/PRIV99/messages/m1',
    expected: 'PERMISSION_DENIED',
    reason: 'Master Gate get(/rooms/PRIV99) verifies public visibility or seat membership.',
  },
];
