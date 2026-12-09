// What the bars of every language share (#96): Sie or du after the app's text set (popup-view.textSet), and the day
// in the form the app writes it, 07.12.2026, in every language.

export const isDu = (set) => set === 'stelle-du' || set === 'lehrstelle-du';

export function dayOf(date) {
  return date.toLocaleDateString('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric' });
}
