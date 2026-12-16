import { afterEach, beforeEach } from 'vitest'

import { enterOrganisationIdForTests } from '../src/server/common/helpers/organisation-id.js'

export const TEST_ORGANISATION_ID = '5900001'

beforeEach(() => {
  enterOrganisationIdForTests(TEST_ORGANISATION_ID)
})

afterEach(() => {
  enterOrganisationIdForTests(undefined)
})
