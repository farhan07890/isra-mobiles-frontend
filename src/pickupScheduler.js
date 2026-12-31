import {
  formatPickupDateDisplay,
  formatPickupTime12h,
  getShopDateTimeParts,
} from './checkoutHelpers.js'

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

const WEEKDAY_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

const HOUR_DIAL_VALUES = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
const MINUTE_DIAL_VALUES = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]

export function toIsoDate(year, monthIndex, day) {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export function buildCalendarMonthGrid(year, monthIndex, todayIso) {
  const firstDayWeekday = new Date(year, monthIndex, 1).getDay()
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate()
  const cells = []

  for (let i = 0; i < firstDayWeekday; i += 1) {
    cells.push({ empty: true })
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const iso = toIsoDate(year, monthIndex, day)
    cells.push({
      empty: false,
      day,
      iso,
      isToday: iso === todayIso,
      isDisabled: Boolean(todayIso && iso < todayIso),
    })
  }

  return cells
}

export function convert12hTo24h(hour12, minute, period) {
  const h = Number(hour12)
  const m = Number(minute)
  if (!Number.isInteger(h) || h < 1 || h > 12) return ''
  if (!Number.isInteger(m) || m < 0 || m > 59) return ''
  const normPeriod = String(period || 'AM').toUpperCase() === 'PM' ? 'PM' : 'AM'

  let hour24 = h % 12
  if (normPeriod === 'PM') {
    hour24 += 12
  }
  return `${String(hour24).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function parse24hTo12h(timeValue) {
  if (!timeValue || !/^\d{2}:\d{2}/.test(String(timeValue))) {
    return null
  }
  const [hStr, mStr] = String(timeValue).split(':')
  const h24 = Number.parseInt(hStr, 10)
  const m = Number.parseInt(mStr, 10)
  if (Number.isNaN(h24) || Number.isNaN(m)) return null
  return {
    hour12: h24 % 12 || 12,
    minute: m,
    period: h24 >= 12 ? 'PM' : 'AM',
  }
}

export function getClockDialItems(mode = 'hour') {
  const source = mode === 'minute' ? MINUTE_DIAL_VALUES : HOUR_DIAL_VALUES
  return source.map((value, index) => {
    const angleDeg = index * 30
    const rad = (angleDeg * Math.PI) / 180
    const radiusPct = 39
    const xPct = 50 + radiusPct * Math.sin(rad)
    const yPct = 50 - radiusPct * Math.cos(rad)
    return {
      value,
      label: mode === 'minute' ? String(value).padStart(2, '0') : String(value),
      angleDeg,
      xPct: Number(xPct.toFixed(2)),
      yPct: Number(yPct.toFixed(2)),
    }
  })
}

export function mountPickupCalendarWidget(container, hiddenInput, onDateSelected) {
  if (!container || !hiddenInput) return null

  const shopNow = getShopDateTimeParts(new Date())
  const todayIso = shopNow.isoDate
  const minYear = shopNow.year
  const minMonth = shopNow.monthIndex
  const maxDate = new Date(minYear, minMonth + 6, 1)
  const maxYear = maxDate.getFullYear()
  const maxMonth = maxDate.getMonth()

  const state = {
    viewYear: minYear,
    viewMonth: minMonth,
    selectedIso: hiddenInput.value || '',
  }

  function render() {
    const isAtMinMonth =
      state.viewYear < minYear ||
      (state.viewYear === minYear && state.viewMonth <= minMonth)
    const isAtMaxMonth =
      state.viewYear > maxYear ||
      (state.viewYear === maxYear && state.viewMonth >= maxMonth)

    const cells = buildCalendarMonthGrid(state.viewYear, state.viewMonth, todayIso)
    const formattedSelected = formatPickupDateDisplay(state.selectedIso)

    container.replaceChildren()

    const header = document.createElement('div')
    header.className = 'pickup-cal-header'

    const prevBtn = document.createElement('button')
    prevBtn.type = 'button'
    prevBtn.className = 'pickup-cal-nav-btn'
    prevBtn.setAttribute('aria-label', 'Previous month')
    prevBtn.textContent = '‹'
    prevBtn.disabled = isAtMinMonth
    prevBtn.addEventListener('click', () => {
      if (isAtMinMonth) return
      if (state.viewMonth === 0) {
        state.viewYear -= 1
        state.viewMonth = 11
      } else {
        state.viewMonth -= 1
      }
      render()
    })

    const monthLabel = document.createElement('strong')
    monthLabel.className = 'pickup-cal-month-title'
    monthLabel.textContent = `${MONTH_NAMES[state.viewMonth]} ${state.viewYear}`

    const nextBtn = document.createElement('button')
    nextBtn.type = 'button'
    nextBtn.className = 'pickup-cal-nav-btn'
    nextBtn.setAttribute('aria-label', 'Next month')
    nextBtn.textContent = '›'
    nextBtn.disabled = isAtMaxMonth
    nextBtn.addEventListener('click', () => {
      if (isAtMaxMonth) return
      if (state.viewMonth === 11) {
        state.viewYear += 1
        state.viewMonth = 0
      } else {
        state.viewMonth += 1
      }
      render()
    })

    header.append(prevBtn, monthLabel, nextBtn)

    const weekdaysRow = document.createElement('div')
    weekdaysRow.className = 'pickup-cal-weekdays'
    WEEKDAY_LABELS.forEach((dayName) => {
      const span = document.createElement('span')
      span.textContent = dayName
      weekdaysRow.append(span)
    })

    const grid = document.createElement('div')
    grid.className = 'pickup-cal-grid'
    grid.setAttribute('role', 'grid')
    grid.setAttribute('aria-label', `${MONTH_NAMES[state.viewMonth]} ${state.viewYear}`)

    cells.forEach((cell) => {
      if (cell.empty) {
        const spacer = document.createElement('span')
        spacer.className = 'pickup-cal-spacer'
        spacer.setAttribute('aria-hidden', 'true')
        grid.append(spacer)
        return
      }

      const dayBtn = document.createElement('button')
      dayBtn.type = 'button'
      dayBtn.className = 'pickup-cal-day'
      dayBtn.dataset.date = cell.iso
      dayBtn.textContent = String(cell.day)
      dayBtn.disabled = cell.isDisabled
      if (cell.isToday) {
        dayBtn.classList.add('is-today')
      }
      if (cell.iso === state.selectedIso) {
        dayBtn.classList.add('is-selected')
        dayBtn.setAttribute('aria-pressed', 'true')
      } else {
        dayBtn.setAttribute('aria-pressed', 'false')
      }

      dayBtn.addEventListener('click', () => {
        if (cell.isDisabled) return
        state.selectedIso = cell.iso
        hiddenInput.value = cell.iso
        render()
        if (typeof onDateSelected === 'function') {
          onDateSelected(cell.iso)
        }
      })

      grid.append(dayBtn)
    })

    const footer = document.createElement('div')
    footer.className = 'pickup-widget-summary'
    footer.textContent = formattedSelected
      ? `Selected Date: ${formattedSelected}`
      : 'Tap a date on the calendar'

    container.append(header, weekdaysRow, grid, footer)
  }

  render()
  return {
    getValue: () => state.selectedIso,
    render,
  }
}

export function mountPickupClockWidget(container, hiddenInput, onTimeSelected) {
  if (!container || !hiddenInput) return null

  const initialParsed = parse24hTo12h(hiddenInput.value)
  const state = {
    mode: 'hour',
    hour12: initialParsed ? initialParsed.hour12 : null,
    minute: initialParsed ? initialParsed.minute : 0,
    period: initialParsed ? initialParsed.period : 'PM',
    hasSelection: Boolean(initialParsed),
  }

  function syncHiddenValue() {
    if (!state.hasSelection || state.hour12 === null) {
      hiddenInput.value = ''
      return ''
    }
    const time24 = convert12hTo24h(state.hour12, state.minute, state.period)
    hiddenInput.value = time24
    return time24
  }

  function render() {
    const time24 = syncHiddenValue()
    const formatted = formatPickupTime12h(time24)

    container.replaceChildren()

    // Top digital readout bar + AM/PM switch
    const readoutBar = document.createElement('div')
    readoutBar.className = 'pickup-clock-readout'

    const timeParts = document.createElement('div')
    timeParts.className = 'pickup-clock-digits'

    const hourBtn = document.createElement('button')
    hourBtn.type = 'button'
    hourBtn.className = 'pickup-clock-digit-btn'
    if (state.mode === 'hour') hourBtn.classList.add('is-active')
    hourBtn.textContent =
      state.hasSelection && state.hour12 !== null
        ? String(state.hour12).padStart(2, '0')
        : '--'
    hourBtn.setAttribute('aria-label', 'Select hour on clock')
    hourBtn.addEventListener('click', () => {
      state.mode = 'hour'
      render()
    })

    const colon = document.createElement('span')
    colon.className = 'pickup-clock-colon'
    colon.textContent = ':'

    const minBtn = document.createElement('button')
    minBtn.type = 'button'
    minBtn.className = 'pickup-clock-digit-btn'
    if (state.mode === 'minute') minBtn.classList.add('is-active')
    minBtn.textContent = state.hasSelection
      ? String(state.minute).padStart(2, '0')
      : '--'
    minBtn.setAttribute('aria-label', 'Select minutes on clock')
    minBtn.addEventListener('click', () => {
      state.mode = 'minute'
      render()
    })

    timeParts.append(hourBtn, colon, minBtn)

    const periodGroup = document.createElement('div')
    periodGroup.className = 'pickup-clock-periods'
    periodGroup.setAttribute('role', 'group')
    periodGroup.setAttribute('aria-label', 'AM or PM')

    ;['AM', 'PM'].forEach((p) => {
      const pBtn = document.createElement('button')
      pBtn.type = 'button'
      pBtn.className = 'pickup-clock-period-btn'
      if (state.period === p) pBtn.classList.add('is-active')
      pBtn.textContent = p
      pBtn.addEventListener('click', () => {
        state.period = p
        if (state.hasSelection && state.hour12 !== null) {
          const val = syncHiddenValue()
          if (typeof onTimeSelected === 'function') {
            onTimeSelected(val)
          }
        }
        render()
      })
      periodGroup.append(pBtn)
    })

    readoutBar.append(timeParts, periodGroup)

    // Analog Circular Clock Face
    const dialWrap = document.createElement('div')
    dialWrap.className = 'pickup-clock-dial-wrap'

    const dial = document.createElement('div')
    dial.className = 'pickup-clock-dial'
    dial.setAttribute(
      'aria-label',
      state.mode === 'hour' ? 'Clock hour dial' : 'Clock minute dial'
    )

    const modeHint = document.createElement('span')
    modeHint.className = 'pickup-clock-mode-label'
    modeHint.textContent = state.mode === 'hour' ? 'HR' : 'MIN'

    const centerDot = document.createElement('span')
    centerDot.className = 'pickup-clock-center-dot'
    centerDot.setAttribute('aria-hidden', 'true')

    const activeAngle =
      state.mode === 'hour'
        ? state.hour12 !== null
          ? (state.hour12 % 12) * 30
          : null
        : state.hasSelection
          ? state.minute * 6
          : null

    if (activeAngle !== null) {
      const hand = document.createElement('span')
      hand.className = 'pickup-clock-hand'
      hand.style.transform = `translate(-50%, 0) rotate(${activeAngle}deg)`
      hand.setAttribute('aria-hidden', 'true')
      dial.append(hand)
    }

    dial.append(centerDot, modeHint)

    const dialItems = getClockDialItems(state.mode)
    dialItems.forEach((item) => {
      const tickBtn = document.createElement('button')
      tickBtn.type = 'button'
      tickBtn.className = 'pickup-clock-num'
      tickBtn.style.left = `${item.xPct}%`
      tickBtn.style.top = `${item.yPct}%`
      tickBtn.textContent = item.label
      tickBtn.dataset.clockValue = String(item.value)

      const isSelected =
        state.hasSelection &&
        (state.mode === 'hour'
          ? state.hour12 === item.value
          : state.minute === item.value)
      if (isSelected) {
        tickBtn.classList.add('is-selected')
        tickBtn.setAttribute('aria-pressed', 'true')
      } else {
        tickBtn.setAttribute('aria-pressed', 'false')
      }

      tickBtn.addEventListener('click', () => {
        if (state.mode === 'hour') {
          state.hour12 = item.value
          state.hasSelection = true
          state.mode = 'minute'
        } else {
          if (state.hour12 === null) {
            state.hour12 = 12
          }
          state.minute = item.value
          state.hasSelection = true
        }
        const newVal = syncHiddenValue()
        render()
        if (typeof onTimeSelected === 'function' && newVal) {
          onTimeSelected(newVal)
        }
      })

      dial.append(tickBtn)
    })

    dialWrap.append(dial)

    const footer = document.createElement('div')
    footer.className = 'pickup-widget-summary'
    footer.textContent = formatted
      ? `Selected Timing: ${formatted}`
      : 'Tap hour & minute on the clock dial'

    container.append(readoutBar, dialWrap, footer)
  }

  render()
  return {
    getValue: () => hiddenInput.value,
    render,
  }
}
