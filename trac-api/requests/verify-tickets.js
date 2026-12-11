import { TRAC_BASE_URL, TicketStatus, VerificationStatus } from '../utils/constants.js';
import { fetchTracApi } from '../utils/fetch-trac-api.js';
import { verifyTicketIds } from './verify-ticket-ids.js';

/**
 * Тикеты, ожидающие моей проверки.
 *
 * @param {string} username - Логин пользователя Trac.
 * @returns {Promise<Array<{id: number, summary: string, url: string, verificationRequestedAt: number}>>} Тикеты.
 */
export async function verifyTickets(username) {
  // Получаем предварительный список тикетов к проверке.
  const ids = await verifyTicketIds(username);

  if (!ids.length) {
    return [];
  }

  // Формируем список номеров тикетов к проверке для текущего пользователя.
  const userTicketIds = await fetchTracApi('system.multicall', ids.map((id) => ({ method: 'ticket.getVerificationStatus', id, params: [id] })))
    .then((results) => results.reduce((ids, { id, result }) => isPendingVerification(result, username) ? [...ids, id] : ids, []));

  if (!userTicketIds.length) {
    return [];
  }

  const ticketsInfo = await fetchTracApi('system.multicall', userTicketIds.reduce((calls, id) => calls.concat(
    { method: 'ticket.get', id: ticketCallId(id), params: [id] },
    { method: 'ticket.changeLog', id: changeLogCallId(id), params: [id] }
  ), [])).then((results) => results.reduce((tickets, { id, result }) => ({ ...tickets, [id]: result }), {}));

  return userTicketIds.map((id) => ({
    id,
    url: TRAC_BASE_URL + '/ticket/' + id,
    summary: cleanSummary(ticketsInfo[ticketCallId(id)][3].summary) || 'Без названия',
    verificationRequestedAt: verifyHandoffTime(ticketsInfo[changeLogCallId(id)] || [])
  }));
}

/**
 * Убирает из названия тикета ветки, кандидатские ветки, итерации и тд.
 *
 * @param {string} text - Название тикета.
 */
function cleanSummary(text) {
  return text
    .replace(/^\|(?:(?:(?![^|]*\s)[^|]*|кандидат[^|]*)\|)+\s*/i, '')
    .replace(/^(?:\{[^}]*\}\s*)+/, '')
    .trim();
}

/**
 * Идентификатор подзапроса данных тикета в мультизапросе.
 *
 * @param {number} id - Идентификатор тикета.
 */
function ticketCallId(id) {
  return id + ':ticket';
}

/**
 * Идентификатор подзапроса истории изменений в мультизапросе.
 *
 * @param {number} id - Идентификатор тикета.
 */
function changeLogCallId(id) {
  return id + ':log';
}

/**
 * Ждёт ли проверка меня хотя бы по одной ветке.
 *
 * @param {Array<import('../utils/types.js').VerificationBranch>} branches - Ветки и их состояния проверки.
 * @param {string} username - Логин пользователя Trac.
 * @returns {boolean} Есть ли у меня ожидание проверки.
 */
function isPendingVerification(branches, username) {
  return branches.some(([, verifiers]) => verifiers.some(
    ([user, status]) => user == username && status == VerificationStatus.Wait
  ));
}

/**
 * Время последней отдачи тикета в проверку, в миллисекундах.
 *
 * @param {Array<import('../utils/types.js').TicketChange>} changelog - История изменений тикета.
 * @returns {number} Время последнего перехода в статус «для проверки» или 0.
 */
function verifyHandoffTime(changelog) {
  const change = changelog.findLast(([, , field, , newValue]) => (
    field == 'status' && newValue == TicketStatus.Verify
  ));

  return change ? Date.parse(change[0].__jsonclass__[1] + 'Z') : 0;
}