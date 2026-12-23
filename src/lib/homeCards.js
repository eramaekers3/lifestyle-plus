// The cards that can go on the day page, in their default order.
//   half: can sit at half width next to another half card; 'on' means that's how it starts out
//   off:  starts hidden until you turn it on in Customize
export const DAY_CARDS = [
  { id: 'checks', title: 'Habits' },
  { id: 'journal', title: 'Journal' },
  { id: 'now', title: 'Now' },
  { id: 'body', title: 'Body', half: 'on' },
  { id: 'spend', title: 'Spending this week', half: 'on' },
  { id: 'coins', title: 'Coins', half: 'on', off: true }, // the balance is always in the top bar
  { id: 'school', title: 'Due today' },
  { id: 'blocks', title: 'Time blocks' },
  { id: 'weather', title: 'Weather', half: 'on', off: true },
];
