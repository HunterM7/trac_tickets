import { TRAC_BASE_URL } from './constants.js';

/**
 * Запрос к API Trac.
 *
 * @param {string} method - Имя метода в API.
 * @param {Array} params - Параметры метода.
 * 
 * @returns {Promise<*>} Результат метода.
 */
export function fetchTracApi(method, params) {
  return fetch(
    TRAC_BASE_URL + '/login/jsonrpc',
    { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ method, params }), signal: AbortSignal.timeout(30000) }
  ).then((response) => {
    if (response.status == 401 || response.status == 403) {
      throw new Error('Нужно войти в Trac в браузере');
    }
    if (!response.ok) {
      throw new Error('HTTP ' + response.status);
    }
    return response.text().then((text) => {
      try {
        return JSON.parse(text);
      } catch (err) {
        return {
          error: {
            message: response.url.indexOf('/login') != -1
              ? 'Нужно войти в Trac в браузере'
              : 'Некорректный ответ Trac'
          }
        };
      }
    });
  }).then((data) => {
    if (data.error) {
      throw new Error(data.error.message);
    }
    return data.result;
  });
}
