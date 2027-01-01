// A calendar date with a year, a year and month, or a full day (CalendarDate in
// types.ts). One owner for what is a valid one: import, the data layer and the
// date fields on a form all ask here.

import type { CalendarDate } from './types'

const SHAPE = /^(\d{4})(?:-(0[1-9]|1[0-2])(?:-(\d{2}))?)?$/

/** "2027", "2027-09" or "2027-09-14", and a day that exists (no Feb 30). */
export function isCalendarDate(value: string): boolean {
  const [whole, year, month, day] = SHAPE.exec(value) ?? []
  if (whole === undefined) return false
  if (day === undefined) return true
  const date = new Date(`${year}-${month}-01T00:00:00.000Z`)
  date.setUTCMonth(date.getUTCMonth() + 1, 0) // the month's last day
  return Number(day) >= 1 && Number(day) <= date.getUTCDate()
}

/** A date as typed: the year in a box, month and day picked ("1" to "12", "1" to "31"). '' = left empty. */
export interface DateFields {
  year: string
  month: string
  day: string
}

export const EMPTY_DATE: DateFields = { year: '', month: '', day: '' }

/** A stored date as fields to edit. */
export function dateFields(date: CalendarDate | null): DateFields {
  const [year = '', month = '', day = ''] = date?.split('-') ?? []
  return { year, month: month.replace(/^0/, ''), day: day.replace(/^0/, '') }
}

/** Whether a stored draft's value really is date fields. */
export function isDateFields(value: unknown): value is DateFields {
  const v = value as DateFields | null | undefined
  return typeof v?.year === 'string' && typeof v.month === 'string' && typeof v.day === 'string'
}

/** The date in the fields (null when all are empty), or what's wrong with it. */
export function readDateFields(fields: DateFields): { date: CalendarDate | null } | { problem: string } {
  const year = fields.year.trim()
  const { month, day } = fields
  if (year === '') {
    return month === '' && day === '' ? { date: null } : { problem: 'Add the year, or clear the month and day.' }
  }
  if (!/^(19[5-9]|20\d)\d$/.test(year)) return { problem: 'The year needs four digits, from 1950 to 2099.' }
  if (month === '' && day !== '') return { problem: 'Add the month, or clear the day.' }
  const date = [year, month, day].filter((part) => part !== '').map((part) => part.padStart(2, '0')).join('-')
  return isCalendarDate(date) ? { date } : { problem: 'That month has no such day.' }
}
