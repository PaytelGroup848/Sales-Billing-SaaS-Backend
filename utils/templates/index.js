const tally = require("./tally");
const modern = require("./modern");
const classic = require("./classic");
const minimal = require("./minimal");
const wholesale = require("./wholesale");

const TEMPLATES = { tally, modern, classic, minimal, wholesale };
const DEFAULT_TEMPLATE = "tally";

const getTemplateHTML = (templateName, data) => {
  const render = TEMPLATES[templateName] || TEMPLATES[DEFAULT_TEMPLATE];
  return render(data);
};

module.exports = { getTemplateHTML, TEMPLATES, DEFAULT_TEMPLATE };
