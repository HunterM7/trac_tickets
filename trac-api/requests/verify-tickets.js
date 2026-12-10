import { TRAC_BASE_URL, TicketStatus, VerificationStatus } from '../utils/constants.js';
import { fetchTracApi } from '../utils/fetch-trac-api.js';
import { verifyTicketIds } from './verify-ticket-ids.js';

/**
 * Тикеты, ожидающие моей проверки.
 *
 * @param {string} username - Логин пользователя Trac.
 * @returns {Promise<Array<{id: number, summary: string, url: string, verificationRequestedAt: number}>>} Тикеты.
 */
export function verifyTickets(username) {
  return verifyTicketIds(username).then((ids) => {
    if (!ids.length) {
      return [];
    }

    const calls = ids.reduce((calls, id) => calls.concat(
      { id: verificationStatusCallId(id), method: 'ticket.getVerificationStatus', params: [id] },
      { id: ticketCallId(id), method: 'ticket.get', params: [id] },
      { id: changeLogCallId(id), method: 'ticket.changeLog', params: [id] }
    ), []);

    return fetchTracApi('system.multicall', calls).then((results) => {
      const resultsById = results.reduce((results, { id, result }) => ({ ...results, [id]: result }), {});

      return ids.reduce((tickets, id) => {
        const branches = resultsById[verificationStatusCallId(id)];
        const ticketData = resultsById[ticketCallId(id)];

        if (!branches || !ticketData || !isPendingVerification(branches, username)) {
          return tickets;
        }

        return tickets.concat({
          id,
          url: TRAC_BASE_URL + '/ticket/' + id,
          summary: ticketData[3].summary,
          verificationRequestedAt: verifyHandoffTime(resultsById[changeLogCallId(id)] || [])
        });
      }, []);
    });
  });
}

/**
 * Идентификатор подзапроса статусов проверки в мультизапросе.
 *
 * @param {number} id - Идентификатор тикета.
 */
function verificationStatusCallId(id) {
  return id + ':verify';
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