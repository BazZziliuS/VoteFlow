// Ежедневные бонусы SideMC: https://sidemc.net/bonus
// Карточки «ВКонтакте», «Telegram» и т. п.: кнопка «Получить 10 эмеральдов», после получения она неактивна
// с текстом «Следующий через 23 ч 59 мин». Забираем все доступные карточки за один заход.
async function vote(first) {
    if (first === false) return

    // Карточки бонусов подгружает сайт — ждём их до 10 секунд
    let cards = []
    for (let i = 0; i < 20 && !cards.length; i++) {
        cards = Array.from(document.querySelectorAll('.panel')).filter(card => /Каждые\s+\d+/.test(card.innerText))
        if (!cards.length) await wait(500)
    }
    if (!cards.length) {
        if (/вход|войти|авториз/i.test(document.body.innerText) || location.pathname !== '/bonus') {
            chrome.runtime.sendMessage({message: 'Войдите в аккаунт на sidemc.net, чтобы забирать бонусы'})
        } else {
            chrome.runtime.sendMessage({errorVoteNoElement: 'Не найдены карточки бонусов'})
        }
        return
    }

    let claimed = 0
    const cooldowns = []
    const notReady = []
    for (const card of cards) {
        const title = card.innerText.trim().split('\n')[0]
        const buttons = Array.from(card.querySelectorAll('button'))
        const claimButton = buttons.find(btn => /Получить/i.test(btn.textContent))
        const timerButton = buttons.find(btn => /через/i.test(btn.textContent))

        if (claimButton && !claimButton.disabled) {
            console.log('[SideMC] Забираем бонус:', title)
            claimButton.click()
            // После получения кнопка превращается в таймер «Следующий через …»
            let next = null
            for (let i = 0; i < 20 && !next; i++) {
                await wait(500)
                next = Array.from(card.querySelectorAll('button')).find(btn => /через/i.test(btn.textContent))
            }
            if (next) {
                claimed++
                console.log('[SideMC] ✓ Получен бонус:', title, '—', next.textContent.trim())
                const nextTime = parseCooldown(next.textContent)
                if (nextTime) cooldowns.push(nextTime)
            } else {
                console.log('[SideMC] ✗ После нажатия не появился таймер:', title)
                notReady.push(title)
            }
        } else if (timerButton) {
            const nextTime = parseCooldown(timerButton.textContent)
            console.log('[SideMC] Кулдаун:', title, '—', timerButton.textContent.trim())
            if (nextTime) cooldowns.push(nextTime)
        } else {
            // Условия не выполнены: не привязан аккаунт или нет подписки
            console.log('[SideMC] Бонус недоступен (условия):', title)
            notReady.push(title)
        }
    }

    // Следующий заход — к ближайшему таймеру: у карточек кулдауны могут не совпадать
    if (claimed) {
        chrome.runtime.sendMessage({successfully: cooldowns.length ? Math.min(...cooldowns) : true})
    } else if (cooldowns.length) {
        // Все доступные бонусы уже забраны — ждём ближайший
        chrome.runtime.sendMessage({later: Math.min(...cooldowns)})
    } else {
        chrome.runtime.sendMessage({
            message: 'Бонусы недоступны: выполните условия на sidemc.net/bonus (' + notReady.join(', ') + ')',
        })
    }
}
