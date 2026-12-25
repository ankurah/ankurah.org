// The errors a post's author can put right, and how the commands of this folder report them.

export class NarrationError extends Error {}

/** Runs a command. Of a NarrationError only the message is printed: its stack and cause would bury it. */
export async function runCommand(command: () => void | Promise<void>) {
  try {
    await command();
  } catch (error) {
    if (!(error instanceof NarrationError)) throw error;

    console.error(error.message);
    process.exit(1);
  }
}
