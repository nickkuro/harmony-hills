/**
 * What a donor is told, in one place.
 *
 * Two surfaces say this now — `/help topic:Donating` and the donation panel —
 * and they have to agree. A panel that says the link is for one fixed amount
 * while the help topic says something else is worse than either on its own,
 * because the reader cannot tell which one is out of date.
 *
 * Split into blocks rather than one blob so each surface can take what suits
 * it: the panel is read by somebody standing in a channel deciding whether to
 * give, and wants the short version; the help topic is read by somebody who
 * went looking, and gets the tax form as well.
 *
 * Written in Discord markdown, which is what both surfaces render.
 */

/**
 * The steps, from wanting to give to having given.
 *
 * Names both routes deliberately. Self-service is the quick one, but a server
 * that has not posted the panel still has staff who can make a link, and a
 * donor who cannot find the panel should not conclude there is no way to give.
 *
 * `onPanel` is the difference between telling somebody where the button is and
 * telling somebody standing in front of it to press the thing above their
 * head. Two words, but "press Donate on the donation panel" reads as a
 * wild-goose chase to a reader who is already on it.
 */
export function howItWorks(onPanel: boolean): string[] {
  return [
    "**How it works**",
    onPanel
      ? "**1.** Press **Donate** above and say how much."
      : "**1.** Press **Donate** on the donation panel and say how much — or ask any member of staff for a link.",
    "**2.** You'll get a link to our bank's payment page, sent only to you.",
    "**3.** Open it, pick the account you'd like to give from, and confirm.",
    "**4.** That's it. The money arrives with us straight away, and we'll see it come in.",
  ];
}

export const WHAT_YOU_NEED: string[] = [
  "**What you'll need**",
  "• You must be signed in to your bank to use the link. (( <https://banking.gta.world> ))",
  "• You can give from a personal, joint, organisation or business account. The page lists whichever ones you can draw on.",
];

/**
 * The things worth knowing before pressing anything.
 *
 * The password line earns its place on both surfaces. It is the one piece of
 * this that protects the reader from somebody impersonating us, and a donation
 * panel is exactly where a scammer would want a lookalike to appear.
 */
export const WORTH_KNOWING: string[] = [
  "**Worth knowing**",
  "• **A link is for one specific amount.** Want to give more or less? Make another one. There's no awkwardness in it.",
  "• **Nothing is taken until you confirm.** Opening the link costs you nothing, and you can close it and walk away.",
  "• **We never ask for your banking password or any code**, and nobody from this organisation will ever DM you asking for one. If someone does, it isn't us. (( Report it. ))",
  "• **The name on the paying account is visible to us.** That's the bank's doing, not ours. Say the word and we'll keep your name out of anything public.",
  "• **Large gifts get a second pair of eyes** before we do anything with them. That's on purpose, and it isn't suspicion of you. It's how we keep our books straight.",
];

/**
 * Why a link beats a bare transfer.
 *
 * Not a rule, and deliberately not phrased as one — money sent straight to the
 * routing number still reaches us. It is just unlabelled when it lands, which
 * costs the donor the thank-you and costs us the receipt.
 */
export const RATHER_THAN_A_TRANSFER =
  "**Giving another way?** Please use a link rather than sending money to our account directly. A direct transfer still reaches us, but it arrives unlabelled and untraceable to you, which makes it far harder to thank you properly or to receipt it.";

/**
 * The obligation past a set amount in a year, and the form it needs.
 *
 * The form is a link from us, filled in on our website; we reach out to have
 * it signed. That is what `ops/donationForms.ts` does, so this says only what
 * actually happens.
 */
export function largeGifts(organisation: string, limit = 50_000): string[] {
  const amount = `$${limit.toLocaleString("en-US")}`;
  return [
    `**Giving more than ${amount} in a year**`,
    `Once your giving passes **${amount} across a single year**, we're required to verify the funds and have you complete a donation form. It's a legal obligation on us rather than a judgement of you, and we'll reach out when you're approaching it.`,
    "",
    "**The form:**",
    "It's submitted as a ticket to us through our website. We will reach out for you to sign the form. The details requested below are what will be on the form.",
    "",
    "**Have these ready before you start:**",
    "```",
    "Title:",
    "Applicant's Name:",
    "Routing:",
    "Address:",
    "(( GTAW Forums )):",
    "",
    "Total Donation amount:",
    "Reason for Donation(s):",
    "```",
    `The final box is the recipient, which is us: **${organisation}**.`,
  ];
}

/** The opening line, which names the organisation the money reaches. */
export function opening(organisation: string): string {
  return `Thank you for considering it. Every dollar goes into the work ${organisation} does, and here's exactly how it reaches us.`;
}

export const IF_SOMETHING_LOOKS_WRONG =
  "If anything looks wrong after you've given, speak to a member of staff. We can look up any payment.";
