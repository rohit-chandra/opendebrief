// "Delete this meeting?": says what goes and where to, and deletes only when its button is pressed.

export class Remove {
  private readonly press: HTMLButtonElement;
  private readonly problem: HTMLElement;
  private dir = '';
  private what = '';
  /** it is on its way to the trash */
  private busy = false;

  constructor(
    private readonly box: HTMLDialogElement,
    /** done: told what was deleted */
    private readonly o: { remove(dir: string): Promise<string | null>; done(what: string): void },
  ) {
    this.press = box.querySelector('.do')!;
    this.problem = box.querySelector('.problem')!;
    this.press.onclick = () => void this.go();
  }

  /** what: the meeting's title or time. trash: the system's word for it. tickets: some of its tasks are in Jira */
  open(dir: string, what: string, trash: string, tickets: boolean): void {
    if (this.busy) return;
    this.dir = dir;
    this.what = what;
    this.box.querySelector('#remove-what')!.textContent = `${what} goes to the ${trash} with its sound, transcript, summary, tasks and notes. You can get it back from there.${tickets ? ' Its Jira tickets stay in Jira.' : ''}`;
    this.fail('');
    this.box.showModal();
  }

  /** another page is shown */
  close(): void {
    if (this.box.open && !this.busy) this.box.close();
  }

  private async go(): Promise<void> {
    if (this.busy) return;
    this.busy = this.press.disabled = true;
    this.fail('');
    const why = await this.o.remove(this.dir).catch((e: Error) => e.message);
    this.busy = this.press.disabled = false;
    if (why) return this.fail(why);
    this.box.close();
    this.o.done(this.what);
  }

  private fail(why: string): void {
    this.problem.textContent = why;
    this.problem.hidden = !why;
  }
}
