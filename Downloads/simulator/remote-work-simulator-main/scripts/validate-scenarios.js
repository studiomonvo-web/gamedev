const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const context = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, "scenarios.js"), "utf8"), context);
const scenarios = context.window.SIM_SCENARIOS;
const errors = [];
const required = ["id", "track", "role", "industry", "title", "priority", "minutes", "situation", "evidence", "objective", "risk", "choices", "answer"];
const ids = new Set();
const titles = new Set();
const industries = new Set();
const tracks = new Set();
const roles = new Set();

if (!Array.isArray(scenarios)) throw new Error("SIM_SCENARIOS must be an array");
if (scenarios.length < 100) errors.push(`Expected at least 100 scenarios; found ${scenarios.length}`);

for (const [index, scenario] of scenarios.entries()) {
  const label = `scenario ${index + 1}`;
  for (const field of required) {
    if (scenario[field] === undefined || scenario[field] === null || scenario[field] === "") errors.push(`${label} is missing ${field}`);
  }
  if (scenario.id && ids.has(scenario.id)) errors.push(`Duplicate scenario id: ${scenario.id}`);
  if (scenario.title && titles.has(scenario.title)) errors.push(`Duplicate scenario title: ${scenario.title}`);
  ids.add(scenario.id);
  titles.add(scenario.title);
  tracks.add(scenario.track);
  roles.add(scenario.role);
  industries.add(scenario.industry);
  if (!Number.isInteger(scenario.minutes) || scenario.minutes < 5) errors.push(`${label} has an invalid time limit`);
  if (!Array.isArray(scenario.choices) || scenario.choices.length < 3) {
    errors.push(`${label} must have at least three decision branches`);
  } else {
    if (!Number.isInteger(scenario.answer) || scenario.answer < 0 || scenario.answer >= scenario.choices.length) errors.push(`${label} has an invalid answer index`);
    const choices = new Set();
    for (const [choiceIndex, choice] of scenario.choices.entries()) {
      if (!choice.text || !choice.result || !Number.isFinite(choice.score)) errors.push(`${label} has an incomplete choice, consequence, or score`);
      if (choiceIndex === scenario.answer && choice.score <= 0) errors.push(`${label} must reward its best decision`);
      if (choiceIndex !== scenario.answer && choice.score >= 0) errors.push(`${label} must penalize unsafe or incomplete decisions`);
      choices.add(choice.text);
    }
    if (choices.size !== scenario.choices.length) errors.push(`${label} has repeated choice text`);
  }
  if (typeof scenario.situation !== "string" || scenario.situation.length < 60) errors.push(`${label} needs a specific situation`);
  if (typeof scenario.evidence !== "string" || scenario.evidence.length < 25) errors.push(`${label} needs concrete evidence`);
  if (typeof scenario.objective !== "string" || scenario.objective.length < 25) errors.push(`${label} needs a measurable objective`);
  if (typeof scenario.risk !== "string" || scenario.risk.length < 25) errors.push(`${label} needs a material risk`);
}

for (const track of ["sup", "va", "be", "bk", "cs"]) {
  const count = scenarios.filter((scenario) => scenario.track === track).length;
  if (count < 20) errors.push(`Track ${track} has only ${count} scenarios`);
}
if (industries.size < 15) errors.push(`Expected broad industry coverage; found ${industries.size} industries`);
if (roles.size < 20) errors.push(`Expected at least 20 job specializations; found ${roles.size}`);

for (const file of ["index.html", "en/index.html", "id/index.html"]) {
  const filePath = path.join(root, file);
  if (!fs.existsSync(filePath)) {
    errors.push(`Missing static entry point: ${file}`);
    continue;
  }
  const html = fs.readFileSync(filePath, "utf8");
  if (!html.includes('<script src="/scenarios.js"></script>')) errors.push(`${file} does not load the scenario catalog`);
  for (const [, script] of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)) {
    if (!script.trim()) continue;
    try {
      new vm.Script(script, { filename: file });
    } catch (error) {
      errors.push(`${file} contains invalid inline JavaScript: ${error.message}`);
    }
  }
}
const wrangler = fs.readFileSync(path.join(root, "wrangler.toml"), "utf8");
if (!/^name\s*=\s*"remote-work-simulator"\s*$/m.test(wrangler)) errors.push('wrangler.toml must name the Worker "remote-work-simulator"');
if (!/^main\s*=\s*"worker\.mjs"\s*$/m.test(wrangler)) errors.push('wrangler.toml must configure worker.mjs as the Worker entry point');
if (!/^\[assets\]\s*$/m.test(wrangler)) errors.push("wrangler.toml must configure a Workers static assets directory");
if (!/^directory\s*=\s*"\."\s*$/m.test(wrangler)) errors.push('Workers static assets must use the existing repository root directory');
const workerPath = path.join(root, "worker.mjs");
if (!fs.existsSync(workerPath)) {
  errors.push("Missing Worker entry point: worker.mjs");
} else {
  const worker = fs.readFileSync(workerPath, "utf8");
  if (!worker.includes('from "./functions/api/[[path]].js"')) errors.push("Worker must import the existing API handler");
  if (!worker.includes('url.pathname.startsWith("/api/")')) errors.push("Worker must route /api/* requests to the API handler");
  try {
    const workerScript = worker
      .replace(/^import\s+.*;\s*$/m, "")
      .replace(/^export\s+default\s+/m, "const worker = ");
    new vm.Script(workerScript, { filename: "worker.mjs" });
  } catch (error) {
    errors.push(`worker.mjs contains invalid JavaScript: ${error.message}`);
  }
}
const assetsIgnorePath = path.join(root, ".assetsignore");
if (!fs.existsSync(assetsIgnorePath)) {
  errors.push("Missing .assetsignore to keep application source files out of public assets");
} else {
  const assetsIgnore = fs.readFileSync(assetsIgnorePath, "utf8");
  for (const asset of ["!index.html", "!en/index.html", "!id/index.html", "!scenarios.js"]) {
    if (!assetsIgnore.split(/\r?\n/).includes(asset)) errors.push(`.assetsignore must allow ${asset.slice(1)}`);
  }
}
if (/pages_build_output_dir\s*=/m.test(wrangler)) errors.push("wrangler.toml must not contain Pages-only configuration");
const readme = fs.readFileSync(path.join(root, "README.txt"), "utf8");
if (!readme.includes("npx wrangler deploy")) errors.push("Deployment documentation must use the Workers deploy command");
if (readme.includes("Pages Function")) errors.push("Deployment documentation must not describe a Pages Function");

if (errors.length) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else {
  console.log(`Validated ${scenarios.length} scenarios across ${roles.size} job specializations, ${tracks.size} tracks, and ${industries.size} industries.`);
}
