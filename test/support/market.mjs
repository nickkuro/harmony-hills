/**
 * Test data Sustainable Horizons' fresh install made for itself and Harmony
 * Hills' doesn't: its 5K run, a paid sign-up with a page in the menu. Several
 * tests lean on it as their paid registration and as a page to copy a
 * Registration form section from, so it's made here the same way the old seed
 * did, once per database.
 */
export async function seedPaidEvent(B, guildId) {
  const registrations = await import(`${B}/db/registrationStore.js`);
  const forms = await import(`${B}/db/registrationFormStore.js`);
  const { TEMPLATES } = await import(`${B}/registrationQuestions.js`);
  const site = await import(`${B}/db/siteStore.js`);
  const { readBlocks } = await import(`${B}/public/blocks.js`);
  let run = registrations.registrationBySlug(guildId, "5k");
  if (!run) {
    run = registrations.createRegistration({
      guildId, slug: "5k", title: "5K Run", fee: 1000, capacity: null, shiftId: null, open: true,
      sponsorsOpen: false, sponsorMin: null, booths: null, maxEntries: 1, judging: "none",
      voteOpensAt: null, voteClosesAt: null, voteFee: 0, approveEntries: false, announce: false, createdBy: "website",
    });
    for (const question of TEMPLATES.signup.questions) forms.addQuestion(run.id, question);
  }
  if (!site.getSitePage(guildId, "5k")) {
    const blocks = readBlocks([
      { type: "intro", eyebrow: "Market event", heading: "5K Run", body: "Enter online and pay your entry fee." },
      { type: "registration", eyebrow: "Enter", heading: "Sign up", registration: "5k" },
    ]);
    site.createSitePage({ guildId, slug: "5k", title: "5K Run", summary: "", inNav: true, navOrder: 8, published: JSON.stringify(blocks) });
  }
  return run;
}
