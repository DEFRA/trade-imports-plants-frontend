import * as countries from '../../../../../../../services/countries/index.js'
import { isBlank } from '../../../../../../../lib/answered.js'
import { copyFor } from '../../../../../../../shared/copy.js'
import { copy as en } from '../copy/copy.en.js'
import { copy as cy } from '../copy/copy.cy.js'
import { copy as commoditiesEn } from '../../commodities/copy/copy.en.js'
import { copy as commoditiesCy } from '../../commodities/copy/copy.cy.js'
import {
  distinctCategoriesOf,
  linesOf,
  totalQuantity
} from '../../commodities/lines.js'

const copy = copyFor({ en, cy })
const commoditiesCopy = copyFor({ en: commoditiesEn, cy: commoditiesCy })

const row = (key, value) => ({
  key: { text: key },
  value: { text: isBlank(value) ? copy.notApplicable : String(value) }
})

const commoditySummaryLabel = (lines) =>
  distinctCategoriesOf(lines)
    .map((category) => commoditiesCopy.categoryLabels[category])
    .join(', ')

/**
 * The delete confirmation page's summary rows: the notification's reference
 * number, commodity categories, total quantity and country of origin, each
 * reading "Not applicable" where the notification carries no value.
 *
 * @param {object} journey - the notification, for its id.
 * @param {object} answers - the notification's answers.
 * @param {object} evaluation - the obligations evaluation the answers were
 * read with.
 * @returns {Promise<object[]>} the four summary rows, in order.
 */
export const deleteSummaryRows = async (journey, answers, evaluation) => {
  const lines = linesOf(answers, evaluation)
  const origin = await countries.countryDisplayLabel(answers.countryOfOrigin)

  return [
    row(copy.referenceNumberLabel, journey.journeyId),
    row(copy.commodityLabel, commoditySummaryLabel(lines)),
    row(copy.numberLabel, totalQuantity(lines)),
    row(copy.originLabel, origin)
  ]
}
