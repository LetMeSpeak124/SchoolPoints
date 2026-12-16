export type Role = 'ADMIN' | 'TEACHER' | 'STUDENT';

export type UserStatus = 'ACTIVE' | 'DISABLED';

export type TeacherStatus = 'PENDING' | 'APPROVED' | 'REVOKED';

// Approved pilot categories and their initial test values (BR-04).
export type AwardCategory = 'COMPLETION' | 'PARTICIPATION' | 'IMPROVEMENT';

export type LedgerType = 'AWARD' | 'REDEMPTION' | 'REFUND' | 'REVERSAL';

export type RedemptionStatus = 'REQUESTED' | 'READY' | 'COLLECTED' | 'CANCELLED' | 'EXPIRED';

// Pilot limits from the proposal (BR-05/BR-08/BR-12). Server-side enforcement
// uses the active PointPolicy row; these constants are the documented defaults.
export const MAX_AWARD_POINTS = 10;
export const STUDENT_DAILY_CAP = 20;
export const COLLECTION_WINDOW_HOURS = 72;
export const MAX_REDEMPTION_QUANTITY = 10;
export const DEFAULT_COLLECTION_LOCATION = 'School Supply Room (Admin Office)';

export const AWARD_CATEGORIES: {
  value: AwardCategory;
  label: string;
  emoji: string;
  defaultPoints: number;
}[] = [
  {
    value: 'COMPLETION',
    label: 'Activity Completed',
    emoji: '✅',
    defaultPoints: 2,
  },
  {
    value: 'PARTICIPATION',
    label: 'Meaningful Participation',
    emoji: '🙋',
    defaultPoints: 3,
  },
  {
    value: 'IMPROVEMENT',
    label: 'Personal Improvement',
    emoji: '🚀',
    defaultPoints: 5,
  },
];

export const ACTIVE_REDEMPTION_STATUSES: RedemptionStatus[] = ['REQUESTED', 'READY'];

export const REDEMPTION_TRANSITIONS: Record<RedemptionStatus, RedemptionStatus[]> = {
  REQUESTED: ['READY', 'CANCELLED', 'EXPIRED'],
  READY: ['COLLECTED', 'CANCELLED', 'EXPIRED'],
  COLLECTED: [],
  CANCELLED: [],
  EXPIRED: [],
};
