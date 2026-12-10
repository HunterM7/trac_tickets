import { VerificationStatus } from './constants.js';

/**
 * @typedef {{__jsonclass__: ['datetime', string]}} JsonDateTime
 * Дата в формате JSON-RPC Trac.
 */

/**
 * @typedef {typeof VerificationStatus[keyof typeof VerificationStatus]} VerifierStatus
 * Статус проверки, как его отдаёт API.
 */

/**
 * @typedef {[string, VerifierStatus]} Verifier
 * Логин проверяющего и его статус.
 */

/**
 * @typedef {[string, Array<Verifier>]} VerificationBranch
 * Ветка и её проверяющие: [имя ветки, [проверяющие]].
 */

/**
 * @typedef {[JsonDateTime, string, string, string, string, number]} TicketChange
 * Изменение тикета: [время, автор, поле, старое значение, новое значение, постоянное].
 */

export {};
