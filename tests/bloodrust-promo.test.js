// Тесты поиска промокода в Telegram-канале @bloodrust (src/background/silentvote/bloodrust.com_silentvote.js)
const test = require('node:test')
const assert = require('node:assert/strict')
const {loadScripts} = require('./helpers')

const ctx = loadScripts(['src/background/silentvote/bloodrust.com_silentvote.js'], {self: {}})
// Массивы из vm-контекста — с чужими прототипами, сравниваем копию
const extract = html => JSON.parse(JSON.stringify(ctx.get('extractBloodrustPromoCodes')(html)))

function post(id, textHtml) {
    return (
        `<div class="tgme_widget_message_wrap js-widget_message_wrap">` +
        `<div class="tgme_widget_message text_not_supported_wrap js-widget_message" data-post="bloodrust/${id}">` +
        `<div class="tgme_widget_message_bubble">` +
        `<div class="tgme_widget_message_text js-message_text" dir="auto">${textHtml}</div>` +
        `<div class="tgme_widget_message_footer"><a href="https://t.me/bloodrust/${id}">link</a></div>` +
        `</div></div></div>`
    )
}

test('код после двоеточия или тире', () => {
    assert.deepEqual(extract(post(1, 'Вайп!<br/>Промокод: WIPE2024<br/>Удачи')), [{code: 'WIPE2024', messageId: 1}])
    assert.deepEqual(extract(post(2, '<b>Промо</b> — ABCD')), [{code: 'ABCD', messageId: 2}])
})

test('код в <code> без разделителя', () => {
    assert.deepEqual(extract(post(3, 'Держите промик <code>Blood77</code> на 3 дня')), [
        {code: 'Blood77', messageId: 3},
    ])
})

test('поиск не переходит на следующую строку', () => {
    assert.deepEqual(extract(post(4, 'Промокоды скоро будут<br/>Сервер: MAIN01')), [])
})

test('несколько сообщений — у каждого свой ID', () => {
    const html = post(10, 'Промокод: OLDCODE') + post(11, 'просто новость') + post(12, 'Промокод: `NEWCODE`')
    assert.deepEqual(extract(html), [
        {code: 'OLDCODE', messageId: 10},
        {code: 'NEWCODE', messageId: 12},
    ])
})

test('слишком короткий или длинный код не подходит', () => {
    assert.deepEqual(extract(post(5, 'Промокод: ABC')), [])
    assert.deepEqual(extract(post(6, 'Промокод: ABCDEFGHIJKLMNOP')), [])
})
