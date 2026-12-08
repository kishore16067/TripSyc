const plannerService = require("../services/planner.service");

async function generate(req, res) {
  const result = await plannerService.generateOptions(req.validatedBody);
  res.json(result);
}

module.exports = { generate };
