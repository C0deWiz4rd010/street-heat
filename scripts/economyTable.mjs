// Prints the balancing model of src/economy.js: a night's income by source and every price in nights.
// Run: node scripts/economyTable.mjs
const { RUN_ASSUMPTIONS, averageEventCash, economyTable, nightIncome } = await import("../src/economy.js");

const income = nightIncome();
console.log("Assumptions:", JSON.stringify(RUN_ASSUMPTIONS));
console.log("\nIncome of one night ($)");
for (const [name, value] of Object.entries(income.loot)) console.log(`  loot     ${name.padEnd(12)} ${String(value).padStart(6)}`);
for (const [name, value] of Object.entries(income.secured)) console.log(`  secured  ${name.padEnd(12)} ${String(value).padStart(6)}`);
console.log(`  fees     ${"race entry".padEnd(12)} ${String(-income.fees).padStart(6)}`);
console.log(`  BANKED   (loot share ${RUN_ASSUMPTIONS.bankedShare})    ${income.banked}`);
console.log(`\nAverage world event: $${Math.round(averageEventCash())}`);

const { rows } = economyTable();
const upgrades = rows.filter((row) => !row.item.startsWith("Auto "));
const meanUpgrade = upgrades.reduce((sum, row) => sum + row.price, 0) / upgrades.length;
console.log(`Upgrades a night buys (mean price $${Math.round(meanUpgrade)}): ${(income.banked / meanUpgrade).toFixed(2)}`);
console.log("\nItem                      price   nights");
for (const row of rows) console.log(`  ${row.item.padEnd(22)} ${String(row.price).padStart(6)}   ${row.runs.toFixed(2)}`);
