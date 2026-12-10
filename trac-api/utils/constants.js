/** Базовый адрес Trac. */
export const TRAC_BASE_URL = 'https://trac.consultant.ru';

/** Статус тикета. */
export const TicketStatus = {
  Assigned: 'assigned',
  Closed: 'closed',
  Merge: 'merge',
  New: 'new',
  Reopened: 'reopened',
  Verify: 'для проверки',
  Rework: 'доработка',
  Verifying: 'проверка',
  Verified: 'проверено',
  Clarification: 'уточнение'
};

/** Статус проверки тикета. */
export const VerificationStatus = {
  Wait: 'WAIT',
  Ok: 'OK',
  NotOk: 'NOT OK',
  NotMy: 'NOT MY',
  Hold: 'HOLD'
};
