// The file that tells a Linux desktop to open the app at login, by freedesktop.org's rules for desktop entries.

/** quoted for Exec: first as an argument, then as a string in the file. A percent sign would stand for something else */
const quote = (arg: string) => `"${arg.replace(/["`$\\]/g, '\\$&').replaceAll('\\', '\\\\').replaceAll('%', '%%')}"`;
const exec = (command: readonly string[]) => `Exec=${command.map(quote).join(' ')}`;

export const autostart = (command: readonly string[]): string => `[Desktop Entry]\nType=Application\nName=OpenDebrief\nComment=Notices your calls and writes them down\n${exec(command)}\nIcon=opendebrief\nTerminal=false\nX-GNOME-Autostart-enabled=true\n`;

/** what is in the file, if there is one: desktops turn an entry off by adding a line to it */
export const opens = (file: string | null): boolean => file !== null && !/^\s*(Hidden\s*=\s*true|X-GNOME-Autostart-enabled\s*=\s*false)\s*$/im.test(file);

/** the same file for an app that is somewhere else now; what a desktop or the user added stays */
export const moved = (file: string, command: readonly string[]): string => file.replace(/^Exec=.*$/m, () => exec(command));
