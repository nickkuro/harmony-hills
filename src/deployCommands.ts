import { REST, Routes } from "discord.js";
import { env } from "./config.js";
import { commandDefinitions } from "./commands/definitions.js";

/**
 * Registers the slash commands with Discord.
 *
 * Registration is an idempotent overwrite, so running this repeatedly is safe.
 * Set DEV_GUILD_ID to target a single guild (applies instantly) while setting
 * up; leave it blank for a global rollout.
 */
/**
 * Discord's cap on one command, and it is not what you would guess.
 *
 * Not bytes of JSON: the sum of every `name` and `description` in the command
 * and everything nested inside it, plus the name and value of every choice.
 * Go over and the whole deploy is rejected — every command, not just the
 * offender — with a 400 naming the array index and nothing else.
 *
 * `/appconfig` crossed it and registration failed at every start-up for a
 * week. Nothing else broke, so nobody noticed: the bot logs in and runs
 * normally, it just quietly stops shipping command changes. Hence the check
 * below, which names the command and how far over it is before anything is
 * sent.
 */
const COMMAND_SIZE_LIMIT = 8000;

interface OptionJson {
  name?: string;
  description?: string;
  choices?: { name?: string; value?: string | number }[];
  options?: OptionJson[];
}

function optionSize(option: OptionJson): number {
  let size = (option.name ?? "").length + (option.description ?? "").length;
  for (const choice of option.choices ?? []) {
    size += String(choice.name ?? "").length + String(choice.value ?? "").length;
  }
  for (const nested of option.options ?? []) size += optionSize(nested);
  return size;
}

/** What Discord will measure each command as, largest first. */
export function commandSizes(
  body: { name: string; description?: string; options?: OptionJson[] }[],
): { name: string; size: number }[] {
  return body
    .map((command) => {
      let size = command.name.length + (command.description ?? "").length;
      for (const option of command.options ?? []) size += optionSize(option);
      return { name: command.name, size };
    })
    .sort((one, two) => two.size - one.size);
}

export async function deployCommands(): Promise<void> {
  const rest = new REST().setToken(env.token);
  const body = commandDefinitions.map((command) => command.toJSON());

  const sizes = commandSizes(body);
  const over = sizes.filter((command) => command.size > COMMAND_SIZE_LIMIT);

  if (over.length > 0) {
    throw new Error(
      [
        `${over.length} command(s) are past Discord's ${COMMAND_SIZE_LIMIT}-character limit, so none would register:`,
        ...over.map(
          (command) =>
            `  /${command.name} is ${command.size}, over by ${command.size - COMMAND_SIZE_LIMIT}`,
        ),
        "The limit counts every name, description and choice in the command. Split a subcommand group out into its own command, or shorten what it carries.",
      ].join("\n"),
    );
  }

  // Worth knowing before it becomes a failure, since nothing else reveals it.
  const nearest = sizes[0];
  if (nearest && nearest.size > COMMAND_SIZE_LIMIT * 0.85) {
    console.warn(
      `[commands] /${nearest.name} is ${nearest.size} of ${COMMAND_SIZE_LIMIT} characters. Past the limit nothing registers at all.`,
    );
  }

  if (env.devGuildId) {
    await rest.put(
      Routes.applicationGuildCommands(env.clientId, env.devGuildId),
      { body },
    );
    console.log(
      `Registered ${body.length} command(s) to guild ${env.devGuildId}.`,
    );
    return;
  }

  await rest.put(Routes.applicationCommands(env.clientId), { body });
  console.log(
    `Registered ${body.length} command(s) globally. These can take up to an hour to appear.`,
  );
}
