// Тесты таймера колеса bloodrust.com (src/content/sites/bloodrust.com.js)
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const {parseHTML} = require('linkedom')
const {root} = require('./helpers')

const NOW = Date.parse('2026-12-15T10:00:00Z')

function functionSource(file, name) {
    const source = fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n')
    const start = source.indexOf(`function ${name}(`)
    return source.slice(start, source.indexOf('\n}\n', start) + 2)
}

// Минуты до следующего вращения или null
function readMinutes(html) {
    const {document} = parseHTML(`<html><body>${html}</body></html>`)
    const ctx = vm.createContext({document, console: {log() {}}, Date: {now: () => NOW}})
    vm.runInContext(functionSource('src/content/common/api.js', 'parseCooldown'), ctx)
    vm.runInContext(functionSource('src/content/sites/bloodrust.com.js', 'readWheelCooldown'), ctx)
    const time = ctx.readWheelCooldown()
    return time == null ? null : (time - NOW) / 60000
}

const item = text => `<span torph-item aria-hidden="true">${text}</span>`

test('обычный текст таймера', () => {
    assert.equal(readMinutes('<p class="text-muted-foreground">вращение будет доступно через 05:19:00</p>'), 320)
})

test('анимированные цифры torph не попадают в таймер', () => {
    const digits = ['0055', ':', '11998877', ':', '0011223344'].map(item).join('')
    const sr = '<span torph-sr>вращение будет доступно через 05:19:00</span>'
    assert.equal(readMinutes(`<span class="text-muted-foreground">${digits}${sr}${digits}</span>`), 320)
    const timer = `<span torph-root>${digits}<span torph-sr>05:19:00</span>${digits}</span>`
    assert.equal(readMinutes(`<p class="text-muted-foreground">вращение будет доступно через ${timer}</p>`), 320)
})

test('неправдоподобный срок и отсутствие таймера — null', () => {
    assert.equal(
        readMinutes('<p class="text-muted-foreground">вращение будет доступно через 123393053:19:00</p>'),
        null,
    )
    assert.equal(readMinutes('<p class="text-muted-foreground">вам доступно 1 вращение</p>'), null)
})
