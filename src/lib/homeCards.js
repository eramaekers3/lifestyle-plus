// The cards that can go on the day page, in their default order.
//   half: can sit at half width next to another half card; 'on' means that's how it starts out
//   off:  starts hidden until you turn it on in Customize
// The small stat cards came with the new looks, so Classic starts with all of them hidden.
export const DAY_CARDS = [
  { id: 'now', title: 'Now' },
  { id: 'sleep', title: 'Sleep', half: 'on', offInClassic: true },
  { id: 'spend', title: 'Spending this week', half: 'on' },
  { id: 'coins', title: 'Coins', half: 'on', off: true }, // the balance is always in the top bar
  { id: 'school', title: 'Due today' },
  { id: 'blocks', title: 'Time blocks' },
  { id: 'habits', title: 'Habits' },
  { id: 'steps', title: 'Steps', half: 'on', off: true },
  { id: 'weight', title: 'Weight', half: 'on', off: true },
  { id: 'weather', title: 'Weather', half: 'on', off: true },
];
