import { TicketStatus } from '../utils/constants.js';
import { fetchTracApi } from '../utils/fetch-trac-api.js';

/**
 * Собирает список номеров тикетов, ожидающих проверки пользователем.
 *
 * Ветка 1: статус тикета «для проверки» и я в проверяющих.
 * Ветка 2: статус тикета «для проверки», проверяющих нет и я автор.
 *
 * @param {string} username - Логин пользователя Trac.
 * 
 * @returns {Promise<Array<number>>} Номера тикетов.
 */
export function verifyTicketIds(username) {
  const query = [
    'status=' + TicketStatus.Verify,
    'custom_field_order2=~' + username,
    'or',
    'status=' + TicketStatus.Verify,
    'custom_field_order2=',
    'reporter=~' + username,
    'max=0' // Все результаты без постраничного вывода.
  ].join('&');

  return fetchTracApi('ticket.query', [query]);
}
