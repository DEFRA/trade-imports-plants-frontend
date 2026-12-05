import { describe, expect, test } from 'vitest'

import { createLoggerWriting } from './logger.js'
import {
  recordRequestLogFields,
  requestLogFieldsOf
} from './request-log-fields.js'

describe('#requestLogFields', () => {
  test('Should give back the fields recorded for a logger', () => {
    const logger = createLoggerWriting(() => {}, { enabled: true }).child({})
    const fields = { url: { path: '/page' } }
    recordRequestLogFields(logger, fields)

    expect(requestLogFieldsOf(logger)).toBe(fields)
  })

  test('Should give nothing for a logger with no recorded fields', () => {
    expect(requestLogFieldsOf({})).toEqual({})
  })

  test('Should keep each logger its own fields', () => {
    const first = createLoggerWriting(() => {}, { enabled: true }).child({})
    const second = createLoggerWriting(() => {}, { enabled: true }).child({})
    recordRequestLogFields(first, { url: { path: '/first' } })
    recordRequestLogFields(second, { url: { path: '/second' } })

    expect(requestLogFieldsOf(first)).toEqual({ url: { path: '/first' } })
    expect(requestLogFieldsOf(second)).toEqual({ url: { path: '/second' } })
  })
})
