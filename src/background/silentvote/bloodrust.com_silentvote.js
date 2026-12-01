// noinspection ES6MissingAwait

// Промокод в посте канала: «Промокод: CODE», «Промо — CODE» или «Промик `CODE`».
// Поиск не выходит за строку; бэктики — это <code> из HTML Telegram
const BLOODRUST_PROMO_REGEX = /(?:Промокод|Промик|Промо)(?:[^\n—:`]*[—:]\s*|[^\n`]*`)([A-Za-z0-9]{4,10})(?:`|\b)/i

// HTML текста сообщения Telegram → обычный текст: <br> → перевод строки, <code>/<pre> → бэктики
function bloodrustMessageText(html) {
    return html
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/?(?:code|pre)\b[^>]*>/gi, '`')
        .replace(/<[^>]*>/g, '')
        .replace(/&nbsp;/g, ' ')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#x([\da-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
        .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
        .replace(/&amp;/g, '&')
}

// Все промокоды со страницы https://t.me/s/bloodrust: [{code, messageId}] в порядке сообщений
function extractBloodrustPromoCodes(html) {
    const found = []
    // Каждое сообщение начинается с data-post="bloodrust/ID" — делим страницу по нему
    const parts = html.split(/data-post="bloodrust\/(\d+)"/)
    for (let i = 1; i < parts.length; i += 2) {
        const messageId = parseInt(parts[i], 10)
        const textMatch = parts[i + 1].match(
            /<div[^>]*class="[^"]*\btgme_widget_message_text\b[^"]*"[^>]*>([\s\S]*?)<\/div>/,
        )
        if (!textMatch) continue
        const promoMatch = bloodrustMessageText(textMatch[1]).match(BLOODRUST_PROMO_REGEX)
        if (promoMatch) found.push({code: promoMatch[1], messageId})
    }
    return found
}

self['silentVote_bloodrust.com'] = async function (project) {
    // Only run silent vote for promo code tasks
    if (project.id !== 'promo code') {
        endVote({message: 'Silent vote только для promo code'}, null, project)
        return
    }

    // Use the same logic as bloodrust.com-promo
    console.log('[bloodrust.com-silent] Начало silent vote для promo code')

    try {
        // Step 1: Check wipe calendar
        console.log('[bloodrust.com-silent] Шаг 1: Проверка календаря вайпов')
        const wipeResponse = await fetch('https://core.bloodrust.com/public/wipe-calendar', {
            headers: {
                accept: 'application/json, text/plain, */*',
            },
            method: 'GET',
        })

        if (!wipeResponse.ok) {
            endVote({message: `Ошибка загрузки календаря вайпов: ${wipeResponse.status}`}, null, project)
            return
        }

        const wipeData = await wipeResponse.json()
        console.log(
            '[bloodrust.com-silent] Получено дней в календаре:',
            Array.isArray(wipeData) ? wipeData.length : 'не массив',
        )

        // Find wipe in next 24 hours from now
        const now = new Date()
        console.log('[bloodrust.com-silent] Текущее время:', now.toLocaleString('ru-RU'))

        let recentWipe = null
        const allWipes = []

        if (Array.isArray(wipeData)) {
            // Collect all wipes with their dates
            for (const dayData of wipeData) {
                if (!dayData.wipes || !Array.isArray(dayData.wipes) || dayData.wipes.length === 0) {
                    continue
                }

                for (const wipe of dayData.wipes) {
                    if (wipe.date) {
                        // Add 30 seconds to wipe time to ensure promo code is posted
                        const wipeDate = new Date(wipe.date + 30000)
                        if (!isNaN(wipeDate.getTime())) {
                            const hoursDiff = (now - wipeDate) / (1000 * 60 * 60)
                            allWipes.push({
                                wipe,
                                date: wipeDate,
                                hoursDiff,
                            })
                        }
                    }
                }
            }

            // Sort by date (closest first, whether past or future)
            allWipes.sort((a, b) => Math.abs(a.hoursDiff) - Math.abs(b.hoursDiff))

            console.log(`[bloodrust.com-silent] Найдено вайпов: ${allWipes.length}`)

            // Find wipe within 24 hours (past or future)
            for (const item of allWipes) {
                // Accept wipe if it happened in past 24 hours OR will happen in next 24 hours
                if (Math.abs(item.hoursDiff) <= 24) {
                    recentWipe = item.wipe
                    const isInPast = item.hoursDiff >= 0
                    const status = isInPast ? 'прошедший' : 'предстоящий'
                    console.log(`[bloodrust.com-silent] ✓ Найден ${status} вайп: ${item.date.toLocaleString('ru-RU')}`)
                    break
                }
            }
        }

        if (!recentWipe) {
            console.log('[bloodrust.com-silent] Вайпов в ближайшие 24 часа не найдено')

            // Calculate next check time: tomorrow at 00:00
            const tomorrow = new Date(now)
            tomorrow.setDate(tomorrow.getDate() + 1)
            tomorrow.setHours(0, 0, 0, 0)

            endVote({later: tomorrow.getTime()}, null, project)
            return
        }

        // Step 2: Parse Telegram channel for promo code
        console.log('[bloodrust.com-silent] Шаг 2: Парсинг Telegram канала')

        const telegramResponse = await fetch('https://t.me/s/bloodrust', {
            method: 'GET',
        })

        if (!telegramResponse.ok) {
            endVote({message: `Ошибка загрузки Telegram: ${telegramResponse.status}`}, null, project)
            return
        }

        const html = await telegramResponse.text()
        console.log('[bloodrust.com-silent] Получен HTML, длина:', html.length)

        const foundPromoCodes = extractBloodrustPromoCodes(html)
        console.log('[bloodrust.com-silent] Найдено промокодов:', foundPromoCodes.length, foundPromoCodes)

        // Самый свежий — с наибольшим ID сообщения
        let promoCode = null
        let highestMessageId = 0
        for (const {code, messageId} of foundPromoCodes) {
            if (messageId > highestMessageId) {
                highestMessageId = messageId
                promoCode = code
            }
        }
        if (promoCode) {
            console.log('[bloodrust.com-silent] ✓ Выбран самый свежий промокод:', promoCode, 'ID:', highestMessageId)
        }

        if (!promoCode) {
            console.log('[bloodrust.com-silent] Промокод не найден в HTML')
            endVote({message: 'Промокод не найден в Telegram канале @bloodrust'}, null, project)
            return
        }

        // Check if this promo code was already used
        const usedPromoCodesKey = 'bloodrust_used_promo_codes'
        let usedPromoCodes = []

        try {
            const stored = await db.get('other', usedPromoCodesKey)
            if (stored && Array.isArray(stored)) {
                usedPromoCodes = stored
            }
        } catch (e) {
            console.log('[bloodrust.com-silent] Не удалось загрузить историю промокодов')
        }

        if (usedPromoCodes.includes(promoCode)) {
            console.log('[bloodrust.com-silent] Промокод', promoCode, 'уже был использован')

            // Find next wipe date and set cooldown
            const now = new Date()
            let nextWipeTime = null

            // Look for next wipe after current time
            for (const item of allWipes) {
                // Find wipe in the future (negative hoursDiff means future)
                if (item.hoursDiff < 0) {
                    nextWipeTime = item.date.getTime()
                    console.log('[bloodrust.com-silent] Найден следующий вайп:', item.date.toLocaleString('ru-RU'))
                    break
                }
            }

            if (nextWipeTime) {
                endVote({later: nextWipeTime}, null, project)
            } else {
                // No future wipe found, check tomorrow at midnight
                const tomorrow = new Date(now)
                tomorrow.setDate(tomorrow.getDate() + 1)
                tomorrow.setHours(0, 0, 0, 0)
                console.log('[bloodrust.com-silent] Следующий вайп не найден, проверка в 00:00')
                endVote({later: tomorrow.getTime()}, null, project)
            }
            return
        }

        // Step 3: Send promo code to content script
        console.log('[bloodrust.com-silent] Промокод найден, отправка в content script:', promoCode)

        // Store promo code in silentResponseBody so content script can use it
        silentResponseBody['bloodrust.com'] = {
            promoCode: promoCode,
        }

        // Save used promo code
        usedPromoCodes.push(promoCode)
        // Keep only last 50 promo codes
        if (usedPromoCodes.length > 50) {
            usedPromoCodes = usedPromoCodes.slice(-50)
        }
        try {
            await db.put('other', usedPromoCodes, usedPromoCodesKey)
        } catch (e) {
            console.log('[bloodrust.com-silent] Не удалось сохранить промокод в историю')
        }

        endVote({silentVote: true}, null, project)
    } catch (error) {
        console.error('[bloodrust.com-silent] Критическая ошибка:', error)
        endVote({message: 'Ошибка: ' + error.message}, null, project)
    }
}
