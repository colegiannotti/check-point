import { describe, expect, it } from 'vitest'
import { isCalendarDate, readDateFields } from './calendarDate'

describe('isCalendarDate', () => {
  it('takes a year, a month or a day', () => {
    for (const ok of ['2027', '2027-09', '2027-09-14', '2028-02-29', '2027-12-31']) expect(isCalendarDate(ok), ok).toBe(true)
  })
  it('refuses other shapes and days that do not exist', () => {
    for (const bad of ['', '27', '2027-9', '2027-13', '2027-00', '2027-02-29', '2027-04-31', '2027-04-00', '2027-09-14T00'])
      expect(isCalendarDate(bad), bad).toBe(false)
  })
})

describe('readDateFields', () => {
  const read = (year: string, month = '', day = '') => readDateFields({ year, month, day })
  it('reads as much of the date as I know', () => {
    expect(read('')).toEqual({ date: null })
    expect(read(' 2027 ')).toEqual({ date: '2027' })
    expect(read('2027', '9')).toEqual({ date: '2027-09' })
    expect(read('2027', '9', '4')).toEqual({ date: '2027-09-04' })
  })
  it('says what is wrong instead of guessing', () => {
    expect(read('', '9')).toEqual({ problem: expect.stringMatching(/Add the year/) })
    for (const year of ['27', '20277', '1027', 'soon']) expect(read(year)).toEqual({ problem: expect.stringMatching(/four digits/) })
    expect(read('2027', '', '4')).toEqual({ problem: expect.stringMatching(/Add the month/) })
    expect(read('2027', '2', '30')).toEqual({ problem: expect.stringMatching(/no such day/) })
  })
})
