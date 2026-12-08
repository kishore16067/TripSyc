const { getState, saveState } = require("../services/state.service");

async function readState(req, res) {
  res.json(await getState(req.user));
}

async function writeState(req, res) {
  res.json(await saveState(req.user, req.validatedBody));
}

module.exports = { readState, writeState };
