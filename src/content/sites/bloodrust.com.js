// noinspection ES6MissingAwait

// Промокод от тихого режима приходит в адресе: /home#voteflow-promo=CODE. Сохраняем его сразу при внедрении
// скрипта — сайт может убрать hash или увести на вход через Steam, sessionStorage вкладки это переживёт.
// Без const на верхнем уровне: скрипт может внедряться в страницу повторно
{
    const hashCode = new URLSearchParams(location.hash.slice(1)).get('voteflow-promo')
    if (hashCode && location.hostname.endsWith('bloodrust.com')) sessionStorage.setItem('voteflow-promo', hashCode)
}

async function vote(first) {
    // Don't run on Steam domain (auth redirect)
    if (document.URL.includes('steamcommunity.com')) {
        return
    }

    // Only run on bloodrust.com domain
    if (!document.URL.includes('bloodrust.com')) {
        return
    }

    // Execute only on first run
    if (first === false) return

    if (document.URL.includes('/home')) {
        return await activatePromo()
    }

    // Wait for page to load
    await new Promise(resolve => setTimeout(resolve, 2000))

    // Find the spin button (first button with "Крутить" text)
    const spinButton = Array.from(document.querySelectorAll('button')).find(btn => btn.textContent.includes('Крутить'))

    if (!spinButton) {
        chrome.runtime.sendMessage({errorVoteNoElement: 'Spin button not found'})
        return
    }

    // Check if button is disabled (cooldown active)
    if (spinButton.disabled) {
        // Find all elements with cooldown text class
        const allMutedElements = document.querySelectorAll('.text-muted-foreground')

        // Search for element containing cooldown message
        const cooldownText = Array.from(allMutedElements).find(el =>
            el.textContent.includes('вращение будет доступно через'),
        )

        if (cooldownText) {
            const text = cooldownText.textContent.trim()

            // Extract time in format HH:MM:SS or H:MM:SS
            const timeMatch = text.match(/(\d+):(\d+):(\d+)/)

            if (timeMatch) {
                const hours = parseInt(timeMatch[1])
                const minutes = parseInt(timeMatch[2])
                const seconds = parseInt(timeMatch[3])
                const milliseconds = hours * 60 * 60 * 1000 + minutes * 60 * 1000 + seconds * 1000
                const nextVoteTime = Date.now() + milliseconds + 1 * 60 * 1000 // +1 minute buffer

                chrome.runtime.sendMessage({later: nextVoteTime})
                return
            }
        }

        // If we couldn't parse the time, set timer to 24 hours
        chrome.runtime.sendMessage({later: Date.now() + 24 * 60 * 60 * 1000})
        return
    }

    // Button is enabled - click to spin
    spinButton.click()

    // Wait for spin animation and result
    await new Promise(resolve => setTimeout(resolve, 5000))

    // Check for success - the button should be disabled again after successful spin
    if (spinButton.disabled) {
        chrome.runtime.sendMessage({successfully: true})

        // Try to get the new cooldown time after successful spin
        await new Promise(resolve => setTimeout(resolve, 1000))

        const allMutedElements = document.querySelectorAll('.text-muted-foreground')
        const cooldownText = Array.from(allMutedElements).find(el =>
            el.textContent.includes('вращение будет доступно через'),
        )

        if (cooldownText) {
            const text = cooldownText.textContent.trim()
            const timeMatch = text.match(/(\d+):(\d+):(\d+)/)

            if (timeMatch) {
                const hours = parseInt(timeMatch[1])
                const minutes = parseInt(timeMatch[2])
                const seconds = parseInt(timeMatch[3])
                const milliseconds = hours * 60 * 60 * 1000 + minutes * 60 * 1000 + seconds * 1000
                const nextVoteTime = Date.now() + milliseconds + 1 * 60 * 1000

                chrome.runtime.sendMessage({later: nextVoteTime})
            }
        }
        return
    }

    // If button is still enabled, something might have gone wrong
    chrome.runtime.sendMessage({message: 'Spin completed but status unclear'})
}

// Активация промокода из Telegram @bloodrust: баланс BC → вкладка «Промокод» → ввод → «Применить»
async function activatePromo() {
    const code = sessionStorage.getItem('voteflow-promo')
    console.log('[BloodRust Promo] Промокод:', code)
    if (!code) {
        chrome.runtime.sendMessage({
            message: 'Промокод не передан: активация работает в тихом режиме, он ищет код в Telegram @bloodrust',
        })
        return
    }

    const findButton = (text, root = document) =>
        Array.from(root.querySelectorAll('button')).find(btn => btn.textContent.includes(text) && isVisibleElement(btn))

    // Балансы в шапке — кнопки-числа, открывающие окна (data-slot="dialog-trigger"); иконки у них SVG без
    // подписей, поэтому открываем по очереди, пока не появится окно пополнения с вкладкой «Промокод»
    const findPromoTab = () =>
        Array.from(document.querySelectorAll('[role="dialog"] [role="tab"]')).find(tab =>
            tab.textContent.includes('Промокод'),
        )
    let balanceButtons = []
    for (let i = 0; i < 20 && !balanceButtons.length; i++) {
        balanceButtons = Array.from(document.querySelectorAll('button[aria-haspopup="dialog"]')).filter(
            btn => /^[\d\s.,]+$/.test(btn.textContent.trim()) && isVisibleElement(btn),
        )
        if (!balanceButtons.length) await wait(500)
    }
    if (!balanceButtons.length) {
        // Без входа кнопок баланса нет — предлагаем войти
        if (findButton('Войти')) {
            chrome.runtime.sendMessage({message: 'Войдите на bloodrust.com через Steam, чтобы активировать промокод'})
        } else {
            chrome.runtime.sendMessage({errorVoteNoElement: 'Не найдена кнопка баланса в шапке сайта'})
        }
        return
    }

    let promoTab = null
    // С конца: окно пополнения сейчас открывает последняя кнопка баланса
    for (const button of balanceButtons.reverse()) {
        button.click()
        for (let i = 0; i < 10 && !promoTab; i++) {
            await wait(300)
            promoTab = findPromoTab()
        }
        if (promoTab) break
        // Не то окно — закрываем и пробуем следующую кнопку
        document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}))
        await wait(500)
    }
    if (!promoTab) {
        chrome.runtime.sendMessage({errorVoteNoElement: 'Не найдена вкладка «Промокод» в окне баланса'})
        return
    }
    promoTab.click()
    await wait(500)

    const dialog = document.querySelector('[role="dialog"]') || document
    const input =
        dialog.querySelector('[role="tabpanel"] input[type="text"], [role="tabpanel"] input:not([type])') ||
        dialog.querySelector('input[placeholder*="AAA"]')
    if (!input) {
        chrome.runtime.sendMessage({errorVoteNoElement: 'Не найдено поле ввода промокода'})
        return
    }
    // Сайт на React: значение ставим через нативный сеттер, иначе состояние поля не обновится
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, code)
    input.dispatchEvent(new Event('input', {bubbles: true}))
    input.dispatchEvent(new Event('change', {bubbles: true}))
    await wait(500)

    const applyButton = findButton('Применить', dialog)
    if (!applyButton) {
        chrome.runtime.sendMessage({errorVoteNoElement: 'Не найдена кнопка «Применить»'})
        return
    }
    applyButton.click()
    console.log('[BloodRust Promo] Промокод отправлен, ждём ответ сайта')

    // Ответ сайта — всплывающее уведомление
    const toastSelector = '[data-sonner-toast], [role="alert"], [role="status"], [class*="toast"], [class*="Toast"]'
    for (let i = 0; i < 20; i++) {
        await wait(500)
        const texts = Array.from(document.querySelectorAll(toastSelector))
            .filter(el => isVisibleElement(el))
            .map(el => el.textContent.trim())
            .filter(Boolean)
        for (const text of texts) {
            console.log('[BloodRust Promo] Уведомление:', text)
            if (isAutomationWarning(text)) {
                chrome.runtime.sendMessage({message: text, stopVoting: true})
                return
            }
            if (/уже\s+(?:был\s+)?(?:использ|активир|примен)|already/i.test(text)) {
                // Этот код уже на аккаунте — тихий режим его запомнил и в следующий раз подождёт новый
                console.log('[BloodRust Promo] Промокод уже активирован ранее')
                chrome.runtime.sendMessage({later: Date.now() + 6 * 60 * 60 * 1000})
                return
            }
            if (/не\s*(?:найден|существ|действ)|недействит|истёк|истек|закончил|invalid|expired|ошибк/i.test(text)) {
                chrome.runtime.sendMessage({message: `Промокод ${code} не принят: ${text}`})
                return
            }
            if (/успеш|активирован|примен[её]н|получ|начисл|success/i.test(text)) {
                console.log('[BloodRust Promo] ✓ Промокод активирован:', text)
                sessionStorage.removeItem('voteflow-promo')
                chrome.runtime.sendMessage({successfully: true})
                return
            }
        }
    }
    chrome.runtime.sendMessage({message: `Промокод ${code} отправлен, но сайт не показал результат`})
}
