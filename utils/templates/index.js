const tally = require("./tally");
const modern = require("./modern");
const classic = require("./classic");
const minimal = require("./minimal");

/*
  Template registry + router.

  Every template module exports: (data) => `<!DOCTYPE html>...`
  `data` is the normalized object produced by buildTemplateData() in
  utils/pdfGenerator.js (bill, client, company, bank, computed tax groups,
  totals, party details, bank rows, terms, etc.).
*/

const TEMPLATES = { tally, modern, classic, minimal };
const DEFAULT_TEMPLATE = "tally";

const getTemplateHTML = (templateName, data) => {
  const render = TEMPLATES[templateName] || TEMPLATES[DEFAULT_TEMPLATE];
  return render(data);
};

module.exports = { getTemplateHTML, TEMPLATES, DEFAULT_TEMPLATE };
