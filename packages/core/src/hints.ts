import type { EntryType } from './entries';

/** English labels with short Roman English guidance, shared by the phone and the web. */
export const ENTRY_LABELS: Record<EntryType, { label: string; hint: string }> = {
  expense: { label: 'Expense', hint: 'Agar aap apna electricity bill ya petrol add karna chahte hain to yahan Personal Expense category select karein.' },
  sent: { label: 'Sent', hint: 'Aap ne paise diye. Yeh raqam unhon ne aap ko wapas karni hai.' },
  returned: { label: 'Returned', hint: 'Unhon ne aap ke paise wapas kiye. Baqi raqam khud kam ho jayegi.' },
  borrowed: { label: 'Borrowed', hint: 'Aap ne un se paise liye. Yeh raqam aap ne wapas karni hai.' },
  repaid: { label: 'Repaid', hint: 'Aap ne un ke paise wapas kiye.' },
  cash_in: { label: 'Money in', hint: 'Salary ya koi aur paisa jo aap ko mila, woh yahan likhein.' },
  transfer: { label: 'Transfer', hint: 'Apne hi paise ek jagah se doosri jagah. Yeh na kharcha hai, na udhaar. Misaal: bank se nikal kar cash.' },
};

export const HINTS = {
  dashboard: 'Neeche boxes mein dekhein: aap ke paas kitna cash hai, kitna kharcha hua, aur kis se kitna lena ya dena hai.',
  expenses: 'Yahan sirf apna aur ghar ka kharcha likhein. Kisi ko diye hue paise Accounts mein likhein.',
  accounts: 'Jis ko paise diye ya jis se liye, us ka account yahan banayein. Misaal: Huzaifa.',
  wallets: 'Aap ke bank aur cash. Har entry mein account chunein, balance khud update hota rahega.',
  walletOpening: 'Jo balance likhein ge, hisaab usi se shuru hoga. Is tareekh se pehle ki entries mein bank chunne ki zaroorat nahi.',
  notes: 'Memo likhna zaroori nahi. Baad mein bhi likh ya badal sakte hain.',
  receipt: 'Slip ki photo lagayein. Internet na ho to photo baad mein khud upload ho jayegi.',
  slipWeb: 'Photo yahan drag kar ke chhorein, ya copy kar ke Ctrl+V dabayein.',
  void: 'Entry delete nahi hoti. Void karne se raqam cancel ho jati hai aur record mehfooz rehta hai.',
  edit: 'Jo ghalat hai woh badlein. Purani entry record mein rehti hai, hisaab sirf nayi entry ka hota hai.',
  statement: 'Tareekh select karein, phir PDF bana kar WhatsApp par bhejein.',
  offline: 'Internet nahi hai. Aap entry karte rahein, sab kuch baad mein khud sync ho jayega.',
  summary: 'Month ya Year select karein aur har account ka hisaab dekhein.',
} as const;

/** "Huzaifa owes you" / "You owe Huzaifa" */
export function balanceCaption(name: string, balancePaisa: number): string {
  if (balancePaisa > 0) return `${name} owes you`;
  if (balancePaisa < 0) return `You owe ${name}`;
  return 'Settled';
}
