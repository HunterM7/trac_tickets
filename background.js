import { verifyTickets } from './trac-api/index.js';

const REFRESH_ALARM = 'refreshVerifyTickets';
/** Минимальный интервал между успешными загрузками списка тикетов. */
const REFRESH_INTERVAL_MS = 4 * 60 * 60 * 1000;
/** Как часто будильник проверяет, не пора ли обновить список. */
const REFRESH_CHECK_MINUTES = 60;

/*
 * Когда загружаем список тикетов из Trac:
 *
 * 1. Фоновый будильник — раз в REFRESH_CHECK_MINUTES минут, если с lastUpdated
 *    прошло не меньше REFRESH_INTERVAL_MS и включено автообновление.
 * 2. Открытие попапа — getTickets.willRefresh и refreshTickets, те же условия
 *    по lastUpdated.
 * 3. Кнопка «Обновить» в попапе — всегда, без проверки интервала.
 * 4. Заход на страницу Trac — content-script шлёт tracReady; грузим список,
 *    если сменился логин, протух lastUpdated, нужна повторная авторизация
 *    или включено автообновление по этим условиям.
 * 5. Старт расширения / браузера — initExtension вызывает maybeAutoRefresh.
 *
 * Пока попап открыт, фоновая запись в storage сама список на экране не меняет:
 * попап перерисовывается только после загрузки, которую он сам запросил.
 */

function isAuthError(message) {
  const text = message || '';
  return text.indexOf('401') !== -1 ||
    text.indexOf('403') !== -1 ||
    /нужно войти/i.test(text) ||
    /authorization required/i.test(text);
}

function updateBadge(count) {
  chrome.action.setBadgeText({ text: count > 0 ? String(count) : '' });
  chrome.action.setBadgeBackgroundColor({ color: '#d32f2f' });
  chrome.action.setTitle({
    title: count > 0
      ? 'Тикетов на проверку: ' + count
      : 'Нет тикетов на проверку'
  });
}

function saveState(data, callback) {
  chrome.storage.local.set(data, callback);
}

function saveTicketsSuccess(tickets, callback) {
  chrome.storage.local.get(['tickets'], (stored) => {
    const known = (stored.tickets || []).reduce((known, { id }) => ({ ...known, [id]: true }), {});
    const markedTickets = tickets.map((ticket) => ({ ...ticket, new: !known[ticket.id] }));

    saveState({
      tickets: markedTickets,
      page: 1,
      lastUpdated: Date.now(),
      error: '',
      pendingAuthRetry: false
    }, () => {
      updateBadge(markedTickets.length);
      if (callback) {
        callback({ tickets: markedTickets, error: '' });
      }
    });
  });
}

function saveAuthError(username, message, callback) {
  const errorText = 'Нужно войти в Trac в браузере';

  chrome.storage.local.get(['lastUpdated', 'tickets'], function (stored) {
    const cachedTickets = stored.tickets || [];
    saveState({
      username: username,
      tickets: cachedTickets,
      lastUpdated: stored.lastUpdated || 0,
      error: errorText,
      pendingAuthRetry: true
    }, function () {
      updateBadge(cachedTickets.length);
      if (callback) {
        callback({ tickets: cachedTickets, error: errorText });
      }
    });
  });
}

function refreshTickets(username, callback) {
  if (!username) {
    saveState({
      username: '',
      tickets: [],
      lastUpdated: Date.now(),
      error: 'Откройте Trac, чтобы расширение узнало ваш логин'
    }, function () {
      updateBadge(0);
      if (callback) {
        callback({ tickets: [], error: 'Откройте Trac, чтобы расширение узнало ваш логин' });
      }
    });
    return;
  }

  verifyTickets(username).then(function (tickets) {
    saveTicketsSuccess(tickets, callback);
  }).catch(function (err) {
    const raw = err && err.message ? err.message : String(err);

    if (!isAuthError(raw)) {
      const message = 'Не удалось загрузить список тикетов.';
      chrome.storage.local.get(['lastUpdated', 'tickets'], function (stored) {
        const cachedTickets = stored.tickets || [];
        saveState({
          username: username,
          tickets: cachedTickets,
          lastUpdated: stored.lastUpdated || 0,
          error: message,
          pendingAuthRetry: false
        }, function () {
          updateBadge(cachedTickets.length);
          if (callback) {
            callback({ tickets: cachedTickets, error: message });
          }
        });
      });
      return;
    }

    saveAuthError(username, raw, callback);
  });
}

/**
 * Нужно ли грузить список: данных ещё не было или вышел интервал.
 *
 * @param {number} lastUpdated - Время последней успешной загрузки.
 */
function shouldAutoRefresh(lastUpdated) {
  return !lastUpdated || (Date.now() - lastUpdated >= REFRESH_INTERVAL_MS);
}

function restoreBadgeFromStorage() {
  chrome.storage.local.get(['tickets'], function (data) {
    updateBadge((data.tickets || []).length);
  });
}

/**
 * Фоновая или попап-загрузка по интервалу, если автообновление включено.
 *
 * @param {string} username - Логин пользователя Trac.
 * @param {function(boolean)=} callback - После решения: false если не грузили,
 *   true после завершения загрузки.
 */
function maybeAutoRefresh(username, callback) {
  chrome.storage.local.get(['autoRefreshEnabled', 'lastUpdated'], function (data) {
    if (data.autoRefreshEnabled == false || !username || !shouldAutoRefresh(data.lastUpdated)) {
      restoreBadgeFromStorage();
      if (callback) {
        callback(false);
      }
      return;
    }

    refreshTickets(username, function () {
      if (callback) {
        callback(true);
      }
    });
  });
}

function scheduleRefresh() {
  chrome.alarms.create(REFRESH_ALARM, { periodInMinutes: REFRESH_CHECK_MINUTES });
}

function updateAlarmState(enabled) {
  if (enabled) {
    scheduleRefresh();
  } else {
    chrome.alarms.clear(REFRESH_ALARM);
  }
}

/** Старт расширения или браузера: будильник и загрузка списка при необходимости. */
function initExtension() {
  chrome.storage.local.get(['autoRefreshEnabled', 'username'], function (data) {
    const autoRefresh = data.autoRefreshEnabled !== false;
    if (data.autoRefreshEnabled === undefined) {
      chrome.storage.local.set({ autoRefreshEnabled: true });
    }
    updateAlarmState(autoRefresh);
    maybeAutoRefresh(data.username || '');
  });
}

chrome.runtime.onInstalled.addListener(initExtension);

chrome.runtime.onStartup.addListener(initExtension);

// Фоновый будильник: периодическая проверка интервала и загрузка списка.
chrome.alarms.onAlarm.addListener(function (alarm) {
  if (alarm.name === REFRESH_ALARM) {
    chrome.storage.local.get(['username'], function (data) {
      maybeAutoRefresh(data.username || '');
    });
  }
});

/**
 * Ответ на заход пользователя на Trac: сохраняет логин и при необходимости грузит список.
 *
 * @param {string} username - Логин с страницы Trac.
 * @param {function=} sendResponse - Ответ content-script.
 */
function handleTracSession(username, sendResponse) {
  chrome.storage.local.get([
    'username', 'lastUpdated', 'autoRefreshEnabled', 'pendingAuthRetry', 'error'
  ], function (data) {
    const changed = data.username != username;
    const canAutoRefresh = data.autoRefreshEnabled != false;
    const needsAuthRetry = !!data.pendingAuthRetry || isAuthError(data.error);
    const shouldRefresh = canAutoRefresh && (
      changed || shouldAutoRefresh(data.lastUpdated) || needsAuthRetry
    );

    function finish() {
      if (shouldRefresh) {
        refreshTickets(username, sendResponse);
      } else if (sendResponse) {
        sendResponse({ ok: true });
      }
    }

    if (changed) {
      chrome.storage.local.set({ username: username }, finish);
    } else {
      finish();
    }
  });
}

chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
  // Заход на Trac: сохранить логин и при необходимости загрузить список.
  if (message.type === 'tracReady' && message.username) {
    handleTracSession(message.username, sendResponse);
    return true;
  }

  // Страница тикета: у пользователя больше нет .wait — убрать из списка.
  if (message.type === 'ticketVerified' && message.ticketId) {
    chrome.storage.local.get(['tickets'], data => {
      const tickets = (data.tickets || []).filter(ticket => ticket.id != message.ticketId);
      saveState({ tickets: tickets }, () => {
        updateBadge(tickets.length);
        sendResponse({ ok: true });
      });
    });
    return true;
  }

  // Открыли страницу тикета: снять отметку new.
  if (message.type === 'ticketOpened' && message.ticketId) {
    chrome.storage.local.get(['tickets'], (data) => {
      const tickets = (data.tickets || []).map((ticket) => (
        ticket.id == message.ticketId ? Object.assign({}, ticket, { new: false }) : ticket
      ));
      saveState({ tickets }, () => sendResponse({ ok: true }));
    });
    return true;
  }

  if (message.type === 'setAutoRefresh') {
    const enabled = !!message.enabled;
    chrome.storage.local.set({ autoRefreshEnabled: enabled }, function () {
      updateAlarmState(enabled);
      sendResponse({ autoRefreshEnabled: enabled });
    });
    return true;
  }

  if (message.type === 'getTickets') {
    chrome.storage.local.get(['username', 'tickets', 'lastUpdated', 'error', 'autoRefreshEnabled', 'pendingAuthRetry', 'sort', 'page'], function (data) {
      const username = data.username || '';
      const lastUpdated = data.lastUpdated || 0;
      const autoRefreshEnabled = data.autoRefreshEnabled != false;

      sendResponse({
        username: username,
        tickets: data.tickets || [],
        lastUpdated: lastUpdated,
        error: data.error || '',
        autoRefreshEnabled: autoRefreshEnabled,
        pendingAuthRetry: !!data.pendingAuthRetry,
        sort: data.sort == 'asc' ? 'asc' : 'desc',
        page: data.page || 1,
        willRefresh: autoRefreshEnabled && !!username && shouldAutoRefresh(lastUpdated)
      });
    });
    return true;
  }

  // Кнопка «Обновить» в попапе: принудительная загрузка списка.
  if (message.type === 'refreshTickets') {
    chrome.storage.local.get(['username'], function (data) {
      refreshTickets(data.username || '', sendResponse);
    });
    return true;
  }
});
