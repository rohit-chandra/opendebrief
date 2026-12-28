// Goes through the guided setup of a new installation, for the scripts that run the real app.
export const guided = (page) => page.locator('body[data-view="guide"]').isVisible();

/** speech: "best" or "light". tier: who writes the summaries, or "none"; null leaves what is ticked. on(step): is called on each page before it is left */
export async function goThrough(page, { speech, name, tier = 'none', on = async () => {} } = {}) {
  const at = (step) => page.locator(`[data-step="${step}"]:not([inert])`).waitFor({ timeout: 10_000 });
  const next = page.locator('#guide .next');
  const leave = async (step) => {
    await on(step);
    await next.click();
  };
  await at('language');
  await leave('language');
  await at('speech');
  if (speech) await page.locator(`#guide input[name="quality"][value="${speech}"]`).check();
  await leave('speech');
  await at('name');
  if (name) await page.locator('#name').fill(name);
  await leave('name');
  await at('assistants');
  await leave('assistants');
  await at('summaries');
  if (tier) await page.locator(`#guide input[name="tier"][value="${tier}"]`).check();
  await leave('summaries');
  await at('calendar');
  await leave('calendar');
  await at('itself');
  await leave('itself');
}
