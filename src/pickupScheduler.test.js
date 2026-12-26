import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildCalendarMonthGrid,
  convert12hTo24h,
  getClockDialItems,
  parse24hTo12h,
} from './pickupScheduler.js'

test('buildCalendarMonthGrid lays out leading spacers, today state, and disables past dates', () => {
  const cells = buildCalendarMonthGrid(2026, 11, '2026-12-26') // December 2026 starts on Tuesday (index 2)
  assert.equal(cells[0].empty, true)
  assert.equal(cells[1].empty, true)
  assert.equal(cells[2].iso, '2026-12-01')
  assert.equal(cells[2].isDisabled, true)

  const dec26 = cells.find((c) => c.iso === '2026-12-26')
  const dec27 = cells.find((c) => c.iso === '2026-12-27')
  assert.equal(dec26.isToday, true)
  assert.equal(dec26.isDisabled, false)
  assert.equal(dec27.isToday, false)
  assert.equal(dec27.isDisabled, false)
  assert.equal(cells.filter((c) => !c.empty).length, 31)
})

test('convert12hTo24h and parse24hTo12h convert AM/PM clock values accurately', () => {
  assert.equal(convert12hTo24h(12, 0, 'AM'), '00:00')
  assert.equal(convert12hTo24h(12, 30, 'PM'), '12:30')
  assert.equal(convert12hTo24h(3, 45, 'PM'), '15:45')
  assert.equal(convert12hTo24h(9, 5, 'AM'), '09:05')

  assert.deepEqual(parse24hTo12h('15:45'), { hour12: 3, minute: 45, period: 'PM' })
  assert.deepEqual(parse24hTo12h('00:15'), { hour12: 12, minute: 15, period: 'AM' })
  assert.deepEqual(parse24hTo12h('12:00'), { hour12: 12, minute: 0, period: 'PM' })
})

test('getClockDialItems produces 12 positioned radial numbers for hour and minute dials', () => {
  const hours = getClockDialItems('hour')
  assert.equal(hours.length, 12)
  assert.equal(hours[0].label, '12')
  assert.equal(hours[0].angleDeg, 0)
  assert.equal(hours[3].label, '3')
  assert.equal(hours[3].angleDeg, 90)

  const mins = getClockDialItems('minute')
  assert.equal(mins.length, 12)
  assert.equal(mins[0].label, '00')
  assert.equal(mins[6].label, '30')
})
