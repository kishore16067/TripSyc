const env = require("../config/env");
const { planResponseSchema } = require("../schemas/planner.schema");
const HttpError = require("../utils/http-error");
const { calculateEmissions } = require("./eco.service");

const OPTION_META = {
  budget: { title: "Budget-friendly", factor: 0.82, stay: "Well-reviewed guesthouse or hostel", transport: "Shared public transport", food: "Local cafes and regional meals" },
  luxury: { title: "Luxury", factor: 1.4, stay: "Boutique hotel or resort", transport: "Direct or premium transfers", food: "A mix of destination dining and relaxed meals" },
  eco: { title: "Eco-friendly", factor: 0.94, stay: "Locally owned, sustainability-minded stay", transport: "Rail, coach, walking, and shared transfers", food: "Seasonal local food and low-waste dining" },
};

function estimateCO2(transport, travellers, route = {}) {
  const result = calculateEmissions({
    origin: route.startLocation || "",
    destination: route.destination || "",
    transportMode: transport,
    travellers,
    roundTrip: true,
    scope: route.scope || "",
  });
  return result;
}

function buildGuidedOptions(input) {
  const nights = Math.max(0, input.days - 1);
  const basePerPerson = input.budget > 0 ? input.budget : input.days * 6500;
  const co2Result = estimateCO2(input.transport, input.travellers, input);
  const co2 = co2Result.perTravellerKg;
  return Object.keys(OPTION_META).map((id) => {
    const meta = OPTION_META[id];
    const total = Math.max(0, Math.round(basePerPerson * meta.factor));
    const expenses = {
      transport: Math.round(total * 0.28),
      accommodation: Math.round(total * 0.32),
      food: Math.round(total * 0.2),
      activities: Math.round(total * 0.12),
      localTravel: Math.max(0, total - Math.round(total * 0.28) - Math.round(total * 0.32) - Math.round(total * 0.2) - Math.round(total * 0.12)),
    };
    const itinerary = Array.from({ length: input.days }, (_, index) => {
      const day = index + 1;
      return {
        day,
        theme: day === 1 ? `Arrive and get oriented in ${input.destination}` : day === input.days ? "A relaxed final day and departure" : `Explore ${input.destination} at an unhurried pace`,
        morning: day === 1 ? "Arrive, check in, and take a short neighborhood walk." : "Choose a well-reviewed local landmark, nature area, or cultural site; confirm opening hours before you go.",
        afternoon: "Leave time for a locally guided activity or a nearby place that matches your interests.",
        evening: "Try a regional meal and return using a familiar, well-lit route.",
        places: [input.destination + " city center", "A nearby cultural or nature attraction (verify locally)"],
        restaurants: [meta.food + " near your planned area"],
        bestTime: "Start outdoor visits early; check local weather and venue hours for your dates.",
      };
    });
    return {
      id,
      title: meta.title,
      summary: `${meta.stay}; ${meta.transport.toLowerCase()}; estimates are per traveller.`,
      itinerary,
      recommendedHotels: [{ name: "Search current listings before booking", type: meta.stay, area: `Near the centre of ${input.destination}`, estimatedNightlyCost: nights ? Math.round(expenses.accommodation / nights) : 0 }],
      estimatedExpenses: expenses,
      estimatedTotal: total,
      estimatedCo2KgPerTraveller: id === "eco" ? Math.round(co2 * 0.58 * 10) / 10 : co2,
      transportSuggestions: [meta.transport, `Compare the full door-to-door cost from ${input.startLocation}; this estimate does not use live fares.`],
      bestTimesToVisit: "Seasonal conditions vary by destination. Check the local forecast and official attraction schedules for your travel dates.",
      notes: ["Guided estimate: no live hotel availability, restaurant opening status, or ticket prices are checked.", `Emissions are estimated per traveller for an estimated ${co2Result.effectiveDistanceKm} km round trip (${input.startLocation} ↔ ${input.destination}) using ${co2Result.transportLabel.toLowerCase()}.`, input.preferences ? `Preferences considered: ${input.preferences}` : "Add preferences to tailor a future plan."],
    };
  });
}

function parseModelJSON(content) {
  const cleaned = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(cleaned);
  } catch {
    throw new HttpError(502, "The AI planner returned an unreadable plan. Please try again.");
  }
}

async function buildAIOptions(input) {
  const endpoint = new URL("chat/completions", env.AI_PROVIDER_BASE_URL.replace(/\/?$/, "/"));
  let response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.AI_PROVIDER_API_KEY}` },
      body: JSON.stringify({
        model: env.AI_PROVIDER_MODEL,
        response_format: { type: "json_object" },
        temperature: 0.35,
        max_tokens: 3000,
        messages: [
          { role: "system", content: "You are Tripsyc's trip planner. Return one JSON object with an options array containing exactly three items with ids budget, luxury, eco. Every item must match: {id,title,summary,itinerary:[{day,theme,morning,afternoon,evening,places:[string],restaurants:[string],bestTime}],recommendedHotels:[{name,type,area,estimatedNightlyCost}],estimatedExpenses:{transport,accommodation,food,activities,localTravel},estimatedTotal,estimatedCo2KgPerTraveller,transportSuggestions:[string],bestTimesToVisit,notes:[string]}. Make itinerary length equal trip days. Give INR numeric cost estimates per person. Treat lodging and restaurant names as suggestions only, never claim live availability or actual bookings. Do not invent current schedules, rules, or fares; say to verify official sources. CO2 is a rough estimate and must state assumptions in notes. Prefer local operators, public transport and walking in eco option." },
          { role: "user", content: JSON.stringify(input) },
        ],
      }),
      signal: AbortSignal.timeout(25000),
    });
  } catch (error) {
    console.error("Could not reach configured AI planner:", error.name);
    throw new HttpError(502, "The AI service could not be reached.");
  }
  if (!response.ok) {
    console.error(`AI planner provider returned HTTP ${response.status}.`);
    throw new HttpError(502, "The AI provider could not create this plan.");
  }
  const result = await response.json().catch(() => null);
  const content = result && result.choices && result.choices[0] && result.choices[0].message && result.choices[0].message.content;
  if (typeof content !== "string") throw new HttpError(502, "The AI provider returned an empty plan.");
  const parsed = planResponseSchema.safeParse(parseModelJSON(content));
  if (!parsed.success) throw new HttpError(502, "The AI provider returned a plan in an unexpected format.");
  return parsed.data.options;
}

async function generateOptions(input) {
  if (!env.AI_PROVIDER_API_KEY) return { options: buildGuidedOptions(input), source: "guided", notice: "Guided planning estimates are shown. Add an AI provider key on the server to enable AI-generated recommendations." };
  try {
    return { options: await buildAIOptions(input), source: "ai", notice: "AI-generated suggestions are estimates; verify current prices, opening hours, travel rules, and availability." };
  } catch (error) {
    if (!(error instanceof HttpError)) throw error;
    return { options: buildGuidedOptions(input), source: "guided", notice: "The AI provider was unavailable, so guided estimates are shown instead." };
  }
}

module.exports = { buildGuidedOptions, generateOptions };
