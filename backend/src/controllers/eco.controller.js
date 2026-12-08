const ecoService = require("../services/eco.service");

async function analytics(req, res) {
  const result = await ecoService.getEcoAnalytics(req.user);
  res.json(result);
}

async function calculate(req, res) {
  const result = ecoService.calculateEmissions(req.validatedBody);
  res.json({ calculation: result });
}

async function createActivity(req, res) {
  const activity = await ecoService.createEcoActivity(req.user.id, req.validatedBody);
  res.status(201).json({ activity });
}

async function deleteActivity(req, res) {
  const result = await ecoService.deleteEcoActivity(req.user.id, req.params.activityId);
  res.json(result);
}

module.exports = {
  analytics,
  calculate,
  createActivity,
  deleteActivity,
};
