// Every en.json key (plural families as one) that inserts a value other than
// `count`, with the names it inserts (spec 0047 AC-12). Russian can't put an
// inserted name or noun inside a sentence that needs a case ending, so each of
// these is phrased as label plus value in ru.json. The native reviewer checks
// this list; placeholderMessages.test.ts fails when en.json drifts from it.

export const REVIEWED_PLACEHOLDER_MESSAGES: Readonly<Record<string, readonly string[]>> = {
  "ratings.summary": ["average"],
  "ratings.starsLabel": ["average"],
  "favorites.toggleLabel": ["name"],
  // The AI idea's garnish, label plus value in every locale (spec 0059 AC-2).
  "drinkIdeas.garnish": ["name"],
  "drinkIdeas.optionalGarnish": ["name"],
  // A batch amount in parentheses, label free in every locale (spec 0054 AC-13).
  "batch.approx": ["amount"],
  // Spec 0113: the batch labels moved into i18next (reviewed on web already)
  // and the standalone batch calculator. The new ones owe the native reviewer pass.
  "batch.partSize": ["unit"],
  "batch.percent": ["value"],
  "batch.copyLine": ["amount", "name"],
  "batchCalculator.removeRow": ["name"],
  "batchCalculator.removeEmptyRow": ["number"],
  "batchCalculator.maxRows": ["max"],
  "batchCalculator.copyHeader": ["dilution"],
  "batchCalculator.copyDilution": ["percent"],
  // Spec 0078 AC-4, AC-6: the strength estimate. Each value is an already
  // formatted number or range; ru.json keeps every one standing alone after
  // its label.
  "recipe.strength.full": ["abv", "drinks", "grams"],
  "recipe.strength.drinksOnly": ["drinks", "grams"],
  "recipe.strength.under": ["value"],
  "recipe.strength.range": ["high", "low"],
  "recipe.strength.percent": ["value"],
  // Spec 0107 AC-8: the band edges, already formatted amounts that stand alone
  // ("дешевле {{low}}", "от {{low}} до {{high}}").
  "starterKit.budgetNote": ["high", "low"],
  // Spec 0107 AC-17: label plus the localized range name ("Набор обновлён: {{range}}").
  "starterKit.kitUpdated": ["range"],
  "recipe.strength.dilutionStir": ["percent"],
  "recipe.strength.dilutionShake": ["percent"],
  "recipe.strength.standardDrink": ["grams"],
  "recipe.strength.partSize": ["ml"],
  "batch.dash": ["value"],
  "batch.drop": ["value"],
  "batch.splash": ["value"],
  // The garnish prep counts (spec 0092 AC-8).
  "batch.slice": ["value"],
  "batch.wedge": ["value"],
  "batch.twist": ["value"],
  "batch.sprig": ["value"],
  "batch.wheel": ["value"],
  // The unlock ranking's counts (spec 0070 AC-4, AC-5, AC-7): `count` picks the
  // plural form, `value` is the same number preformatted for the locale.
  "pantry.unlockCount": ["value"],
  "pantry.unlockMoreDrinks": ["value"],
  "pantry.unlockedDrinks": ["value"],
  // Spec 0093 AC-16: the hide label and the "hidden" line take the
  // ingredient's localized name, label plus value in ru (same strings as
  // web); the "Hidden (N)" toggle takes the preformatted count, and its
  // `_zero` form (no count) is the label after a failed load (AC-12).
  "pantry.unlockHide": ["name"],
  "pantry.unlockHidden": ["name"],
  "pantry.unlockHiddenToggle": ["value"],
  // The starter kit's counts (spec 0077 AC-4, AC-6, AC-7, AC-8, AC-17): same
  // pattern, `count` picks the plural form and `value` is the formatted number.
  "starterKit.baseline": ["value"],
  "starterKit.mocktailBaseline": ["value"],
  "starterKit.added": ["value"],
  "starterKit.runningTotal": ["value"],
  "starterKit.closer": ["value"],
  "starterKit.moreDrinks": ["value"],
  "starterKit.sizeValue": ["value"],
  "starterKit.sizeValueItems": ["value"],
  "starterKit.addedAll": ["value"],
  // Copied from web's reviewed batch.partSizeError; ru keeps the unit as a
  // label in parentheses, and min and max arrive preformatted (spec 0055 AC-12).
  "batch.partSizeError": ["max", "min", "unit"],
  // Copied from web's reviewed report and blocked list strings (spec 0062):
  // numbers only, or label plus value in ru.
  "comments.report.noteCounter": ["max"],
  "comments.report.errors.invalid_input": ["max"],
  "account.blocked.blockedOn": ["date"],
  "account.blocked.unblockLabel": ["name"],
  // Copied from web's reviewed submission strings (spec 0064 AC-24): ru
  // phrases each as label plus value, or numbers only.
  "recipe.submittedBy": ["name"],
  // Spec 0071 AC-13: the Share icon label; ru.json phrases it as label plus name.
  "recipe.shareLabel": ["name"],
  "submissions.ingredientName": ["number"],
  "submissions.measure": ["number"],
  "submissions.noteHint": ["max"],
  "submissions.errorTooLong": ["max"],
  "submissions.errorTooManyIngredients": ["max"],
  // Copied from web's spec 0065 strings: the 86'd heading and the allergen
  // tag are label plus value in every locale.
  "substitutes.heading": ["ingredient"],
  "substitutes.addsAllergens": ["allergens"],
  // Copied from web's reviewed party strings (spec 0072 AC-19): numbers arrive
  // preformatted, and ru phrases names as label plus value.
  "party.confirmDelete": ["name"],
  "party.drinkCount": ["value"],
  "party.forPlan": ["name"],
  "party.percent": ["value"],
  "party.planFull": ["max"],
  "party.planLimit": ["max"],
  "party.plannedTotal": ["actual", "planned"],
  "party.sent": ["value"],
  "party.servingsCount": ["value"],
  "party.servingsOverrideError": ["max"],
  // Copied from web's reviewed collection strings (spec 0073 AC-15): numbers
  // arrive preformatted, and ru phrases names as label plus value.
  "saved.drinkCount": ["value"],
  "saved.nameTooLong": ["max"],
  "saved.nameDuplicate": ["name"],
  "saved.collectionLimit": ["max"],
  "saved.renameFailed": ["name"],
  "saved.confirmDelete": ["name"],
  "saved.deleteFailed": ["name"],
  "saved.removeLabel": ["drink"],
  "saved.removeFailed": ["drink"],
  "saved.moved": ["drink", "position", "total"],
  "saved.moveFailed": ["drink"],
  "saved.reorderHandleLabel": ["drink"],
  "saved.saveToCollectionLabel": ["name"],
  "saved.updateFailed": ["name"],
  "saved.collectionFull": ["max", "name"],
  "saved.createdNotAdded": ["name"],
  // Copied from web's reviewed spec 0074 shelf scan strings: the ingredient,
  // the reset time, and the label text the model read; ru phrases each as
  // label plus value.
  "myBar.pantryCount": ["value"],
  "myBar.partyCount": ["value"],
  "myBar.shoppingCount": ["value"],
  "pantry.scan.checkboxLabel": ["ingredient"],
  "pantry.scan.limit": ["time"],
  "pantry.scan.notInCatalog": ["label"],
  // Copied from web's reviewed spec 0076 make it a mocktail strings: what
  // still has alcohol and what a swap replaces; ru phrases each as label plus
  // value ("вместо: {{original}}").
  "mocktail.stillContains": ["names"],
  "mocktail.replaces": ["ingredient"],
  "mocktail.swappedLineLabel": ["amount", "original", "swap"],
  "mocktail.swappedLineLabelNoAmount": ["original", "swap"],
  // Copied from web's spec 0079 notes and made it log strings: a drink name,
  // an entry date, or a formatted count; ru quotes the drink in «» or phrases
  // it as label plus value.
  "recipeJournal.counter": ["value"],
  "recipeJournal.differentDrinks": ["value"],
  "recipeJournal.editEntryLabel": ["date"],
  "recipeJournal.entryLimit": ["drink"],
  "recipeJournal.historyTotals": ["drinks", "makes"],
  "recipeJournal.logFailed": ["drink"],
  "recipeJournal.logLimit": ["drink"],
  "recipeJournal.madeCount": ["date", "value"],
  "recipeJournal.madeThisLabel": ["drink"],
  "recipeJournal.makes": ["value"],
  "recipeJournal.removeEntryLabel": ["date"],
  "saved.makeCount": ["value"],
  // Spec 0081 AC-2: a quiz step's accessible name, the taste then the step,
  // both standing alone as labels in every locale (same strings as web).
  "tasteProfile.stepAccessibleName": ["step", "taste"],
  // Spec 0082 AC-5, AC-17: the syrup's localized ingredient name in the
  // tracker's control labels and the banner. The banner line also takes its
  // two day counts as already pluralized parts (i18next pluralizes on count
  // only). ru.json and hi.json phrase each as label plus value.
  "homemadeSyrup.addDateLabel": ["name"],
  "homemadeSyrup.editLabel": ["name"],
  "homemadeSyrup.banner.entry": ["age", "name", "window"],
  "homemadeSyrup.banner.freshBatchLabel": ["name"],
  "homemadeSyrup.banner.removeLabel": ["name"],
  // Spec 0083: recipe and ingredient names, version names, dates, counts,
  // and line numbers in the version screens; ru.json phrases each as label
  // plus value, as on web. The riff credit too (AC-17).
  "recipeVersion.switcherLabel": ["recipe"],
  "recipeVersion.yourVersionOf": ["recipe"],
  "recipeVersion.deleteConfirm": ["name"],
  "recipeVersion.removed": ["ingredient"],
  "recipeVersion.defaultName": ["recipe"],
  "recipeVersion.basedOn": ["recipe"],
  "recipeVersion.lineNumber": ["number"],
  "recipeVersion.lineNameLabel": ["number"],
  "recipeVersion.measureLabel": ["number"],
  "recipeVersion.moveUp": ["ingredient"],
  "recipeVersion.moveDown": ["ingredient"],
  "recipeVersion.removeLine": ["ingredient"],
  "recipeVersion.tooManyLines": ["max"],
  "recipeVersion.recipeCap": ["recipe"],
  "recipeVersion.defaultMocktailName": ["recipe"],
  "recipeVersion.versionCount": ["value"],
  "recipeVersion.originalUnavailable": ["recipe"],
  "recipeVersion.updatedOn": ["date"],
  "recipeVersion.basedOnUnavailable": ["recipe"],
  "recipeVersion.saveSwapAsVersionLabel": ["ingredient"],
  "recipe.riffOn": ["recipe"],
  // Spec 0084 AC-15: a glossary term's hint; ru.json phrases it as label
  // plus term ("Показывает значение: {{term}}").
  "glossary.termHint": ["term"],
  // Spec 0103 guided make it mode: label plus value where Russian needs it.
  "guidedMode.composedServeIn": ["glass"],
  "guidedMode.continueMaking": ["step"],
  "guidedMode.glassRow": ["glass"],
  "guidedMode.logged": ["drink"],
  "guidedMode.readyCount": ["checked", "total"],
  "guidedMode.stepOf": ["step", "total"],
  "guidedMode.timerPaused": ["seconds"],
  "guidedMode.timerPill": ["seconds"],
  "guidedMode.timerPillLabel": ["status"],
  "guidedMode.timerPillPaused": ["seconds"],
  "guidedMode.timerRunning": ["seconds"],
  "guidedMode.timerStart": ["seconds"],
  "guidedMode.timerStatusPaused": ["seconds"],
  "guidedMode.timerStatusRunning": ["seconds"],
  // Spec 0110 AC-1, AC-10: the creator page. ru.json phrases each as label
  // plus value ("Участник с: {{date}}", "Автор: {{name}}"), as on web.
  "creators.contributorSince": ["date"],
  "creators.noMocktails": ["name"],
  // Spec 0111 AC-9, AC-10: home swaps and the card's missing line. ru.json
  // phrases each as label plus value ("{{missing}} (есть: {{swap}})",
  // "Не хватает: {{names}}", "{{ingredient}}: замены").
  "homeSwaps.listLabel": ["ingredient"],
  "homeSwaps.toggleLabel": ["ingredient"],
  "recipe.missingWithSwap": ["missing", "swap"],
  "recipe.missingIngredients": ["names"],
  "recipe.missingIngredientsMore": ["names"],
};
