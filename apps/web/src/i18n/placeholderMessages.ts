// Every en.json message that inserts a value other than a count, with the
// names it inserts (spec 0047 AC-12). Russian can't put an inserted name or
// noun inside a sentence that needs a case ending, so each of these is phrased
// as label plus value (`Не хватает: {names}`) in ru.json. The native reviewer
// checks this list; placeholderMessages.test.ts fails when en.json drifts from
// it, so a new message gets the same check before it ships.

export const REVIEWED_PLACEHOLDER_MESSAGES: Readonly<Record<string, readonly string[]>> = {
  "privacy.effectiveDate": ["date"],
  "home.popularIn": ["region"],
  // Spec 0074 shelf scan: the reviewed ingredient and the reset time; ru.json
  // phrases both as label plus value.
  "pantry.scan.checkboxLabel": ["ingredient"],
  "pantry.scan.limit": ["time"],
  // The label text the model read for a bottle not in the catalog.
  "pantry.scan.notInCatalog": ["label"],
  "recipe.metaDescription": ["ingredients", "name"],
  // Spec 0080: a formatted date range and a collection name; ru.json phrases
  // each as label plus value ("В сезон: {range}", "{name}: рецепты напитков").
  "seasonal.inSeasonRange": ["range"],
  "seasonal.activeLink": ["name"],
  "seasonal.collectionMetaTitle": ["name"],
  "recipe.missingIngredients": ["names"],
  // Spec 0111 AC-9, AC-10: ru.json phrases each as label plus value
  // ("{missing} (есть: {swap})", "{ingredient}: замены").
  "recipe.missingWithSwap": ["missing", "swap"],
  "homeSwaps.listLabel": ["ingredient"],
  "homeSwaps.toggle": ["count"],
  "homeSwaps.toggleLabel": ["count", "ingredient"],
  // Spec 0064 AC-16: the credit is label plus name in every locale.
  "recipe.submittedBy": ["name"],
  // Spec 0110 AC-1: a formatted month and year; ru.json phrases it as label
  // plus value ("Участник с: {date}").
  "creators.contributorSince": ["date"],
  "creators.metaDescription": ["name"],
  "creators.noMocktails": ["name"],
  // Spec 0071 AC-13: the Share and Print icon labels; ru.json phrases them as
  // label plus name ("Поделиться: {name}").
  "recipe.shareLabel": ["name"],
  // Spec 0093 AC-1: the hide icon's label; ru.json phrases it as label plus
  // name ("Скрыть из подсказок: {name}").
  "pantry.unlockHide": ["name"],
  // Spec 0093 AC-3: the status line after a hide ("Скрыто: {name}").
  "pantry.unlockHidden": ["name"],
  "recipe.printLabel": ["name"],
  // Spec 0078 AC-4: the strength estimate. Each value is an already formatted
  // number or range; ru.json keeps every one standing alone after its label.
  "recipe.strength.full": ["abv", "drinks", "grams"],
  "recipe.strength.under": ["value"],
  "recipe.strength.range": ["high", "low"],
  "recipe.strength.percent": ["value"],
  // Spec 0107 AC-8: the band edges, already formatted amounts that stand alone
  // ("дешевле {low}", "от {low} до {high}").
  "starterKit.budgetNote": ["high", "low"],
  // Spec 0107 AC-17: label plus the localized range name ("Набор обновлён: {range}").
  "starterKit.kitUpdated": ["range"],
  "recipe.strength.drinksOnly": ["drinks", "grams"],
  "recipe.strength.dilutionStir": ["percent"],
  "recipe.strength.dilutionShake": ["percent"],
  "recipe.strength.standardDrink": ["grams"],
  "recipe.strength.partSize": ["ml"],
  // Spec 0064 submit form: a row number and a character or row limit.
  "submissions.ingredientName": ["number"],
  "submissions.measure": ["number"],
  "submissions.noteHint": ["max"],
  "submissions.errorTooLong": ["max"],
  "submissions.errorTooManyIngredients": ["max"],
  // Spec 0069 admin articles: a quoted title, a date, and character or word
  // limits. ru.json quotes the title in «» so it never takes a case ending.
  // Spec 0078 AC-11: the admin Strength field's group name; ru.json phrases it
  // as label plus name ("Крепость: {name}").
  "admin.strengthFor": ["name"],
  "admin.articleConfirmArchive": ["title"],
  "admin.articleConfirmDelete": ["title"],
  "admin.articleSummaryHint": ["count"],
  "admin.articleTitleError": ["max", "min"],
  "admin.articleUpdatedOn": ["date"],
  // Admin recipe list "Added {date}"; ru.json mirrors articleUpdatedOn
  // ("Добавлен {date}"). Still owes the native reviewer's pass.
  "admin.recipeAddedOn": ["date"],
  "admin.articleWordCount": ["max", "min"],
  "admin.recipeSubmissions.approveFailed": ["message"],
  "admin.recipeSubmissions.approveNotesFailed": ["message"],
  "admin.recipeSubmissions.rejectReasonTooLong": ["max"],
  "admin.recipeSubmissions.rejectFailed": ["message"],
  "admin.recipeSubmissions.blockFailed": ["message"],
  "search.metaTitleQuery": ["query"],
  "search.metaDescriptionQuery": ["query"],
  "batch.percent": ["value"],
  "batch.partSize": ["unit"],
  "batch.partSizeError": ["max", "min", "unit"],
  // The count as preformatted text before its plural word, and a batch
  // amount in parentheses (spec 0054 AC-13).
  "batch.countDash": ["value"],
  "batch.countSplash": ["value"],
  "batch.countDrop": ["value"],
  // The garnish prep counts (spec 0092 AC-8).
  "batch.countSlice": ["value"],
  "batch.countWedge": ["value"],
  "batch.countTwist": ["value"],
  "batch.countSprig": ["value"],
  "batch.countWheel": ["value"],
  "batch.approx": ["amount"],
  // Spec 0113: the standalone batch calculator. Owes the native reviewer pass.
  "batch.copyLine": ["amount", "name"],
  "batchCalculator.removeRow": ["name"],
  "batchCalculator.removeEmptyRow": ["number"],
  "batchCalculator.maxRows": ["max"],
  "batchCalculator.copyHeader": ["dilution"],
  "batchCalculator.copyDilution": ["percent"],
  "drinkIdeas.quotaExceededUntil": ["time"],
  // The AI idea's garnish, label plus value in every locale (spec 0059 AC-2).
  "drinkIdeas.garnish": ["name"],
  "drinkIdeas.optionalGarnish": ["name"],
  "favorites.toggleLabel": ["name"],
  // Guided make it mode (spec 0103).
  "guidedMode.composedServeIn": ["glass"],
  "guidedMode.continueMaking": ["step"],
  "guidedMode.glassRow": ["glass"],
  "guidedMode.logged": ["drink"],
  "guidedMode.readyCount": ["checked", "total"],
  "guidedMode.scaledFor": ["count"],
  "guidedMode.stepOf": ["step", "total"],
  "guidedMode.timerPaused": ["seconds"],
  "guidedMode.timerPill": ["seconds"],
  "guidedMode.timerPillLabel": ["status"],
  "guidedMode.timerPillPaused": ["seconds"],
  "guidedMode.timerRunning": ["seconds"],
  "guidedMode.timerStart": ["seconds"],
  "guidedMode.timerStatusPaused": ["seconds"],
  "guidedMode.timerStatusRunning": ["seconds"],
  "learn.takeTheQuiz": ["title"],
  "quizzes.best": ["score", "total"],
  "quizzes.score": ["score", "total"],
  "quizzes.question": ["number"],
  "quizzes.questionOf": ["number", "total"],
  "quizzes.yourAnswerCorrect": ["answer"],
  "quizzes.yourAnswerIncorrect": ["answer"],
  "quizzes.correctAnswer": ["answer"],
  "quizzes.readMore": ["name"],
  "quizzes.detailMetaDescription": ["title"],
  "popular.metaTitle": ["region"],
  "popular.metaDescription": ["region"],
  "popular.takeTheQuiz": ["title"],
  "ratings.summary": ["average"],
  "ratings.starsLabel": ["average"],
  "comments.errorTooLong": ["max"],
  "comments.errorTooManyPhotos": ["max"],
  "comments.errorDailyLimit": ["limit"],
  "comments.photoLabel": ["name", "number", "total"],
  "comments.photoDailyLimit": ["limit"],
  "comments.altTextLabel": ["number"],
  "comments.moveLeftLabel": ["number"],
  "comments.moveRightLabel": ["number"],
  "comments.replaceLabel": ["number"],
  "comments.removeLabel": ["number"],
  "comments.retryLabel": ["number"],
  "comments.addPhoto": ["count", "max"],
  "comments.photosMax": ["max"],
  // Report dialog note limit and counter, numbers only (spec 0062).
  "comments.report.noteCounter": ["count", "max"],
  "comments.report.errors.invalid_input": ["max"],
  // Admin review targets: "Photo 2", and Clear / Remove labels naming the
  // target, label plus value in ru (spec 0062).
  "admin.review.targetPhoto": ["number"],
  "admin.review.clearLabel": ["target"],
  "admin.review.removeLabel": ["target"],
  // Spec 0068 Names group: the button label plus the candidate name.
  "admin.review.names.approveLabel": ["name"],
  "admin.review.names.resetLabel": ["name"],
  // Blocked people list: the block date and the Unblock label, label plus
  // value in ru (spec 0062).
  "account.blocked.blockedOn": ["date"],
  "account.blocked.unblockLabel": ["name"],
  "service.invitingTo": ["bar"],
  "service.seeMoreCount": ["count"],
  "service.partsAmount": ["parts"],
  "service.glass": ["value"],
  "service.ice": ["value"],
  "service.garnish": ["value"],
  // Spec 0065: the 86'd heading and the allergen tag are label plus value in every locale.
  "substitutes.heading": ["ingredient"],
  "substitutes.addsAllergens": ["allergens"],
  // Spec 0076 make it a mocktail: what still has alcohol and what a swap
  // replaces; ru.json phrases each as label plus value ("вместо: {original}").
  "mocktail.stillContains": ["names"],
  "mocktail.replaces": ["ingredient"],
  "mocktail.swappedLineLabel": ["amount", "original", "swap"],
  "mocktail.swappedLineLabelNoAmount": ["original", "swap"],
  "admin.removePhotoLabel": ["label"],
  "admin.imageSaveFailed": ["message"],
  "admin.translationNotesHeading": ["language"],
  "admin.saveTranslationNotes": ["language"],
  "admin.errorNoTranslationRow": ["language"],
  "admin.translationNotesSaveFailed": ["message"],
  "admin.notesSaveFailed": ["message"],
  // Spec 0085 AC-9: the picker slot number and the pairings save error; ru.json
  // phrases both as label plus value ("Закуска {position}").
  "admin.foodPairingSlot": ["position"],
  "admin.pairingsSaveFailed": ["message"],
  "admin.allergensFor": ["name"],
  "admin.saveAllergensFailed": ["message"],
  "admin.pageOf": ["page", "pages"],
  "admin.deletedRecipeNotice": ["name"],
  "moreLikeThis.metaTitle": ["name"],
  "moreLikeThis.metaDescription": ["name"],
  // Spec 0072 party planner: limits, a plan name, and serving totals, each
  // phrased as label plus value so ru.json never declines them.
  "shoppingList.forPlan": ["name"],
  "party.planLimit": ["max"],
  "party.confirmDelete": ["name"],
  "party.guestsSummary": ["guests", "perGuest"],
  "party.plannedTotal": ["actual", "planned"],
  "party.planFull": ["max"],
  "party.servingsOverrideError": ["max"],
  // Spec 0073 named collections: a collection or drink name, and the limits.
  "saved.nameTooLong": ["max"],
  "saved.nameDuplicate": ["name"],
  "saved.collectionLimit": ["max"],
  "saved.renameFailed": ["name"],
  "saved.confirmDelete": ["name"],
  "saved.deleteFailed": ["name"],
  "saved.removeLabel": ["drink"],
  "saved.removeFailed": ["drink"],
  // Spec 0112 AC-5, AC-6, AC-12: Reorder mode labels, the failed move, and
  // the screen reader announcements (positions count visible drinks only).
  "saved.moveUpLabel": ["drink"],
  "saved.moveDownLabel": ["drink"],
  "saved.moveFailed": ["drink"],
  "saved.moved": ["drink", "position", "total"],
  "saved.reorderHandleLabel": ["drink"],
  "saved.dragPickedUp": ["drink", "position", "total"],
  "saved.dragOver": ["drink", "position", "total"],
  "saved.dragCancelled": ["drink", "position"],
  "saved.dragDroppedInPlace": ["drink", "position"],
  // Spec 0073 AC-4 and AC-15: the chooser's label and messages; ru.json phrases
  // the label as label plus name and quotes the collection name in «».
  "saved.saveToCollectionLabel": ["name"],
  "saved.updateFailed": ["name"],
  "saved.collectionFull": ["max", "name"],
  "saved.createdNotAdded": ["name"],
  // Spec 0073 AC-8: the owner's approved display name on the shared page.
  "saved.sharedBy": ["name"],
  // Spec 0089 AC-2: the shared plan owner line; ru.json phrases it as label plus name.
  "party.sharedBy": ["name"],
  // Spec 0079 personal notes and made it log: a drink name or an entry date;
  // ru.json quotes the drink in «» or phrases it as label plus value.
  "recipeJournal.madeThisLabel": ["drink"],
  "recipeJournal.madeCount": ["date"],
  "recipeJournal.logFailed": ["drink"],
  "recipeJournal.logLimit": ["drink"],
  "recipeJournal.editEntryLabel": ["date"],
  "recipeJournal.removeEntryLabel": ["date"],
  "recipeJournal.entryLimit": ["drink"],
  // Spec 0081 AC-2: a quiz step's accessible name, the taste then the step,
  // both standing alone as labels in every locale ("Горький, Нравится").
  "tasteProfile.stepAccessibleName": ["step", "taste"],
  // Spec 0081 AC-20: the admin axis picker. The read only axis label ("Counts
  // as: Sour") and the dropdown's accessible name ("Counts as, zingy"); the
  // value is a localized taste name or an admin typed flavor name.
  "admin.flavorCountsAsExisting": ["taste"],
  "admin.flavorCountsAsFor": ["flavor"],
  // Spec 0082 AC-5, AC-17: the syrup's localized ingredient name in the
  // tracker's control labels and the past window banner. ru.json and hi.json
  // phrase each as label plus name ("Убрать: {name}", "{name}: срок…").
  // Spec 0084 AC-15: a glossary term's hint; ru.json phrases it as label
  // plus term ("Показывает значение: {term}").
  "glossary.termHint": ["term"],
  "homemadeSyrup.addDateLabel": ["name"],
  "homemadeSyrup.editLabel": ["name"],
  "homemadeSyrup.banner.entry": ["name"],
  "homemadeSyrup.banner.freshBatchLabel": ["name"],
  "homemadeSyrup.banner.removeLabel": ["name"],
  // Spec 0082 AC-12: the admin select's accessible name, label plus name.
  "admin.syrupKindFor": ["name"],
  // Spec 0107 AC-13: the admin price tier select label; ru.json phrases it as
  // label plus name ("Ценовой уровень: {name}").
  "admin.priceTierFor": ["name"],
  // Spec 0083: recipe and ingredient names, version names, and line numbers in
  // the version switcher, header, editor labels, and errors. ru.json phrases
  // each as label plus value ("Версии: {recipe}", "Убрать: {ingredient}").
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
  "recipeVersion.originalUnavailable": ["recipe"],
  "recipeVersion.updatedOn": ["date"],
  "recipeVersion.basedOnUnavailable": ["recipe"],
  "recipeVersion.saveSwapAsVersionLabel": ["ingredient"],
  // Spec 0083 AC-17: the riff credit and the admin review line; ru.json
  // phrases both as label plus value ("Основа: {recipe}").
  "recipe.riffOn": ["recipe"],
  "admin.recipeSubmissions.basedOn": ["recipe"],
  // Spec 0087: the swap editor's custom ratio, translation status, save
  // error, and empty save confirm; ru.json phrases each as label plus value
  // ("Своя: {value}", "Ингредиент: {ingredient}.").
  "admin.swapRatioCustom": ["value"],
  "admin.swapTranslated": ["n", "total"],
  "admin.swapSaveFailed": ["message"],
  "admin.swapConfirmEmpty": ["ingredient"],
  // Spec 0088: the glossary admin. Counts shown outside a plural block, the
  // save and delete errors, the form being checked, the other term that owns
  // it, and the term being deleted; ru.json phrases each as label plus value
  // ("Без форм: {count}", "Термин: {other}. Форма: «{form}».").
  "admin.glossaryCoverage": ["current", "total"],
  "admin.glossaryMissingCount": ["count"],
  "admin.glossaryNoFormsIn": ["count"],
  "admin.glossarySaveFailed": ["message"],
  "admin.glossaryFormBad": ["form"],
  "admin.glossaryFormTooShort": ["form"],
  "admin.glossaryFormDuplicate": ["form"],
  "admin.glossaryFormTakenByOther": ["form", "other"],
  "admin.glossaryRemoveForm": ["form"],
  "admin.glossaryConfirmDelete": ["name"],
  "admin.glossaryDeleteFailed": ["message"],
  "admin.glossaryInsideLonger": ["words"],
};
