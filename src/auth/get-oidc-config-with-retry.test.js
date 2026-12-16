import { vi } from 'vitest'
import { getOidcConfigWithRetry } from './get-oidc-config-with-retry.js'
import { isErrorLogged } from '../server/common/helpers/logging/logged-error.js'
import {
  defraIdDiscoveryCall,
  defraIdDiscoveryDocument,
  defraIdDiscoveryUrl,
  useDefraIdNetwork
} from '../server/common/test-helpers/defra-id-network.js'
import { recordEmfDocuments } from '../server/common/test-helpers/emf-documents.js'
import {
  ECS_PLATFORM_FIELDS,
  ecsError,
  recordingLogger
} from '../server/common/test-helpers/ecs-log-lines.js'

const timedOut = () =>
  Object.assign(new Error('connect ETIMEDOUT 127.0.0.1:3007'), {
    code: 'ETIMEDOUT'
  })

describe('getOidcConfigWithRetry', () => {
  const failedDiscoveryCall = { ...defraIdDiscoveryCall, failure: 1 }
  const successfulDiscoveryCall = { ...defraIdDiscoveryCall, failure: 0 }

  const {
    failEveryDiscoveryAttempt,
    interceptDiscovery,
    serveDiscovery,
    stepThroughDiscoveryRetries
  } = useDefraIdNetwork()
  const emf = recordEmfDocuments()
  let logger

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    logger = recordingLogger()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test('returns the discovery document without retrying when the first call succeeds', async () => {
    serveDiscovery()

    await expect(getOidcConfigWithRetry(logger)).resolves.toEqual(
      defraIdDiscoveryDocument
    )

    expect(logger.entries).toEqual([])
    await vi.waitFor(() =>
      expect(emf.externalCalls()).toEqual([successfulDiscoveryCall])
    )
  })

  test('retries 1s after a timeout, returns the document once the provider answers, and records a failed then a successful defra-id openid-configuration call', async () => {
    interceptDiscovery().replyWithError(timedOut())
    serveDiscovery()

    const result = getOidcConfigWithRetry(logger)
    await stepThroughDiscoveryRetries([1000])

    await expect(result).resolves.toEqual(defraIdDiscoveryDocument)
    expect(logger.entries).toEqual([
      {
        ...ECS_PLATFORM_FIELDS,
        'log.level': 'warn',
        message: 'OIDC discovery failed, retrying',
        tenant: { message: 'attempt 1' },
        url: { full: defraIdDiscoveryUrl },
        error: {
          type: 'Error',
          message: 'Client request error: connect ETIMEDOUT 127.0.0.1:3007',
          code: 'ETIMEDOUT',
          stack_trace: expect.stringMatching(/^Error: connect ETIMEDOUT/)
        }
      }
    ])
    await vi.waitFor(() =>
      expect(emf.externalCalls()).toEqual([
        failedDiscoveryCall,
        successfulDiscoveryCall
      ])
    )
  })

  test('gives up only after the full 1s, 2s and 4s backoff, logs the discovery URL and final attempt, throws an error, and records four failed defra-id openid-configuration calls, marked as logged', async () => {
    failEveryDiscoveryAttempt(timedOut)

    const result = getOidcConfigWithRetry(logger).catch((error) => error)
    await stepThroughDiscoveryRetries([1000, 2000, 4000])
    const error = await result

    expect(error.message).toBe('OIDC discovery failed')
    expect(error.cause.code).toBe('ETIMEDOUT')
    expect(isErrorLogged(error)).toBe(true)
    expect(
      logger.entries.map(({ 'log.level': level, message, tenant, url }) => [
        level,
        message,
        tenant,
        url
      ])
    ).toEqual([
      [
        'warn',
        'OIDC discovery failed, retrying',
        { message: 'attempt 1' },
        { full: defraIdDiscoveryUrl }
      ],
      [
        'warn',
        'OIDC discovery failed, retrying',
        { message: 'attempt 2' },
        { full: defraIdDiscoveryUrl }
      ],
      [
        'warn',
        'OIDC discovery failed, retrying',
        { message: 'attempt 3' },
        { full: defraIdDiscoveryUrl }
      ],
      [
        'error',
        'OIDC discovery failed',
        { message: 'attempt 4' },
        { full: defraIdDiscoveryUrl }
      ]
    ])
    expect(logger.entries[3]).toEqual({
      ...ECS_PLATFORM_FIELDS,
      'log.level': 'error',
      message: 'OIDC discovery failed',
      tenant: { message: 'attempt 4' },
      url: { full: defraIdDiscoveryUrl },
      error: ecsError(
        Object.assign(
          new Error('Client request error: connect ETIMEDOUT 127.0.0.1:3007'),
          { code: 'ETIMEDOUT' }
        )
      )
    })
    await vi.waitFor(() =>
      expect(emf.externalCalls()).toEqual(Array(4).fill(failedDiscoveryCall))
    )
  })
})
