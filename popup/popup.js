let listLoading = false;
let sortOrder = 'desc';
let lastData;
let page = 1;
let pageCount = 1;

/** Сколько тикетов помещается на одну страницу списка. */
const PAGE_SIZE = 20;

const HTML_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' '
};

function decodeHtmlEntities(text) {
  return (text || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, function (match, entity) {
    if (entity.charAt(0) === '#') {
      const code = entity.charAt(1).toLowerCase() === 'x'
        ? parseInt(entity.slice(2), 16)
        : parseInt(entity.slice(1), 10);
      if (!isFinite(code) || code < 0 || code > 0x10FFFF) {
        return match;
      }
      try {
        return String.fromCodePoint(code);
      } catch (err) {
        return match;
      }
    }

    const named = HTML_ENTITIES[entity.toLowerCase()];
    return named !== undefined ? named : match;
  });
}

function formatTime(timestamp) {
  if (!timestamp) {
    return 'никогда';
  }

  const date = new Date(timestamp);
  const now = new Date();
  const dateDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  const time = date.toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit'
  });

  if (dateDay.getTime() === today.getTime()) {
    return 'сегодня в ' + time;
  }
  if (dateDay.getTime() === yesterday.getTime()) {
    return 'вчера в ' + time;
  }

  const dateStr = date.toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });
  return dateStr + ' в ' + time;
}

function isAuthError(message) {
  const text = message || '';
  return text.indexOf('401') !== -1 ||
    text.indexOf('403') !== -1 ||
    /нужно войти/i.test(text) ||
    /откройте trac/i.test(text) ||
    /authorization required/i.test(text);
}

function needsAuthScreen(data) {
  return !data.username || !!data.pendingAuthRetry || isAuthError(data.error);
}

function setAuthScreen(data) {
  const show = needsAuthScreen(data);
  document.body.classList.toggle('popup--auth-required', show);

  if (!show) {
    return;
  }

  const authText = document.getElementById('auth-text');
  if (!data.username) {
    authText.textContent = 'Откройте Trac в браузере, чтобы расширение определило ваш логин и загрузило список тикетов.';
  } else {
    authText.textContent = 'Войдите в Trac в браузере. После авторизации список тикетов загрузится автоматически.';
  }
}

function setStatus(text) {
  const node = document.getElementById('status');
  node.textContent = text;
  node.className = 'popup__status';
  if (text) {
    node.classList.add('popup__status--visible', 'popup__status--error');
  }
}

function setLoading(loading) {
  listLoading = loading;

  const listWrap = document.getElementById('list-wrap');
  const empty = document.getElementById('empty');

  document.getElementById('refresh').disabled = loading;
  document.getElementById('sort').disabled = loading;
  document.getElementById('pagination').classList.toggle('popup__pagination--hidden', loading || pageCount < 2);

  if (loading) {
    setStatus('');
    listWrap.classList.add('popup__list-wrap--visible', 'popup__list-wrap--loading');
    empty.classList.remove('popup__empty--visible');
    return;
  }

  listWrap.classList.remove('popup__list-wrap--loading');
}

function setTitle(count) {
  document.getElementById('title').textContent = 'Тикеты на проверку (' + count + ')';
}

function render(data) {
  lastData = data;
  setAuthScreen(data);

  if (needsAuthScreen(data)) {
    setLoading(false);
    setStatus('');
    return;
  }

  const meta = document.getElementById('meta');
  const user = document.getElementById('user');
  const list = document.getElementById('tickets');
  const listWrap = document.getElementById('list-wrap');
  const empty = document.getElementById('empty');
  const openQuery = document.getElementById('open-query');
  const autoRefresh = document.getElementById('auto-refresh');
  const tickets = (data.tickets || []).slice().sort((a, b) => sortOrder == 'desc'
    ? b.verificationRequestedAt - a.verificationRequestedAt
    : a.verificationRequestedAt - b.verificationRequestedAt
  );
  pageCount = Math.max(1, Math.ceil(tickets.length / PAGE_SIZE));
  page = Math.min(Math.max(data.page, 1), pageCount);

  autoRefresh.checked = data.autoRefreshEnabled != false;
  document.getElementById('sort-icon').src = sortOrder == 'desc' ? 'icons/sort-desc.svg' : 'icons/sort-asc.svg';
  document.getElementById('sort').title = sortOrder == 'desc' ? 'Сначала свежие' : 'Сначала старые';
  document.querySelectorAll('.popup__sort-option').forEach(function (option) {
    option.classList.toggle('popup__sort-option--active', option.dataset.sort == sortOrder);
  });
  user.textContent = data.username;
  user.classList.remove('popup__user--hidden');
  meta.textContent = 'Обновлено ' + formatTime(data.lastUpdated);
  openQuery.href = 'https://trac.consultant.ru/query?' + [
    'status=' + encodeURIComponent('для проверки'),
    'custom_field_order2=~' + encodeURIComponent(data.username),
    'or',
    'custom_field_order2=',
    'reporter=~' + encodeURIComponent(data.username),
    'status=' + encodeURIComponent('для проверки'),
    'CP_vrfstatus=',
    'CP_vrfstatus_not='
  ].join('&');
  openQuery.classList.remove('popup__button--hidden');

  list.innerHTML = '';

  const pageTickets = tickets.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  pageTickets.forEach(function (ticket) {
    const item = document.createElement('a');
    item.className = 'popup__ticket';
    if (ticket.new) {
      item.classList.add('popup__ticket--new');

      let hoverTimer = null;
      item.addEventListener('mouseenter', function () {
        hoverTimer = setTimeout(function () {
          hoverTimer = null;
          item.classList.add('popup__ticket--new-hide');
          setTimeout(() => {
            ticket.new = false;
            chrome.storage.local.set({ tickets: lastData.tickets });
            item.classList.remove('popup__ticket--new', 'popup__ticket--new-hide');
          }, 300);
        }, 400);
      });
      item.addEventListener('mouseleave', function () {
        if (hoverTimer) {
          clearTimeout(hoverTimer);
          hoverTimer = null;
        }
      });
    }
    item.href = ticket.url;
    item.target = '_blank';
    item.rel = 'noopener';

    const id = document.createElement('span');
    id.className = 'popup__ticket-id';
    id.textContent = '#' + ticket.id;

    const summary = document.createElement('span');
    summary.className = 'popup__ticket-summary';
    summary.textContent = decodeHtmlEntities(ticket.summary) || 'Без названия';

    // Клик левой кнопкой мышки с `ctrl` или `cmd`.
    item.addEventListener('click', function (event) {
      if (!event.ctrlKey && !event.metaKey) {
        return;
      }
      event.preventDefault();
      chrome.tabs.create({ url: ticket.url, active: false });
    });

    // Клик средней кнопкой мышки.
    item.addEventListener('auxclick', function (event) {
      if (event.button != 1) {
        return;
      }
      event.preventDefault();
      chrome.tabs.create({ url: ticket.url, active: false });
    });

    item.appendChild(id);
    item.appendChild(summary);
    list.appendChild(item);
  });

  setTitle(tickets.length);
  updatePagination();

  if (listLoading) {
    setLoading(true);
    return;
  }

  setStatus(data.error || '');

  const hasTickets = tickets.length > 0;
  listWrap.classList.toggle('popup__list-wrap--visible', hasTickets);
  empty.classList.toggle('popup__empty--visible', !hasTickets);
}

/** Обновляет вид блока пагинации. */
function updatePagination() {
  const input = document.getElementById('page-input');

  document.getElementById('pagination').classList.toggle('popup__pagination--hidden', pageCount < 2);
  if (document.activeElement != input) {
    input.value = page;
  }
  document.getElementById('page-first').disabled = page == 1;
  document.getElementById('page-prev').disabled = page == 1;
  document.getElementById('page-next').disabled = page == pageCount;
  document.getElementById('page-last').disabled = page == pageCount;
}


function loadState() {
  chrome.runtime.sendMessage({ type: 'getTickets' }, render);
}

// Кнопка «Обновить»: всегда грузит список из Trac, без проверки интервала.
document.getElementById('refresh').addEventListener('click', function () {
  let refreshTimeout = null;

  function finishRefresh(errorText) {
    if (refreshTimeout) {
      clearTimeout(refreshTimeout);
      refreshTimeout = null;
    }
    setLoading(false);
    chrome.runtime.sendMessage({ type: 'getTickets' }, function (state) {
      render(state);
      if (errorText) {
        setStatus(errorText);
      }
    });
  }

  setLoading(true);

  refreshTimeout = setTimeout(function () {
    finishRefresh('Превышено время ожидания ответа Trac');
  }, 45000);

  chrome.runtime.sendMessage({ type: 'refreshTickets' }, function () {
    if (chrome.runtime.lastError) {
      finishRefresh('Не удалось связаться с расширением');
      return;
    }
    finishRefresh();
  });
});

/** Открытие попапа: кеш сразу, загрузка из Trac если вышел интервал. */
function initPopup() {
  chrome.runtime.sendMessage({ type: 'getTickets' }, function (data) {
    sortOrder = data.sort == 'asc' ? 'asc' : 'desc';

    if (needsAuthScreen(data)) {
      render(data);
      return;
    }

    if (!data.willRefresh) {
      render(data);
      return;
    }

    // listLoading до запроса, иначе быстрый fail успеет мимо onChanged.
    setLoading(true);
    render(data);

    chrome.runtime.sendMessage({ type: 'refreshTickets' }, function () {
      setLoading(false);
      loadState();
    });
  });
}

/** Показывает или прячет меню сортировки. */
function updateSortMenu(open) {
  document.getElementById('sort-menu').classList.toggle('popup__sort-menu--visible', open);
}

document.getElementById('sort').addEventListener('click', function () {
  updateSortMenu(!document.getElementById('sort-menu').classList.contains('popup__sort-menu--visible'));
});

document.getElementById('sort-menu').addEventListener('click', function (event) {
  const option = event.target.closest('.popup__sort-option');
  if (!option) {
    return;
  }

  sortOrder = option.dataset.sort;
  chrome.storage.local.set({ sort: sortOrder });
  updateSortMenu(false);
  if (lastData) {
    render(lastData);
  }
});

document.addEventListener('click', function (event) {
  if (!event.target.closest('.popup__sort')) {
    updateSortMenu(false);
  }
});

document.addEventListener('keydown', function (event) {
  if (event.key == 'Escape') {
    updateSortMenu(false);
  }
});

/**
 * Переходит на указанную страницу списка.
 *
 * @param {number} number - Номер страницы.
 */
function updatePage(number) {
  page = Math.min(Math.max(number, 1), pageCount);
  lastData.page = page;
  chrome.storage.local.set({ page });
  render(lastData);
}


document.getElementById('page-first').addEventListener('click', () => updatePage(1));

document.getElementById('page-prev').addEventListener('click', () => updatePage(page - 1));

document.getElementById('page-next').addEventListener('click', () => updatePage(page + 1));

document.getElementById('page-last').addEventListener('click', () => updatePage(pageCount));

document.getElementById('page-input').addEventListener('focus', function (event) {
  event.target.select();
});

document.getElementById('page-input').addEventListener('wheel', function (event) {
  event.preventDefault();
  event.target.value = Math.min(Math.max((Number(event.target.value) || page) + (event.deltaY > 0 ? 1 : -1), 1), pageCount);
});

document.getElementById('page-input').addEventListener('input', function (event) {
  event.target.value = event.target.value.replace(/\D/g, '');
});

document.getElementById('page-input').addEventListener('keydown', function (event) {
  if (event.key != 'Enter') {
    return;
  }

  updatePage(Number(event.target.value) || 1);
});

document.getElementById('auto-refresh').addEventListener('change', function (event) {
  chrome.runtime.sendMessage({
    type: 'setAutoRefresh',
    enabled: event.target.checked
  });
});

initPopup();

// Перерисовка только после загрузки, которую запросил сам попап (не из фонового таймера).
chrome.storage.onChanged.addListener(function (changes, area) {
  if (area !== 'local' || !listLoading) {
    return;
  }
  if (!changes.tickets && !changes.error && !changes.lastUpdated && !changes.pendingAuthRetry) {
    return;
  }
  setLoading(false);
  loadState();
});
